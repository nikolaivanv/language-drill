/**
 * eval:phrase-use — checks the answer evaluator's `phraseUse` verdict on
 * hand-authored phrase-translation cases. Calls the real `evaluateAnswer`
 * directly (production model `EVALUATION_MODEL`, the in-repo
 * `EVALUATION_SYSTEM_PROMPT` as the system prompt — no Langfuse read or
 * write), prints expected vs actual per case and writes
 * `./eval-runs/phrase-use-<timestamp>.json` with a `passed` field. Exits 1 on
 * any mismatch or errored case. A run over the default fixture costs cents.
 *
 *   pnpm eval:phrase-use [--file <abs path>] [--out <name>]
 *
 * Fixture shape (`scripts/fixtures/eval-phrase-use.json` by default):
 *
 *   {
 *     "description": "...",
 *     "phrases": {
 *       "<ref>": {
 *         "targetId": "<uuid>",            // copied into targetPhrase
 *         "phrase": "desempeñar un papel",
 *         "variants": ["interpretar un papel"],
 *         "avoid": ["jugar un papel"],
 *         "grammarPointKey": "es-b1-phrases-films-media"  // the phrases umbrella;
 *                                          // its name/description/commonErrors become
 *                                          // grammarGuidance, as the API resolves it
 *       }
 *     },
 *     "cases": [
 *       {
 *         "id": "papel-used",              // unique
 *         "phrase": "<ref>",               // key into `phrases`
 *         "sourceText": "...",             // English source
 *         "englishSpan": "...",            // must occur in sourceText
 *         "referenceTranslation": "...",
 *         "acceptableAnswers": ["..."],    // optional; [] is omitted from the exercise
 *         "userAnswer": "...",
 *         "expectedPhraseUse": "used" | "avoided" | "mis-collocated",
 *         "why": "..."                     // optional note for humans
 *       }
 *     ]
 *   }
 *
 * Every case is EN → ES. Attribution keys are not passed (the verdict under
 * test does not depend on them).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { getGrammarPoint } from "@language-drill/db";
import {
  CefrLevel,
  ExerciseType,
  Language,
  type TranslationContent,
} from "@language-drill/shared";

import {
  EVALUATION_MODEL,
  EVALUATION_SYSTEM_PROMPT,
  EVALUATION_SYSTEM_PROMPT_VERSION,
  ZERO_USAGE,
  addUsage,
  createClaudeClient,
  estimateCostUsdFor,
  evaluateAnswer,
  type ClaudeUsageBreakdown,
  type GrammarGuidance,
} from "../src/index.js";
import { EVAL_RUNS_DIR, wrapForUsageCapture } from "./eval-run.js";

export const DEFAULT_FIXTURE = fileURLToPath(
  new URL("./fixtures/eval-phrase-use.json", import.meta.url),
);

const PHRASE_USE_VERDICTS = ["used", "avoided", "mis-collocated"] as const;
export type PhraseUseVerdict = (typeof PHRASE_USE_VERDICTS)[number];

export type FixturePhrase = {
  targetId: string;
  phrase: string;
  variants: string[];
  avoid: string[];
  grammarPointKey: string;
};

export type PhraseUseCase = {
  id: string;
  phrase: FixturePhrase;
  sourceText: string;
  englishSpan: string;
  referenceTranslation: string;
  acceptableAnswers: string[];
  userAnswer: string;
  expectedPhraseUse: PhraseUseVerdict;
  why?: string;
};

export type PhraseUseCaseResult = {
  id: string;
  expected: PhraseUseVerdict;
  actual: PhraseUseVerdict | null;
  score: number | null;
  match: boolean;
  error?: string;
  correctedAnswer?: string;
  feedback?: string;
};

const isStr = (v: unknown): v is string => typeof v === "string" && v !== "";
const isStrArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string" && s !== "");

function parsePhrase(ref: string, raw: unknown): FixturePhrase {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (
    !isStr(p.targetId) ||
    !isStr(p.phrase) ||
    !isStrArray(p.variants) ||
    !isStrArray(p.avoid) ||
    !isStr(p.grammarPointKey)
  ) {
    throw new Error(`phrase '${ref}': needs targetId, phrase, variants[], avoid[], grammarPointKey`);
  }
  return {
    targetId: p.targetId,
    phrase: p.phrase,
    variants: p.variants,
    avoid: p.avoid,
    grammarPointKey: p.grammarPointKey,
  };
}

/** Validates the fixture JSON and resolves each case's phrase reference. Throws on the first problem. */
export function parsePhraseUseFixture(raw: unknown): PhraseUseCase[] {
  const root = (raw ?? {}) as Record<string, unknown>;
  if (typeof root.phrases !== "object" || root.phrases === null || !Array.isArray(root.cases)) {
    throw new Error("fixture needs a `phrases` object and a `cases` array");
  }
  const phrases = new Map<string, FixturePhrase>();
  for (const [ref, p] of Object.entries(root.phrases as Record<string, unknown>)) {
    phrases.set(ref, parsePhrase(ref, p));
  }

  const seen = new Set<string>();
  return root.cases.map((rawCase, i) => {
    const c = (rawCase ?? {}) as Record<string, unknown>;
    const id = isStr(c.id) ? c.id : `#${i}`;
    const fail = (msg: string): never => {
      throw new Error(`case ${id}: ${msg}`);
    };
    if (!isStr(c.id)) fail("missing id");
    if (seen.has(id)) throw new Error(`duplicate case id '${id}'`);
    seen.add(id);
    const phrase = isStr(c.phrase) ? phrases.get(c.phrase) : undefined;
    if (!phrase) fail(`unknown phrase '${String(c.phrase)}'`);
    for (const k of ["sourceText", "englishSpan", "referenceTranslation", "userAnswer"] as const) {
      if (!isStr(c[k])) fail(`missing ${k}`);
    }
    if (!(c.sourceText as string).includes(c.englishSpan as string)) {
      fail(`englishSpan "${String(c.englishSpan)}" is not part of sourceText`);
    }
    if (c.acceptableAnswers !== undefined && !isStrArray(c.acceptableAnswers)) {
      fail("acceptableAnswers must be a string array");
    }
    if (!(PHRASE_USE_VERDICTS as readonly unknown[]).includes(c.expectedPhraseUse)) {
      fail(`expectedPhraseUse must be one of ${PHRASE_USE_VERDICTS.join(", ")}`);
    }
    return {
      id,
      phrase: phrase!,
      sourceText: c.sourceText as string,
      englishSpan: c.englishSpan as string,
      referenceTranslation: c.referenceTranslation as string,
      acceptableAnswers: (c.acceptableAnswers as string[] | undefined) ?? [],
      userAnswer: c.userAnswer as string,
      expectedPhraseUse: c.expectedPhraseUse as PhraseUseVerdict,
      ...(isStr(c.why) ? { why: c.why } : {}),
    };
  });
}

