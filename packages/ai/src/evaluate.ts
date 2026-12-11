/**
 * packages/ai — Core evaluation function.
 *
 * Calls Claude with tool use to get structured EvaluationResult.
 */

import Anthropic from "@anthropic-ai/sdk";
import type {
  ExerciseContent,
  CefrLevel,
  Language,
  EvaluationResult,
  PhraseUse,
} from "@language-drill/shared";
import { isTranslationContent } from "@language-drill/shared";
import {
  setResolvedPromptClient,
  setResolvedPromptVersion,
} from "./observability.js";
import {
  EVALUATION_SYSTEM_PROMPT,
  EVALUATION_SYSTEM_PROMPT_VERSION,
  buildUserPrompt,
  type GrammarGuidance,
  type AttributionKey,
} from "./prompts.js";
import { getPromptOrFallback, sha8 } from "./prompts-registry.js";
import { ContentRejectedError } from "./content-rejected-error.js";
import { applyShaped, extractToolUse, shapeToolRequest, type Effort } from "./model-request.js";

// ---------------------------------------------------------------------------
// Tool schema — mirrors EvaluationResult type
// ---------------------------------------------------------------------------

export const EVALUATION_TOOL_NAME = "submit_evaluation";

/** The closed `phraseUse` verdict set (mirrors the shared `PhraseUse` type). */
const PHRASE_USE_VALUES = ["used", "avoided", "mis-collocated"] as const satisfies readonly PhraseUse[];

/**
 * Build the `submit_evaluation` tool. When `attributionKeys` is non-empty,
 * each error gains an OPTIONAL `grammarPointKey` whose value is constrained to
 * a closed `enum` of the exercise's in-scope curriculum keys — so the (Haiku)
 * evaluator can attribute an error to a point but can never invent a key.
 */
export function buildEvaluationTool(
  attributionKeys?: readonly AttributionKey[],
  opts?: { phraseTarget?: boolean },
): Anthropic.Tool {
  const errorProps: Record<string, unknown> = {
    type: {
      type: "string",
      enum: ["grammar", "vocabulary", "spelling", "pragmatics"],
      description: "Category of the error.",
    },
    severity: {
      type: "string",
      enum: ["minor", "major"],
      description:
        "Severity: minor (does not impede communication) or major (changes meaning or is ungrammatical).",
    },
    text: { type: "string", description: "The erroneous text from the user's answer." },
    correction: { type: "string", description: "The corrected version of the text." },
    explanation: {
      type: "string",
      description: "Brief explanation of why this is an error and how to fix it.",
    },
  };

  if (attributionKeys && attributionKeys.length > 0) {
    errorProps.grammarPointKey = {
      type: "string",
      enum: attributionKeys.map((k) => k.key),
      description:
        "OPTIONAL. The curriculum key of the grammar point THIS error violates. " +
        "Must be one of the keys listed in the user message's 'Grammar points in scope' block. " +
        "Omit entirely if the error does not violate any listed point (e.g. a vocabulary or spelling slip).",
    };
  }

  // Phrase translations only: a required `phraseUse` verdict, inserted
  // directly after `errors` so the model commits to it with its error list in
  // hand (a mis-collocation is listed as an error). Absent otherwise, so every
  // other exercise's schema stays byte-identical.
  const phraseProps: Record<string, unknown> = opts?.phraseTarget
    ? {
        phraseUse: {
          type: "string",
          enum: [...PHRASE_USE_VALUES],
          description:
            "Whether the answer uses the Target Phrase (see the user message): " +
            "used = the phrase or an accepted variant, in any inflection; " +
            "avoided = a correct sentence that works around the phrase; " +
            "mis-collocated = a listed mis-collocation or another wrong collocate / calque.",
        },
      }
    : {};

  return {
    name: EVALUATION_TOOL_NAME,
    description:
      "Submit the structured evaluation result for a language exercise answer.",
    input_schema: {
      type: "object" as const,
      // `reasoning` MUST stay the first property: with a forced tool call and
      // no extended thinking, field order is the only place the model can
      // verify morphology BEFORE committing to scores. It is private — parsed
      // out and never returned to the user (see parseEvaluationResult).
      properties: {
        reasoning: {
          type: "string",
          description:
            "Private verification scratchpad (never shown to the learner). " +
            "Before scoring: segment the user's answer morpheme by morpheme, " +
            "compare each form against what the sentence requires, and check " +
            "every rule you are about to state in feedback against these " +
            "specific forms. 2-4 short sentences.",
        },
        score: { type: "number", description: "Overall score from 0.0 to 1.0 combining all evaluation factors." },
        grammarAccuracy: { type: "number", description: "Grammar accuracy score from 0.0 to 1.0. Covers morphology, syntax, agreement, tense, word order." },
        vocabularyRange: { type: "string", description: 'CEFR level string (A1–C2) representing the sophistication of vocabulary used.' },
        taskAchievement: { type: "number", description: "Task achievement score from 0.0 to 1.0. How well the answer fulfills the exercise requirements." },
        feedback: { type: "string", description: "Concise, encouraging explanation of what was good and what needs improvement." },
        errors: {
          type: "array",
          description: "Array of specific errors found in the answer.",
          items: {
            type: "object",
            properties: errorProps,
            // grammarPointKey is intentionally NOT required (attribution is best-effort).
            required: ["type", "severity", "text", "correction", "explanation"],
          },
        },
        ...phraseProps,
        // Directly after `errors` so the model writes it with its error list
        // already committed. Consumed by the "hear the corrected sentence"
        // audio (docs/superpowers/specs/2026-11-08-hear-corrected-sentence-design.md).
        correctedAnswer: {
          type: "string",
          description:
            "The learner's full answer with every listed error fixed, kept as close to their wording as possible. " +
            "If the answer does not accomplish the task (different meaning from the source, part of the source untranslated, " +
            "required keywords/structure/register missing, or written in the wrong language), rewrite it so it fully does, " +
            "still staying as close to their wording as the task allows. If there are no errors and the task is achieved, " +
            "repeat the answer verbatim. For a cloze: only the corrected word(s) for the blank, not the sentence.",
        },
        estimatedCefrEvidence: { type: "string", description: 'The CEFR level this answer provides evidence for (e.g. "B1").' },
      },
      required: [
        "reasoning", "score", "grammarAccuracy", "vocabularyRange",
        "taskAchievement", "feedback", "errors",
        ...(opts?.phraseTarget ? ["phraseUse"] : []),
        "correctedAnswer", "estimatedCefrEvidence",
      ],
    },
  };
}

