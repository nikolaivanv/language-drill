import type Anthropic from "@anthropic-ai/sdk";
import type { DebriefAnalysis, DebriefIssue } from "@language-drill/shared";

import {
  CONVERSATION_DEBRIEF_PROMPT_VERSION,
  CONVERSATION_DEBRIEF_SYSTEM_PROMPT,
  CONVERSATION_DEBRIEF_TOOL_NAME,
  buildDebriefUserPrompt,
  type DebriefPromptArgs,
} from "./conversation-debrief-prompts.js";
import { ZERO_USAGE, addUsage, type ClaudeUsageBreakdown } from "./cost-model.js";
import { NoToolCallError, applyShaped, extractToolUse, shapeToolRequest } from "./model-request.js";
import { getPromptOrFallback } from "./prompts-registry.js";

export type { DebriefAnalysis, DebriefIssue };

/**
 * Three issues and a tip; Sonnet 5.5's `between_tools` reasoning shares this
 * budget. Measured 2026-12-07 over the 10 eval fixture cases: max 739 output
 * tokens, so 2x (1478) rounds up to 1500. A ceiling, not a target.
 */
const MAX_TOKENS = 1500;
const MAX_ISSUES = 3;

/** Sonnet 5.5: one call per session, off the latency-critical path. */
export const CONVERSATION_DEBRIEF_MODEL = "claude-sonnet-5-5" as const;

const KIND_RANK: Record<DebriefIssue["kind"], number> = { breakdown: 0, recurring: 1, slip: 2 };

// Sent strict on Sonnet 5.5 (an auto-tool-choice family). `anyOf` with null
// keeps naturalTip nullable under strict decoding; the parser is the real gate.
export const CONVERSATION_DEBRIEF_TOOL: Anthropic.Tool = {
  name: CONVERSATION_DEBRIEF_TOOL_NAME,
  description: "Submit at most 3 issues ranked by impact and at most one tip for sounding more natural.",
  input_schema: {
    type: "object" as const,
    properties: {
      issues: {
        type: "array",
        description: "0 to 3 issues, highest impact first: breakdown, then recurring, then slip.",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["breakdown", "recurring", "slip"] },
            turnIdxs: {
              type: "array",
              description: "Numbers of the learner turns the error appears in.",
              items: { type: "integer" },
            },
            learnerText: { type: "string", description: "The learner's words containing the error, copied exactly." },
            better: { type: "string", description: "The corrected version, as close to the learner's wording as possible." },
            explanationEn: { type: "string", description: "One sentence in English: what was wrong and the rule." },
            grammarPointKey: {
              type: ["string", "null"],
              description: "A key from the given grammar point list, or null.",
            },
          },
          required: ["kind", "turnIdxs", "learnerText", "better", "explanationEn", "grammarPointKey"],
        },
      },
      naturalTip: {
        description: "One correct but stilted learner line with a more natural version, or null.",
        anyOf: [
          {
            type: "object",
            properties: {
              turnIdx: { type: "integer", description: "The learner turn's number." },
              learnerText: { type: "string", description: "The learner's words, copied exactly." },
              better: { type: "string", description: "What a native speaker would naturally say." },
            },
            required: ["turnIdx", "learnerText", "better"],
          },
          { type: "null" },
        ],
      },
    },
    required: ["issues", "naturalTip"],
  },
};

function parseJsonish(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Whitespace-insensitive equality: a "better" that only respaces the learner's line is no fix. */
function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}

function isKind(v: unknown): v is DebriefIssue["kind"] {
  return v === "breakdown" || v === "recurring" || v === "slip";
}

function parseIssue(raw: unknown, learnerTurns: ReadonlySet<number>): DebriefIssue | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isKind(r.kind)) return null;
  const learnerText = text(r.learnerText);
  const better = text(r.better);
  const explanationEn = text(r.explanationEn);
  if (learnerText === "" || better === "" || explanationEn === "") return null;
  if (sameText(learnerText, better)) return null;
  const rawIdxs = parseJsonish(r.turnIdxs);
  const turnIdxs = [
    ...new Set((Array.isArray(rawIdxs) ? rawIdxs : []).filter((i): i is number => learnerTurns.has(i as number))),
  ].sort((a, b) => a - b);
  if (turnIdxs.length === 0) return null;
  const key = text(r.grammarPointKey);
  return { kind: r.kind, turnIdxs, learnerText, better, explanationEn, grammarPointKey: key === "" ? null : key };
}

