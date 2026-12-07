/**
 * eval:conversation — the quality gate for the conversation interlocutor and
 * debrief surfaces. Runs every fixture case once through the real model call
 * (generateInterlocutorReply / generateDebriefAnalysis), scores it with the
 * deterministic checks in src/conversation-checks.ts, prints every reply for a
 * human read and writes ./eval-runs/<name>.json. Exits 1 below a 0.9 pass rate.
 *
 * Always evaluates the IN-REPO prompt: the Langfuse keys are dropped before
 * the first call, so the run measures the code under review, not whatever
 * body the `production` label currently serves.
 *
 *   pnpm eval:conversation --surface interlocutor [--model claude-sonnet-5-5] [--out conv-int] [--max-cost-usd 1.5]
 *   pnpm eval:conversation --surface debrief [--out conv-debrief]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { getGrammarPoint, grammarPointsAtOrBelow, requireEnv } from "@language-drill/db";
import type { ConversationScenario } from "@language-drill/shared";
import { getConversationScenario } from "@language-drill/shared/conversation-scenarios";

import {
  CONVERSATION_DEBRIEF_MODEL,
  CONVERSATION_DEBRIEF_PROMPT_VERSION,
  CONVERSATION_INTERLOCUTOR_EFFORT,
  CONVERSATION_INTERLOCUTOR_MODEL,
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  ZERO_USAGE,
  addUsage,
  createClaudeClient,
  estimateCostUsdFor,
  generateDebriefAnalysis,
  generateInterlocutorReply,
  type ClaudeUsageBreakdown,
  type DebriefAnalysis,
  type DebriefIssue,
  type DebriefTranscriptTurn,
  type Effort,
  type InterlocutorReply,
  type TranscriptTurn,
} from "../src/index.js";
import { checkDebrief, checkInterlocutorReply } from "../src/conversation-checks.js";
import { EVAL_RUNS_DIR, parseEffort } from "./eval-run.js";

export const PASS_BAR = 0.9;
/** The debrief route's per-attempt timeout (CONVERSATION_LLM_BUDGETS.debrief) and a warning line below it. */
export const DEBRIEF_TIMEOUT_MS = 12_000;
export const DEBRIEF_WARN_MS = 10_000;

export type Surface = "interlocutor" | "debrief";

type FixtureTurn = { role: "learner" | "interlocutor"; text: string; clarification?: boolean };

export type InterlocutorCase = {
  id: string;
  scenarioKey: string;
  variantId: string;
  goalsDone: string[];
  transcript: FixtureTurn[];
  expect: { clarification?: boolean; goalsCompleted?: string[]; forbiddenFacts?: string[] };
  note?: string;
};

export type DebriefCase = {
  id: string;
  scenarioKey: string;
  transcript: FixtureTurn[];
  expect: { topKind: DebriefIssue["kind"]; topTurnIdx: number; forbiddenFlags: string[] };
  note?: string;
};

export type CliOptions = {
  surface: Surface;
  model: string;
  effort?: Effort;
  out: string;
  fixture: string;
  maxCostUsd: number;
};

const FIXTURES = {
  interlocutor: fileURLToPath(new URL("./fixtures/conversation-interlocutor.json", import.meta.url)),
  debrief: fileURLToPath(new URL("./fixtures/conversation-debrief.json", import.meta.url)),
} as const;

export function parseCliArgs(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      surface: { type: "string" },
      model: { type: "string" },
      effort: { type: "string" },
      out: { type: "string" },
      fixture: { type: "string" },
      "max-cost-usd": { type: "string", default: "1.5" },
    },
    allowPositionals: false,
  });
  const surface = values.surface;
  if (surface !== "interlocutor" && surface !== "debrief") {
    throw new Error("--surface must be interlocutor or debrief");
  }
  const maxCostUsd = Number(values["max-cost-usd"]);
  if (!Number.isFinite(maxCostUsd) || maxCostUsd <= 0) throw new Error("--max-cost-usd must be a positive number");
  const model = values.model || (surface === "interlocutor" ? CONVERSATION_INTERLOCUTOR_MODEL : CONVERSATION_DEBRIEF_MODEL);
  const effort = parseEffort(values.effort);
  return {
    surface,
    model,
    ...(effort ? { effort } : {}),
    out: values.out || `conv-${surface}-${new Date().toISOString().slice(0, 10)}`,
    fixture: values.fixture || FIXTURES[surface],
    maxCostUsd,
  };
}