/** Back-compat default tool (no attribution field). */
export const EVALUATION_TOOL: Anthropic.Tool = buildEvaluationTool();

// ---------------------------------------------------------------------------
// Input type
// ---------------------------------------------------------------------------

export type EvaluateAnswerInput = {
  exercise: ExerciseContent;
  userAnswer: string;
  language: Language;
  difficulty: CefrLevel;
  /**
   * Authoritative curriculum grounding for the exercise's grammar point,
   * resolved by the caller from `exercises.grammarPointKey`. When present it is
   * appended to the user prompt so the evaluator grounds its feedback
   * in the curriculum rather than confabulating a rule. Omitted when the
   * exercise has no `grammarPointKey` or the key is unknown.
   */
  grammarGuidance?: GrammarGuidance;
  /**
   * The closed set of curriculum grammar-point keys (key + display name) in
   * scope for this exercise's (language, level). Resolved by the caller from
   * `grammarPointsAtOrBelow`. When present, the evaluator may attribute each
   * error to one of these keys (constrained by the tool-schema enum + the
   * user-prompt list); when absent, attribution is skipped (keys → null).
   */
  attributionKeys?: readonly AttributionKey[];
  /**
   * CLOZE only: whether the learner actually revealed the multiple-choice
   * option chips. They are collapsed behind a "show answer options" toggle in
   * the UI, so a stored `options` array does NOT mean the learner saw one —
   * without this flag the evaluator was told the learner picked from a list it
   * then held them to, marking valid free-production answers wrong.
   *
   * Defaults to `false` (the UI's own default and the safe posture): an
   * evaluator that cannot confirm the reveal must judge the answer as free
   * production against the visible sentence alone.
   */
  optionsRevealed?: boolean;
  /**
   * Phase-2: bypass the Langfuse registry and use this verbatim as the
   * system prompt. Used by `pnpm eval` (the eval runner) to evaluate
   * dataset items against a candidate prompt. When set, the trace's
   * `promptVersion` is stamped `override:<sha8(text)>` so dashboards
   * can cohort eval-run traffic separately from production traces.
   */
  systemPromptOverride?: string;
  /**
   * Eval-runner escape hatch (sibling of `systemPromptOverride`): run this
   * evaluation on a different model than the production `MODEL` constant.
   * Used by `pnpm eval --model <id>` to A/B model arms against a dataset.
   * Never set on the production request path.
   */
  modelOverride?: string;
  /**
   * Eval-runner escape hatch: run the arm with adaptive thinking at low
   * effort (and a larger max_tokens so thinking spend can't truncate the
   * forced tool call). Only meaningful on models that support adaptive
   * thinking. Used by `pnpm eval --thinking adaptive`. Never set on the
   * production request path.
   */
  thinkingOverride?: "adaptive";
  /**
   * Eval-runner escape hatch: send this effort as `output_config.effort`.
   * Throws on models without effort support. Never set on the production
   * request path.
   */
  effortOverride?: Effort;
};

