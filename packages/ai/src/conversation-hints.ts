import type Anthropic from "@anthropic-ai/sdk";
import type { HintIntent, HintLadder } from "@language-drill/shared";

import {
  CONVERSATION_HINTS_PROMPT_VERSION,
  CONVERSATION_HINTS_SYSTEM_PROMPT,
  CONVERSATION_HINTS_TOOL_NAME,
  buildHintsUserPrompt,
  type HintsPromptArgs,
} from "./conversation-hints-prompts.js";
import { ZERO_USAGE, addUsage, type ClaudeUsageBreakdown } from "./cost-model.js";
import { NoToolCallError, applyShaped, extractToolUse, shapeToolRequest } from "./model-request.js";
import { getPromptOrFallback } from "./prompts-registry.js";

export type { HintIntent, HintLadder };

/**
 * 2-4 intents with up to 5 vocab entries, a frame and a model sentence each.
 * Measured 2026-12-07 over every scenario x variant at the opener turn plus
 * mid-conversation transcripts (27 calls, uncapped): max 930 output tokens
 * (B2 scenarios run longest), so 2x rounds up to 2000. The old 800 truncated
 * 8 of 24 opener cells (B1/B2). The cap is a ceiling, not a target.
 */
const MAX_TOKENS = 2000;
const MIN_INTENTS = 2;
const MAX_INTENTS = 4;
const MAX_VOCAB = 5;

/** Haiku 5.5 for latency: the learner is stuck and waiting. */
export const CONVERSATION_HINTS_MODEL = "claude-haiku-5-5" as const;

// Not sent in strict mode, like the interlocutor tool; the parser tolerates a
// JSON-encoded array instead.
export const CONVERSATION_HINTS_TOOL: Anthropic.Tool = {
  name: CONVERSATION_HINTS_TOOL_NAME,
  description: "Submit 2 to 4 things the learner could say next, each with Spanish help.",
  input_schema: {
    type: "object" as const,
    properties: {
      intents: {
        type: "array",
        description: "2 to 4 different things the learner could say next, most useful first.",
        items: {
          type: "object",
          properties: {
            en: { type: "string", description: "The intent in English, 3-8 words." },
            vocab: {
              type: "array",
              description: "3 to 5 Spanish lemmas or short chunks the learner may be missing.",
              items: {
                type: "object",
                properties: {
                  term: { type: "string", description: "Spanish lemma or short chunk." },
                  glossEn: { type: "string", description: "Short English gloss." },
                },
                required: ["term", "glossEn"],
              },
            },
            frame: { type: "string", description: "A Spanish sentence frame with 1-2 ___ gaps." },
            model: { type: "string", description: "The full model sentence in Spanish." },
          },
          required: ["en", "vocab", "frame", "model"],
        },
      },
    },
    required: ["intents"],
  },
};

function asArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function parseIntent(raw: unknown): HintIntent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const en = text(r.en);
  const frame = text(r.frame);
  const model = text(r.model);
  if (en === "" || frame === "" || model === "") return null;
  const vocab: HintIntent["vocab"] = [];
  for (const v of asArray(r.vocab)) {
    if (typeof v !== "object" || v === null) continue;
    const term = text((v as Record<string, unknown>).term);
    const glossEn = text((v as Record<string, unknown>).glossEn);
    if (term !== "" && glossEn !== "" && vocab.length < MAX_VOCAB) vocab.push({ term, glossEn });
  }
  return { en, vocab, frame, model };
}

/**
 * Drops malformed intents, keeps at most four, and throws when fewer than two
 * usable ones remain (a ladder with one option is not a ladder).
 */
export function parseHintLadder(input: unknown): HintLadder {
  if (typeof input !== "object" || input === null) {
    throw new Error("hint ladder is not an object");
  }
  const intents: HintIntent[] = [];
  for (const raw of asArray((input as Record<string, unknown>).intents)) {
    const intent = parseIntent(raw);
    if (intent && intents.length < MAX_INTENTS) intents.push(intent);
  }
  if (intents.length < MIN_INTENTS) {
    throw new Error(`hint ladder has ${intents.length} valid intents, need at least ${MIN_INTENTS}`);
  }
  return { intents };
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

/** The 4-level hint ladder for the learner's next turn. */
export async function generateHintLadder(
  client: Anthropic,
  args: HintsPromptArgs,
  options: { model?: string; signal?: AbortSignal } = {},
): Promise<{ result: HintLadder; tokenUsage: ClaudeUsageBreakdown }> {
  // Built first so an unknown variant throws before any network call.
  const userPrompt = buildHintsUserPrompt(args);
  const resolved = await getPromptOrFallback(
    "conversation-hints-system-prompt",
    CONVERSATION_HINTS_SYSTEM_PROMPT,
    CONVERSATION_HINTS_PROMPT_VERSION,
  );
  const effectiveModel = options.model ?? CONVERSATION_HINTS_MODEL;
  const shaped = shapeToolRequest(effectiveModel, { tool: CONVERSATION_HINTS_TOOL, thinking: "off" });
  const request = applyShaped(
    {
      model: effectiveModel,
      max_tokens: MAX_TOKENS,
      system: [{ type: "text" as const, text: resolved.text, cache_control: { type: "ephemeral" as const } }],
      messages: [{ role: "user" as const, content: userPrompt }],
    },
    shaped,
  );
  // One retry on an unusable ladder; a second failure throws.
  let tokenUsage: ClaudeUsageBreakdown = ZERO_USAGE;
  for (let attempt = 0; ; attempt++) {
    const response = await client.messages.create(request, { signal: options.signal });
    tokenUsage = addUsage(tokenUsage, readUsage(response));
    try {
      // A truncated tool call arrives as an empty input; name the real cause.
      if (response.stop_reason === "max_tokens") {
        throw new NoToolCallError(`Hints reply truncated: stop_reason=max_tokens (max_tokens=${MAX_TOKENS})`, "max_tokens");
      }
      const toolInput = extractToolUse(response, CONVERSATION_HINTS_TOOL_NAME, { label: "Hints" });
      return { result: parseHintLadder(toolInput), tokenUsage };
    } catch (e) {
      if (attempt >= 1) throw e;
    }
  }
}