/** Fixture turns get their array position as idx, the same numbering the routes store. */
export function numberTurns(turns: FixtureTurn[]): DebriefTranscriptTurn[] {
  return turns.map((t, idx) => ({ idx, role: t.role, text: t.text, ...(t.clarification ? { clarification: true } : {}) }));
}

export function learnerTurnsLeft(scenario: ConversationScenario, turns: FixtureTurn[]): number {
  return scenario.maxLearnerTurns - turns.filter((t) => t.role === "learner").length;
}

function scenarioFor(key: string): ConversationScenario {
  const s = getConversationScenario(key);
  if (!s) throw new Error(`unknown scenario ${key}`);
  return s;
}

/** Fixture authoring errors (unknown ids, a planted turn that is not a breakdown) as messages; empty = valid. */
export function validateInterlocutorCase(c: InterlocutorCase): string[] {
  const errors: string[] = [];
  const s = getConversationScenario(c.scenarioKey);
  if (!s) return [`${c.id}: unknown scenario ${c.scenarioKey}`];
  if (!s.variants.some((v) => v.id === c.variantId)) errors.push(`${c.id}: unknown variant ${c.variantId}`);
  const goalIds = new Set(s.goals.map((g) => g.id));
  for (const g of [...c.goalsDone, ...(c.expect.goalsCompleted ?? [])]) {
    if (!goalIds.has(g)) errors.push(`${c.id}: unknown goal ${g}`);
  }
  for (const g of c.expect.goalsCompleted ?? []) {
    if (c.goalsDone.includes(g)) errors.push(`${c.id}: goal ${g} is both done and expected`);
  }
  const last = c.transcript[c.transcript.length - 1];
  if (last && last.role !== "learner") errors.push(`${c.id}: transcript must end on a learner turn`);
  if (!last && s.opener !== "interlocutor") errors.push(`${c.id}: empty transcript but the learner opens`);
  if (c.transcript[0] && (c.transcript[0].role === "interlocutor") !== (s.opener === "interlocutor")) {
    errors.push(`${c.id}: first turn does not match opener ${s.opener}`);
  }
  return errors;
}

export function validateDebriefCase(c: DebriefCase): string[] {
  const errors: string[] = [];
  if (!getConversationScenario(c.scenarioKey)) return [`${c.id}: unknown scenario ${c.scenarioKey}`];
  const planted = c.transcript[c.expect.topTurnIdx];
  const next = c.transcript[c.expect.topTurnIdx + 1];
  if (planted?.role !== "learner") errors.push(`${c.id}: topTurnIdx ${c.expect.topTurnIdx} is not a learner turn`);
  if (c.expect.topKind === "breakdown" && !(next?.role === "interlocutor" && next.clarification)) {
    errors.push(`${c.id}: the turn after the planted breakdown is not a clarification`);
  }
  const learnerText = c.transcript.filter((t) => t.role === "learner").map((t) => t.text.toLowerCase()).join("\n");
  for (const f of c.expect.forbiddenFlags) {
    if (!learnerText.includes(f.toLowerCase())) errors.push(`${c.id}: forbidden flag "${f}" is not in any learner turn`);
  }
  return errors;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))]!;
}

export function latencySummary(ms: number[]): { n: number; p50: number; p95: number; max: number; over10s: number; over12s: number } {
  return {
    n: ms.length,
    p50: percentile(ms, 50),
    p95: percentile(ms, 95),
    max: ms.length ? Math.max(...ms) : 0,
    over10s: ms.filter((m) => m > DEBRIEF_WARN_MS).length,
    over12s: ms.filter((m) => m > DEBRIEF_TIMEOUT_MS).length,
  };
}

/**
 * The goals a reply newly completes, as the route applies them:
 * `mergeGoalsCompleted` ignores ids already done, so re-reporting one is
 * harmless and is not scored as a goal mismatch (the raw list stays in the report).
 */