// ---------------------------------------------------------------------------
// Result parsing & validation
// ---------------------------------------------------------------------------

const VALID_ERROR_TYPES = new Set(["grammar", "vocabulary", "spelling", "pragmatics"]);
const VALID_SEVERITIES = new Set(["minor", "major"]);

/**
 * Validates and coerces a raw tool-use input into an EvaluationResult.
 * Throws if the structure is invalid.
 *
 * @param validKeys When present, each error's `grammarPointKey` is kept only
 *   if it is in this set; keys absent from the set (or the set itself absent)
 *   are coerced to null.
 * @param opts.phraseTarget The exercise has a `targetPhrase`: `phraseUse` is
 *   required (a missing / out-of-set value throws, so the caller's
 *   malformed-verdict retry runs) and returned. Otherwise it is never returned.
 */
export function parseEvaluationResult(
  input: unknown,
  validKeys?: ReadonlySet<string>,
  opts?: { phraseTarget?: boolean },
): EvaluationResult {
  if (typeof input !== "object" || input === null) {
    throw new Error("Evaluation result must be an object");
  }

  const raw = input as Record<string, unknown>;

  // Validate required numeric fields
  for (const field of ["score", "grammarAccuracy", "taskAchievement"] as const) {
    if (typeof raw[field] !== "number" || raw[field] < 0 || raw[field] > 1) {
      throw new Error(
        `Invalid ${field}: must be a number between 0 and 1, got ${JSON.stringify(raw[field])}`,
      );
    }
  }

  // Validate required string fields
  for (const field of ["vocabularyRange", "feedback", "estimatedCefrEvidence"] as const) {
    if (typeof raw[field] !== "string" || (raw[field] as string).length === 0) {
      throw new Error(
        `Invalid ${field}: must be a non-empty string, got ${JSON.stringify(raw[field])}`,
      );
    }
  }

  let phraseUse: PhraseUse | undefined;
  if (opts?.phraseTarget) {
    if (!(PHRASE_USE_VALUES as readonly unknown[]).includes(raw.phraseUse)) {
      throw new Error(
        `Invalid phraseUse: must be one of ${PHRASE_USE_VALUES.join(", ")}, got ${JSON.stringify(raw.phraseUse)}`,
      );
    }
    phraseUse = raw.phraseUse as PhraseUse;
  }

  // Validate errors array
  if (!Array.isArray(raw.errors)) {
    throw new Error("Invalid errors: must be an array");
  }

  const errors = (raw.errors as unknown[]).map((err, i) => {
    if (typeof err !== "object" || err === null) {
      throw new Error(`Invalid error at index ${i}: must be an object`);
    }
    const e = err as Record<string, unknown>;

    if (!VALID_ERROR_TYPES.has(e.type as string)) {
      throw new Error(
        `Invalid error type at index ${i}: got ${JSON.stringify(e.type)}`,
      );
    }
    if (!VALID_SEVERITIES.has(e.severity as string)) {
      throw new Error(
        `Invalid error severity at index ${i}: got ${JSON.stringify(e.severity)}`,
      );
    }
    for (const field of ["text", "correction", "explanation"] as const) {
      if (typeof e[field] !== "string") {
        throw new Error(
          `Invalid error ${field} at index ${i}: must be a string`,
        );
      }
    }

    // Per-error attribution (Phase 3): keep the key only if it is in the
    // exercise's in-scope set; otherwise null. Null when absent or no set.
    let grammarPointKey: string | null = null;
    if (validKeys && typeof e.grammarPointKey === "string" && validKeys.has(e.grammarPointKey)) {
      grammarPointKey = e.grammarPointKey;
    }

    return {
      type: e.type as "grammar" | "vocabulary" | "spelling" | "pragmatics",
      severity: e.severity as "minor" | "major",
      text: e.text as string,
      correction: e.correction as string,
      explanation: e.explanation as string,
      grammarPointKey,
    };
  });

  return {
    score: raw.score as number,
    grammarAccuracy: raw.grammarAccuracy as number,
    vocabularyRange: raw.vocabularyRange as string,
    taskAchievement: raw.taskAchievement as number,
    feedback: raw.feedback as string,
    errors,
    estimatedCefrEvidence: raw.estimatedCefrEvidence as string,
    ...(phraseUse ? { phraseUse } : {}),
    // Optional and never fatal: a missing / malformed value only hides the
    // corrected-sentence audio, it must not fail the grading.
    ...(typeof raw.correctedAnswer === "string" ? { correctedAnswer: raw.correctedAnswer } : {}),
  };
}

