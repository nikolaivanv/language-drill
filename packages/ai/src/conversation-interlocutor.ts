import type Anthropic from "@anthropic-ai/sdk";

import {
  CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT,
  CONVERSATION_INTERLOCUTOR_TOOL_NAME,
  buildInterlocutorUserPrompt,
  type InterlocutorPromptArgs,
} from "./conversation-interlocutor-prompts.js";
import { ZERO_USAGE, addUsage, type ClaudeUsageBreakdown } from "./cost-model.js";
import { NoToolCallError, applyShaped, extractToolUse, shapeToolRequest, type Effort } from "./model-request.js";
import { getPromptOrFallback } from "./prompts-registry.js";

/**
 * Two short spoken sentences plus three small fields fit with room to spare.
 * Measured 2026-12-07 over the 20 eval fixture cases (Sonnet 5.5, effort low,
 * output_tokens includes thinking): max 274, so 2x rounds up to 600. The old
 * 300 was hit once (300/300 stop_reason=max_tokens). A ceiling, not a target.
 */
const MAX_TOKENS = 600;

/**
 * Sonnet 5.5, chosen on the naturalness eval (`pnpm eval:conversation
 * --surface interlocutor`, 2026-12-07, prompt conversation-interlocutor@2026-12-07):
 * Sonnet 5.5 passed 13/20 vs Haiku 5.5 6/20 (+35pp, over the 10pp switch bar).
 * Haiku broke the 2-sentence limit on 11/20 replies (Sonnet 5/20), guessed
 * through 2 of 5 unintelligible turns (Sonnet 1), and on a read sounds more
 * scripted (echoing the order back, "Vale, tranquilo, te lo explico despacio").
 * The cost is latency: Haiku p50 1.4 s / p95 2.0 s vs Sonnet p50 3.3 s / p95
 * 3.7 s, max 7.6 s, so the route's interlocutor timeout must cover it.
 */
export const CONVERSATION_INTERLOCUTOR_MODEL = "claude-sonnet-5-5" as const;

/**
 * Low effort, from the same eval after the 2026-12-07 prompt fixes: 18/20 vs
 * 17/20 at the default effort, p50 2.9 s vs 3.0 s (the latency gain is within
 * noise; the pass rate decided it). A caller's `options.effort` overrides it.
 */
export const CONVERSATION_INTERLOCUTOR_EFFORT: Effort = "low";

export type InterlocutorReply = {
  reply: string;
  goalsCompleted: string[];
  clarification: boolean;
  shouldEnd: boolean;
};

// No strict flag of its own: on Haiku 5.5 (forced tool choice) it goes out
// non-strict, on Sonnet 5.5 (auto tool choice) shapeToolRequest always sends it
// strict. The parser also tolerates a JSON-encoded goal array.
export const CONVERSATION_INTERLOCUTOR_TOOL: Anthropic.Tool = {
  name: CONVERSATION_INTERLOCUTOR_TOOL_NAME,
  description: "Submit your character's next spoken line and what happened in this turn.",
  input_schema: {
    type: "object" as const,
    properties: {
      reply: {
        type: "string",
        description: "Your character's next spoken line, at most 2 sentences, in the conversation's language.",
      },
      goalsCompleted: {
        type: "array",
        items: { type: "string" },
        description: "Ids of learner goals newly completed in this turn (empty if none).",
      },
      clarification: {
        type: "boolean",
        description: "True when the reply is mainly a request to repeat or clarify the learner's turn.",
      },
      shouldEnd: {
        type: "boolean",
        description: "True when the reply closes the conversation.",
      },
    },
    required: ["reply", "goalsCompleted", "clarification", "shouldEnd"],
  },
};

function goalList(raw: unknown): unknown[] {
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

/**
 * Throws only when there is no usable line to say. Goal ids outside the
 * scenario are dropped (and deduped) so a hallucinated id can never tick a
 * goal; missing booleans read as false.
 */
export function parseInterlocutorReply(input: unknown, goalIds: string[]): InterlocutorReply {
  if (typeof input !== "object" || input === null) {
    throw new Error("interlocutor reply is not an object");
  }
  const r = input as Record<string, unknown>;
  const reply = typeof r.reply === "string" ? r.reply.trim() : "";
  if (reply === "") throw new Error("interlocutor reply is empty");
  const known = new Set(goalIds);
  const goalsCompleted: string[] = [];
  for (const g of goalList(r.goalsCompleted)) {
    if (typeof g === "string" && known.has(g) && !goalsCompleted.includes(g)) goalsCompleted.push(g);
  }
  return {
    reply,
    goalsCompleted,
    clarification: r.clarification === true,
    shouldEnd: r.shouldEnd === true,
  };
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

/**
 * The interlocutor's next line. With an empty transcript it produces the
 * opening line. The hidden facts and goal criteria go to the model only;
 * callers get back nothing but the parsed reply.
 */
export async function generateInterlocutorReply(
  client: Anthropic,
  args: InterlocutorPromptArgs,
  options: { model?: string; effort?: Effort; signal?: AbortSignal } = {},
): Promise<{ result: InterlocutorReply; tokenUsage: ClaudeUsageBreakdown }> {
  // Built first so an unknown variant throws before any network call.
  const userPrompt = buildInterlocutorUserPrompt(args);
  const resolved = await getPromptOrFallback(
    "conversation-interlocutor-system-prompt",
    CONVERSATION_INTERLOCUTOR_SYSTEM_PROMPT,
    CONVERSATION_INTERLOCUTOR_PROMPT_VERSION,
  );
  const effectiveModel = options.model ?? CONVERSATION_INTERLOCUTOR_MODEL;
  const shaped = shapeToolRequest(effectiveModel, {
    tool: CONVERSATION_INTERLOCUTOR_TOOL,
    thinking: "off",
    effort: options.effort ?? CONVERSATION_INTERLOCUTOR_EFFORT,
  });
  const request = applyShaped({
    model: effectiveModel,
    max_tokens: MAX_TOKENS,
    system: [
      { type: "text" as const, text: resolved.text, cache_control: { type: "ephemeral" as const } },
    ],
    messages: [{ role: "user" as const, content: userPrompt }],
  }, shaped);
  const goalIds = args.scenario.goals.map((g) => g.id);
  // One retry on an unusable reply (empty line, missing tool call); a second
  // failure throws so the route can answer with a retryable error.
  let tokenUsage: ClaudeUsageBreakdown = ZERO_USAGE;
  for (let attempt = 0; ; attempt++) {
    const response = await client.messages.create(request, { signal: options.signal });
    tokenUsage = addUsage(tokenUsage, readUsage(response));
    try {
      // A truncated tool block can still parse (a partial reply with no goals
      // or end signal), so refuse it outright and let the retry run.
      if (response.stop_reason === "max_tokens") {
        throw new NoToolCallError(`Interlocutor reply truncated: stop_reason=max_tokens (max_tokens=${MAX_TOKENS})`, "max_tokens");
      }
      const toolInput = extractToolUse(response, CONVERSATION_INTERLOCUTOR_TOOL_NAME, { label: "Interlocutor" });
      return { result: parseInterlocutorReply(toolInput, goalIds), tokenUsage };
    } catch (e) {
      if (attempt >= 1) throw e;
    }
  }
}