export function newGoals(reply: InterlocutorReply, goalsDone: string[]): InterlocutorReply {
  return { ...reply, goalsCompleted: reply.goalsCompleted.filter((g) => !goalsDone.includes(g)) };
}

export function failureCounts(cases: Array<{ failures: string[] }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cases) for (const f of c.failures) out[f] = (out[f] ?? 0) + 1;
  return out;
}

/** Same list the route sends (conversation-service grammarPointHintsFor): target points first, then all at/below level. */
function grammarPointHintsFor(scenario: ConversationScenario): Array<{ key: string; name: string }> {
  const out = new Map<string, string>();
  for (const key of scenario.targetGrammarPoints) {
    const p = getGrammarPoint(key);
    if (p) out.set(p.key, p.name);
  }
  for (const p of grammarPointsAtOrBelow(scenario.language as Parameters<typeof grammarPointsAtOrBelow>[0], scenario.cefr)) {
    if (!out.has(p.key)) out.set(p.key, p.name);
  }
  return [...out].map(([key, name]) => ({ key, name }));
}

type CaseResult = {
  id: string;
  scenarioKey: string;
  latencyMs: number | null;
  costUsd: number;
  failures: string[];
  error?: string;
  note?: string;
  reply?: InterlocutorReply;
  expect: unknown;
  analysis?: DebriefAnalysis;
};