// ---------------------------------------------------------------------------
// Main evaluation function
// ---------------------------------------------------------------------------

// Evaluation runs on Sonnet 5 (no thinking — the request shaping below sends
// an explicit `thinking: disabled` and omits `temperature`, both required by
// Sonnet 5's API surface). Model history on this surface:
//  - Haiku 4.5 (latency optimization) missed a real morphological error
//    ("çalışmayorum" scored 0.85, grammarAccuracy 1.0), confabulated suffix
//    paradigms (invented "-do/-dö" forms of -DI), and misattributed a slip to
//    deliberate vocabulary choice ("atışlar") — reverted 2026-07-05 (#525).
//    Verdict quality gates this surface: a missed error corrupts mastery
//    tracking, not just feedback prose.
//  - Sonnet 4.6 → Sonnet 5 (2026-07-05, day-of-GA): verdict parity at N=38
//    (35-item prod sample + 3 hard-morphology cases), better p95 latency
//    (13.3s vs 19.0s), ~33% cheaper under intro pricing, and no duplicate
//    error entries (4.6 emitted dupes on 2/35 items).
// Model changes are gated by the `pnpm eval` harness (`--model` arm vs. the
// `eval-hard-morphology` dataset seeded by `pnpm eval:seed`) and reversible
// by restoring this one constant. NOTE: changing the model is NOT a
// prompt-body edit, so `EVALUATION_SYSTEM_PROMPT_VERSION` is intentionally NOT
// bumped for the model part of a change — Langfuse records the model natively
// on each generation.
const MODEL = "claude-sonnet-5" as const;
/** The evaluator's production model; eval scripts price against this so costs never drift. */
export const EVALUATION_MODEL = MODEL;

/**
 * Max tokens for evaluation responses. Sized for the required `reasoning`
 * scratchpad (first tool field) plus feedback + errors; 1024 was the
 * pre-reasoning budget and risks truncating the forced tool call mid-JSON.
 */
const MAX_TOKENS = 2048;

/**
 * Max tokens when an eval arm runs with adaptive thinking
 * (`thinkingOverride: "adaptive"`): thinking spend counts against
 * `max_tokens`, so the plain 2048 tool-call budget would truncate.
 */
const ADAPTIVE_MAX_TOKENS = 8192;

/** Attempts per evaluation when the verdict is malformed (see evaluateAnswer). */
const EVALUATION_MAX_ATTEMPTS = 2;

/**
 * SDK request timeout for the (non-streaming, user-waiting) evaluation call.
 * The submit→feedback loop is interactive, so we fail fast rather than inherit
 * the SDK's 10-minute default. ~30 s leaves room for a slow-but-real Sonnet
 * response generating up to MAX_TOKENS (reasoning + feedback) while bounding
 * the tail; free-writing eval (longer outputs) uses 45 s. (Req 4.1)
 */
export const EVAL_REQUEST_TIMEOUT_MS = 30_000;

/**
 * One retry instead of the SDK default of 2. A transient upstream blip gets a
 * single fast retry; beyond that we surface the failure as `502 AI_UNAVAILABLE`
 * rather than letting exponential backoff triple the latency a user waits
 * through. (Req 4.1, 4.5)
 */
export const EVAL_MAX_RETRIES = 1;