function parseTip(raw: unknown, learnerTurns: ReadonlySet<number>): DebriefAnalysis["naturalTip"] {
  const r = parseJsonish(raw);
  if (typeof r !== "object" || r === null) return null;
  const t = r as Record<string, unknown>;
  if (typeof t.turnIdx !== "number" || !learnerTurns.has(t.turnIdx)) return null;
  const learnerText = text(t.learnerText);
  const better = text(t.better);
  if (learnerText === "" || better === "" || sameText(learnerText, better)) return null;
  return { turnIdx: t.turnIdx, learnerText, better };
}

/**
 * Never throws: drops malformed issues (unknown kind, empty text, a `better`
 * equal to the learner's line, no learner turn left after filtering
 * `turnIdxs`), sorts the rest breakdown > recurring > slip (stable within a
 * kind) and keeps 3. A tip on a non-learner turn is dropped. An empty
 * analysis is a valid result: a clean conversation has nothing to fix.
 */
export function parseDebriefAnalysis(input: unknown, learnerTurnIdxs: number[]): DebriefAnalysis {
  if (typeof input !== "object" || input === null) return { issues: [], naturalTip: null };
  const r = input as Record<string, unknown>;
  const learnerTurns = new Set(learnerTurnIdxs);
  const rawIssues = parseJsonish(r.issues);
  const issues = (Array.isArray(rawIssues) ? rawIssues : [])
    .map((i) => parseIssue(i, learnerTurns))
    .filter((i): i is DebriefIssue => i !== null)
    .map((issue, order) => ({ issue, order }))
    .sort((a, b) => KIND_RANK[a.issue.kind] - KIND_RANK[b.issue.kind] || a.order - b.order)
    .slice(0, MAX_ISSUES)
    .map(({ issue }) => issue);
  return { issues, naturalTip: parseTip(r.naturalTip, learnerTurns) };
}

function readUsage(response: Anthropic.Message): ClaudeUsageBreakdown {
  const u = response.usage;
  return {
    inputTokens: u.input_tokens ?? 0,
    cacheCreationInputTokens: u.cache_creation_input_tokens ?? 0,
    cacheReadInputTokens: u.cache_read_input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
  };
}

/** One call over the whole transcript at the end of a session. */
export async function generateDebriefAnalysis(
  client: Anthropic,
  args: DebriefPromptArgs,
  options: { model?: string; signal?: AbortSignal } = {},
): Promise<{ result: DebriefAnalysis; tokenUsage: ClaudeUsageBreakdown }> {
  const userPrompt = buildDebriefUserPrompt(args);
  const learnerTurnIdxs = args.transcript.filter((t) => t.role === "learner").map((t) => t.idx);
  const resolved = await getPromptOrFallback(
    "conversation-debrief-system-prompt",
    CONVERSATION_DEBRIEF_SYSTEM_PROMPT,
    CONVERSATION_DEBRIEF_PROMPT_VERSION,
  );
  const effectiveModel = options.model ?? CONVERSATION_DEBRIEF_MODEL;
  const shaped = shapeToolRequest(effectiveModel, { tool: CONVERSATION_DEBRIEF_TOOL, thinking: "off" });
  const request = applyShaped(
    {
      model: effectiveModel,
      max_tokens: MAX_TOKENS,
      system: [{ type: "text" as const, text: resolved.text, cache_control: { type: "ephemeral" as const } }],
      messages: [{ role: "user" as const, content: userPrompt }],
    },
    shaped,
  );
  // tool_choice is auto on Sonnet 5.5, so a reply without the tool call is
  // possible: retry that once. Refusals and other errors are not retried.
  let tokenUsage: ClaudeUsageBreakdown = ZERO_USAGE;
  for (let attempt = 0; ; attempt++) {
    const response = await client.messages.create(request, { signal: options.signal });
    tokenUsage = addUsage(tokenUsage, readUsage(response));
    try {
      if (response.stop_reason === "max_tokens") {
        throw new NoToolCallError(`Debrief reply truncated: stop_reason=max_tokens (max_tokens=${MAX_TOKENS})`, "max_tokens");
      }
      const toolInput = extractToolUse(response, CONVERSATION_DEBRIEF_TOOL_NAME, { label: "Debrief" });
      return { result: parseDebriefAnalysis(toolInput, learnerTurnIdxs), tokenUsage };
    } catch (e) {
      if (!(e instanceof NoToolCallError) || attempt >= 1) throw e;
    }
  }
}