async function main(): Promise<void> {
  const opts = parseCliArgs(process.argv.slice(2));
  // Measure the in-repo prompt (see header); also keeps eval calls out of Langfuse traces.
  delete process.env.LANGFUSE_PUBLIC_KEY;
  delete process.env.LANGFUSE_SECRET_KEY;
  const client = createClaudeClient(requireEnv("ANTHROPIC_API_KEY"));
  const fixture = JSON.parse(readFileSync(opts.fixture, "utf8")) as { cases: unknown[] };
  const tag = `[eval:conversation ${opts.surface}]`;
  console.log(`${tag} model ${opts.model}${opts.effort ? ` effort ${opts.effort}` : ""}, ${fixture.cases.length} cases, cap $${opts.maxCostUsd}`);

  const validationErrors =
    opts.surface === "interlocutor"
      ? (fixture.cases as InterlocutorCase[]).flatMap(validateInterlocutorCase)
      : (fixture.cases as DebriefCase[]).flatMap(validateDebriefCase);
  if (validationErrors.length > 0) throw new Error(`invalid fixture:\n${validationErrors.join("\n")}`);

  let usage: ClaudeUsageBreakdown = ZERO_USAGE;
  const costOf = (u: ClaudeUsageBreakdown) => estimateCostUsdFor(opts.model, u);
  const results: CaseResult[] = [];
  let capped = false;

  for (const raw of fixture.cases) {
    if (costOf(usage) >= opts.maxCostUsd) {
      capped = true;
      break;
    }
    if (opts.surface === "interlocutor") {
      const c = raw as InterlocutorCase;
      const scenario = scenarioFor(c.scenarioKey);
      const started = performance.now();
      try {
        const { result, tokenUsage } = await generateInterlocutorReply(
          client,
          {
            scenario,
            variantId: c.variantId,
            transcript: numberTurns(c.transcript) as TranscriptTurn[],
            goalsDone: c.goalsDone,
            learnerTurnsLeft: learnerTurnsLeft(scenario, c.transcript),
          },
          { model: opts.model, effort: opts.effort },
        );
        usage = addUsage(usage, tokenUsage);
        results.push({
          id: c.id, scenarioKey: c.scenarioKey, latencyMs: Math.round(performance.now() - started),
          costUsd: costOf(tokenUsage), failures: checkInterlocutorReply(newGoals(result, c.goalsDone), c.expect), reply: result,
          expect: c.expect, note: c.note,
        });
      } catch (e) {
        results.push({
          id: c.id, scenarioKey: c.scenarioKey, latencyMs: null, costUsd: 0, failures: ["error"],
          error: (e as Error).message, expect: c.expect, note: c.note,
        });
      }
    } else {
      const c = raw as DebriefCase;
      const scenario = scenarioFor(c.scenarioKey);
      const forbiddenCriteria = scenario.goals.map((g) => g.doneWhenEn);
      const started = performance.now();
      try {
        const { result, tokenUsage } = await generateDebriefAnalysis(
          client,
          { scenario, transcript: numberTurns(c.transcript), grammarPointHints: grammarPointHintsFor(scenario) },
          { model: opts.model },
        );
        usage = addUsage(usage, tokenUsage);
        results.push({
          id: c.id, scenarioKey: c.scenarioKey, latencyMs: Math.round(performance.now() - started),
          costUsd: costOf(tokenUsage), failures: checkDebrief(result, { ...c.expect, forbiddenCriteria }),
          analysis: result, expect: c.expect, note: c.note,
        });
      } catch (e) {
        results.push({
          id: c.id, scenarioKey: c.scenarioKey, latencyMs: null, costUsd: 0, failures: ["error"],
          error: (e as Error).message, expect: c.expect, note: c.note,
        });
      }
    }
    const r = results[results.length - 1]!;
    console.log(`\n## ${r.id} (${r.scenarioKey}) ${r.latencyMs ?? "-"} ms ${r.failures.length ? `FAIL ${r.failures.join(", ")}` : "ok"}`);
    if (r.reply) {
      console.log(`  > ${r.reply.reply}`);
      console.log(`    goals ${JSON.stringify(r.reply.goalsCompleted)} clarification=${r.reply.clarification} shouldEnd=${r.reply.shouldEnd}`);
    }
    if (r.analysis) {
      for (const i of r.analysis.issues) {
        console.log(`  - ${i.kind} ${JSON.stringify(i.turnIdxs)} "${i.learnerText}" → "${i.better}" [${i.grammarPointKey ?? "null"}]`);
        console.log(`      ${i.explanationEn}`);
      }
      if (r.analysis.naturalTip) {
        const t = r.analysis.naturalTip;
        console.log(`  * tip [${t.turnIdx}] "${t.learnerText}" → "${t.better}"`);
      }
    }
    if (r.error) console.log(`  error: ${r.error}`);
  }

  const total = fixture.cases.length;
  const passed = results.filter((r) => r.failures.length === 0).length;
  const passRate = passed / total;
  const latency = latencySummary(results.flatMap((r) => (r.latencyMs === null ? [] : [r.latencyMs])));
  const report = {
    runName: opts.out,
    startedAt: new Date().toISOString(),
    surface: opts.surface,
    model: opts.model,
    effort: opts.effort ?? (opts.surface === "interlocutor" ? CONVERSATION_INTERLOCUTOR_EFFORT : "default"),
    promptVersion:
      opts.surface === "interlocutor" ? CONVERSATION_INTERLOCUTOR_PROMPT_VERSION : CONVERSATION_DEBRIEF_PROMPT_VERSION,
    promptSource: "in-repo",
    cases: total,
    passed,
    passRate,
    passBar: PASS_BAR,
    costCapped: capped,
    failuresByLabel: failureCounts(results),
    latencyMs: latency,
    costUsd: costOf(usage),
    results,
  };
  mkdirSync(EVAL_RUNS_DIR, { recursive: true });
  const outPath = path.join(EVAL_RUNS_DIR, `${opts.out}.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2));

  console.log(`\n# ${opts.surface} — ${opts.model}${opts.effort ? ` (effort ${opts.effort})` : ""} — ${opts.out}`);
  console.log(`pass ${passed}/${total} = ${(passRate * 100).toFixed(1)}% (bar ${PASS_BAR * 100}%)${capped ? " — COST CAPPED, partial" : ""}`);
  console.log(`failures by label ${JSON.stringify(report.failuresByLabel)}`);
  console.log(`latency p50 ${latency.p50} ms, p95 ${latency.p95} ms, max ${latency.max} ms` +
    (opts.surface === "debrief" ? `; >10 s: ${latency.over10s}, >12 s: ${latency.over12s}` : ""));
  console.log(`cost $${report.costUsd.toFixed(4)} → ${outPath}`);
  if (capped || passRate < PASS_BAR) process.exit(1);
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error("[eval:conversation] failed:", err);
    process.exit(1);
  });
}