/**
 * Evaluates a user's answer to a language exercise using Claude.
 *
 * Constructs the prompt, calls Claude with tool use for structured output,
 * parses and returns a validated EvaluationResult.
 *
 * @throws Error if Claude API call fails or response is malformed
 */
export async function evaluateAnswer(
  client: Anthropic,
  input: EvaluateAnswerInput,
): Promise<EvaluationResult> {
  const {
    exercise,
    userAnswer,
    language,
    difficulty,
    grammarGuidance,
    attributionKeys,
    optionsRevealed,
    systemPromptOverride,
    modelOverride,
    thinkingOverride,
    effortOverride,
  } = input;

  const phraseTarget = isTranslationContent(exercise) && Boolean(exercise.targetPhrase);

  const userPrompt = buildUserPrompt(
    exercise,
    userAnswer,
    language,
    difficulty,
    grammarGuidance,
    attributionKeys,
    { optionsRevealed },
  );

  // Resolve the system prompt. Three paths:
  //   - override (eval runner): use verbatim, stamp `override:<sha8>` cohort.
  //   - registry hit: `langfuse:<N>` cohort, fromFallback=false.
  //   - registry miss / outage / unset: `fallback:<localVersion>` cohort.
  // The registry helper handles `setResolvedPromptVersion` for the latter
  // two; the override path sets it explicitly here.
  let systemPromptText: string;
  if (systemPromptOverride !== undefined) {
    systemPromptText = systemPromptOverride;
    setResolvedPromptVersion(`override:${sha8(systemPromptOverride)}`, false);
    // No live Langfuse prompt to link — clear in case a prior call in this
    // ALS scope had set a real client. (Today there's never a second call
    // in scope, but keep the invariant: every promptVersion set is paired
    // with a matching promptClient set.)
    setResolvedPromptClient(null);
  } else {
    const resolved = await getPromptOrFallback(
      "evaluate-system-prompt",
      EVALUATION_SYSTEM_PROMPT,
      EVALUATION_SYSTEM_PROMPT_VERSION,
    );
    systemPromptText = resolved.text;
  }

  const effectiveModel = modelOverride ?? MODEL;
  const shaped = shapeToolRequest(effectiveModel, {
    tool: buildEvaluationTool(attributionKeys, { phraseTarget }),
    thinking: thinkingOverride === "adaptive" ? "adaptive" : "off",
    temperature: 0,
    effort: effortOverride ?? (thinkingOverride === "adaptive" ? "low" : undefined),
    // Strict decoding keeps `errors` an array. Without it Sonnet 5 sometimes
    // returned the whole list as a JSON-ENCODED STRING to dodge escaping a
    // nested quote (observed 2026-10-10: an explanation quoting "¿" left the
    // string itself invalid JSON), and the parse failure surfaced to the
    // learner as a failed grading — ~3% of submissions in an eval replay.
    strict: true,
  });

  const request = applyShaped({
    model: effectiveModel,
    max_tokens:
      thinkingOverride === "adaptive" ? ADAPTIVE_MAX_TOKENS : MAX_TOKENS,
    system: [
      {
        type: "text" as const,
        text: systemPromptText,
        cache_control: { type: "ephemeral" as const },
      },
    ],
    messages: [
      {
        role: "user" as const,
        content: userPrompt,
      },
    ],
  }, shaped);

  const validKeys =
    attributionKeys && attributionKeys.length > 0
      ? new Set(attributionKeys.map((k) => k.key))
      : undefined;

  // One retry on a malformed verdict (a missing tool call, or a tool input the
  // parser rejects). Strict mode makes this rare but not impossible — a
  // required field still went missing once in 80 strict replays. A refusal is
  // deterministic and is never retried. Any second failure is thrown as before.
  for (let attempt = 1; ; attempt++) {
    const response = await client.messages.create(request);
    try {
      // A safety refusal throws ContentRejectedError; a missing/wrong tool call
      // throws NoToolCallError.
      const toolInput = extractToolUse(response, EVALUATION_TOOL_NAME, {
        refusalMessage: "Claude refused to evaluate this answer.",
      });
      return parseEvaluationResult(toolInput, validKeys, { phraseTarget });
    } catch (err) {
      if (err instanceof ContentRejectedError || attempt >= EVALUATION_MAX_ATTEMPTS) throw err;
    }
  }
}