/** The EN → ES phrase translation the evaluator grades for one case. */
export function buildPhraseExercise(c: PhraseUseCase): TranslationContent {
  return {
    type: ExerciseType.TRANSLATION,
    instructions: "Translate the sentence into Spanish.",
    sourceText: c.sourceText,
    sourceLanguage: Language.EN,
    targetLanguage: Language.ES,
    referenceTranslation: c.referenceTranslation,
    ...(c.acceptableAnswers.length > 0 ? { acceptableAnswers: c.acceptableAnswers } : {}),
    targetPhrase: {
      targetId: c.phrase.targetId,
      phrase: c.phrase.phrase,
      variants: c.phrase.variants,
      avoid: c.phrase.avoid,
      englishSpan: c.englishSpan,
    },
  };
}

export function summarizePhraseUseRun(results: readonly PhraseUseCaseResult[]): {
  passed: boolean;
  matched: number;
  total: number;
  mismatches: string[];
} {
  const mismatches = results.filter((r) => !r.match).map((r) => r.id);
  return {
    passed: results.length > 0 && mismatches.length === 0,
    matched: results.length - mismatches.length,
    total: results.length,
    mismatches,
  };
}

function guidanceFor(key: string): GrammarGuidance | undefined {
  const point = getGrammarPoint(key);
  if (!point) return undefined;
  return { name: point.name, description: point.description, commonErrors: point.commonErrors };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: "string", default: DEFAULT_FIXTURE },
      out: { type: "string" },
    },
    allowPositionals: false,
  });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("[eval-phrase-use] ANTHROPIC_API_KEY missing (run via `pnpm eval:phrase-use` from the repo root, which loads .env)");
    process.exit(1);
  }
  const cases = parsePhraseUseFixture(JSON.parse(readFileSync(values.file!, "utf8")));
  for (const c of cases) {
    if (!getGrammarPoint(c.phrase.grammarPointKey)) {
      throw new Error(`case ${c.id}: grammarPointKey '${c.phrase.grammarPointKey}' is not in the curriculum`);
    }
  }
  const startedAt = new Date().toISOString();
  const runName = values.out ?? `phrase-use-${startedAt.replace(/[:.]/g, "-")}`;
  const client = createClaudeClient(apiKey);
  console.log(
    `[eval-phrase-use] ${cases.length} cases, model ${EVALUATION_MODEL}, prompt ${EVALUATION_SYSTEM_PROMPT_VERSION}`,
  );

  let usage: ClaudeUsageBreakdown = ZERO_USAGE;
  const results: PhraseUseCaseResult[] = [];
  for (const c of cases) {
    const sink: { current: ClaudeUsageBreakdown | undefined } = { current: undefined };
    try {
      const r = await evaluateAnswer(wrapForUsageCapture(client, sink), {
        exercise: buildPhraseExercise(c),
        userAnswer: c.userAnswer,
        language: Language.ES,
        difficulty: CefrLevel.B1,
        grammarGuidance: guidanceFor(c.phrase.grammarPointKey),
        systemPromptOverride: EVALUATION_SYSTEM_PROMPT,
      });
      const actual = r.phraseUse ?? null;
      results.push({
        id: c.id,
        expected: c.expectedPhraseUse,
        actual,
        score: r.score,
        match: actual === c.expectedPhraseUse,
        correctedAnswer: r.correctedAnswer,
        feedback: r.feedback,
      });
    } catch (e) {
      results.push({
        id: c.id,
        expected: c.expectedPhraseUse,
        actual: null,
        score: null,
        match: false,
        error: (e as Error).message,
      });
    }
    if (sink.current) usage = addUsage(usage, sink.current);
    const last = results[results.length - 1];
    console.log(
      `${last.match ? "ok  " : "FAIL"} ${c.id.padEnd(30)} expected ${c.expectedPhraseUse.padEnd(15)} actual ${String(last.actual ?? last.error).padEnd(15)} score ${last.score ?? "-"}`,
    );
  }

  const summary = summarizePhraseUseRun(results);
  const costUsd = estimateCostUsdFor(EVALUATION_MODEL, usage);
  const report = {
    runName,
    startedAt,
    fixture: values.file,
    model: EVALUATION_MODEL,
    promptVersion: EVALUATION_SYSTEM_PROMPT_VERSION,
    ...summary,
    costUsd,
    cases: results.map((r) => ({ ...r, userAnswer: cases.find((c) => c.id === r.id)?.userAnswer })),
  };
  mkdirSync(EVAL_RUNS_DIR, { recursive: true });
  const outPath = path.resolve(EVAL_RUNS_DIR, `${runName}.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(
    `**${summary.passed ? "PASSED" : "FAILED"}** ${summary.matched}/${summary.total} matched, cost $${costUsd.toFixed(3)} — ${outPath}`,
  );
  if (!summary.passed) process.exit(1);
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error("[eval-phrase-use] failed:", err);
    process.exit(1);
  });
}
