import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  CefrLevel,
  ExerciseType,
  Language,
  isClozeContent,
  isTranslationContent,
  isVocabRecallContent,
  TOPIC_HINT_VALUES,
  type PhraseTargetSeed,
  type VocabRecallContent,
} from "@language-drill/shared";
import { getGrammarPoint } from "@language-drill/db";

import { createClaudeClient, shapeToolRequest } from "./index.js";
import { FREE_WRITING_GENERATION_SYSTEM_PROMPT } from "./free-writing-generation-prompts.js";
import {
  CLOZE_GENERATION_TOOL,
  DICTATION_GENERATION_TOOL,
  DICTATION_VOICE_POOL_BY_LANGUAGE,
  FREE_WRITING_GENERATION_TOOL,
  dictationVoicePoolFor,
  GENERATION_MODEL,
  FAST_GENERATION_MODEL,
  generationModelFor,
  GENERATION_TEMPERATURE,
  GENERATION_TOOL_BY_TYPE,
  SENTENCE_CONSTRUCTION_GENERATION_TOOL,
  TOOL_NAME_BY_TYPE,
  TRANSLATION_GENERATION_TOOL,
  TRANSLATION_PHRASE_GENERATION_TOOL,
  generationToolFor,
  VOCAB_RECALL_GENERATION_TOOL,
  exerciseDraftId,
  generateBatch,
  generateOneDraft,
  parseGeneratedClozeDraft,
  parseGeneratedConjugationDraft,
  parseGeneratedTranslationDraft,
  parseGeneratedVocabRecallDraft,
  parseGeneratedContextualParaphraseDraft,
  parseGeneratedDictationDraft,
  parseGeneratedFreeWritingDraft,
  parseGeneratedSentenceConstructionDraft,
  resolveTopicDomain,
  type GenerationSpec,
} from "./generate.js";

// Wrap `buildGenerationSystemPrompt` in a call-through spy so the
// `systemPromptOverride` seam test can assert it is NOT invoked on the
// override path (Req 2.1) while leaving every other export — and the
// function's real behavior — untouched for the rest of the suite (Req 2.2).
vi.mock("./generation-prompts.js", async (importActual) => {
  const actual =
    await importActual<typeof import("./generation-prompts.js")>();
  return {
    ...actual,
    buildGenerationSystemPrompt: vi.fn(actual.buildGenerationSystemPrompt),
  };
});
import { buildGenerationSystemPrompt } from "./generation-prompts.js";
import { requestShape } from "./test-utils/request-shape";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const grammarPoint = getGrammarPoint("es-b1-present-subjunctive");
if (!grammarPoint) {
  throw new Error(
    "test fixture missing: curriculum entry 'es-b1-present-subjunctive'",
  );
}

const baseSpec: GenerationSpec = {
  language: Language.ES,
  cefrLevel: CefrLevel.B1,
  exerciseType: ExerciseType.CLOZE,
  grammarPoint,
  topicDomain: null,
  count: 1,
  batchSeed: "test-seed",
};

const validClozeInput = {
  instructions: "Fill the blank with the correct subjunctive form.",
  sentence: "Espero que ___ a tiempo.",
  correctAnswer: "lleguen",
};

const validTranslationInput = {
  instructions: "Translate the following sentence into Spanish.",
  sourceText: "I hope you arrive on time.",
  sourceLanguage: "EN",
  targetLanguage: "ES",
  referenceTranslation: "Espero que llegues a tiempo.",
};

const validVocabInput = {
  instructions: "Produce the word that fits the description.",
  prompt: "A place where books are borrowed.",
  expectedWord: "biblioteca",
  hints: ["Starts with B", "8 letters"],
  exampleSentence: "Voy a la biblioteca para estudiar.",
};

const baseUsage = {
  input_tokens: 100,
  cache_creation_input_tokens: 50,
  cache_read_input_tokens: 0,
  output_tokens: 200,
};

// ---------------------------------------------------------------------------
// Cross-file invariants
// ---------------------------------------------------------------------------

describe("GENERATION_MODEL", () => {
  it("matches the literal evaluate.ts pins (cross-file invariant)", () => {
    expect(GENERATION_MODEL).toBe("claude-sonnet-4-6");
  });
});

describe("Tool-name DRY", () => {
  it("TOOL_NAME_BY_TYPE.cloze === CLOZE_GENERATION_TOOL.name", () => {
    expect(TOOL_NAME_BY_TYPE.cloze).toBe(CLOZE_GENERATION_TOOL.name);
  });

  it("TOOL_NAME_BY_TYPE.translation === TRANSLATION_GENERATION_TOOL.name", () => {
    expect(TOOL_NAME_BY_TYPE.translation).toBe(
      TRANSLATION_GENERATION_TOOL.name,
    );
  });

  it("TOOL_NAME_BY_TYPE.vocab_recall === VOCAB_RECALL_GENERATION_TOOL.name", () => {
    expect(TOOL_NAME_BY_TYPE.vocab_recall).toBe(
      VOCAB_RECALL_GENERATION_TOOL.name,
    );
  });
});

// ---------------------------------------------------------------------------
// exerciseDraftId
// ---------------------------------------------------------------------------

describe("exerciseDraftId", () => {
  it("is deterministic for identical (spec, ordinal)", () => {
    expect(exerciseDraftId(baseSpec, 0)).toBe(exerciseDraftId(baseSpec, 0));
  });

  it("varies by ordinal", () => {
    expect(exerciseDraftId(baseSpec, 0)).not.toBe(exerciseDraftId(baseSpec, 1));
  });

  it("varies by batchSeed", () => {
    expect(exerciseDraftId(baseSpec, 0)).not.toBe(
      exerciseDraftId({ ...baseSpec, batchSeed: "different" }, 0),
    );
  });

  it("varies by language", () => {
    expect(exerciseDraftId(baseSpec, 0)).not.toBe(
      exerciseDraftId({ ...baseSpec, language: Language.DE }, 0),
    );
  });

  it("returns a UUID-shaped string", () => {
    expect(exerciseDraftId(baseSpec, 0)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedClozeDraft — optional glossEn (R2.3, R2.6)
// ---------------------------------------------------------------------------

describe("parseGeneratedClozeDraft glossEn", () => {
  it("exposes glossEn as an optional property on the cloze tool schema", () => {
    const props = CLOZE_GENERATION_TOOL.input_schema.properties as Record<
      string,
      unknown
    >;
    expect(props.glossEn).toBeDefined();
    // Optional: must NOT be in the tool's required list.
    expect(CLOZE_GENERATION_TOOL.input_schema.required).not.toContain("glossEn");
  });

  it("parses glossEn when present, mirroring context/topicHint", () => {
    const content = parseGeneratedClozeDraft(
      {
        ...validClozeInput,
        glossEn: "My mother is drinking the coffee",
      },
      baseSpec,
    );
    expect(content.glossEn).toBe("My mother is drinking the coffee");
  });

  it("omits glossEn entirely when absent (key not present)", () => {
    const content = parseGeneratedClozeDraft(validClozeInput, baseSpec);
    expect(content.glossEn).toBeUndefined();
    expect("glossEn" in content).toBe(false);
  });

  it("rejects a non-string glossEn (same guard as other optional strings)", () => {
    expect(() =>
      parseGeneratedClozeDraft(
        { ...validClozeInput, glossEn: 42 },
        baseSpec,
      ),
    ).toThrow(/glossEn/);
  });

  it("no longer offers a context field on the cloze tool schema (anti-spoil, 2026-07-12)", () => {
    const props = CLOZE_GENERATION_TOOL.input_schema.properties as Record<
      string,
      unknown
    >;
    expect(props.context).toBeUndefined();
    // glossEn description must not dangle a reference to the removed field.
    expect((props.glossEn as { description: string }).description).not.toContain(
      "`context`",
    );
  });

  it("locks additionalProperties:false so the model cannot emit context (2026-07-12)", () => {
    expect(CLOZE_GENERATION_TOOL.input_schema.additionalProperties).toBe(false);
  });

  it("still parses a stray context input for back-compat (stored rows)", () => {
    const content = parseGeneratedClozeDraft(
      { ...validClozeInput, context: "legacy framing" },
      baseSpec,
    );
    expect(content.context).toBe("legacy framing");
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedVocabRecallDraft — optional acceptableAnswers (2026-07-16)
// ---------------------------------------------------------------------------

describe("parseGeneratedVocabRecallDraft acceptableAnswers", () => {
  it("exposes acceptableAnswers as an optional property on the vocab tool schema", () => {
    const props = VOCAB_RECALL_GENERATION_TOOL.input_schema.properties as Record<
      string,
      unknown
    >;
    expect(props.acceptableAnswers).toBeDefined();
    expect(VOCAB_RECALL_GENERATION_TOOL.input_schema.required).not.toContain(
      "acceptableAnswers",
    );
  });

  it("parses acceptableAnswers when present, normalising each like expectedWord", () => {
    const content = parseGeneratedVocabRecallDraft(
      { ...validVocabInput, acceptableAnswers: ["  gar ", "tren  istasyonu"] },
      baseSpec,
    );
    expect(content.acceptableAnswers).toEqual(["gar", "tren istasyonu"]);
  });

  it("omits acceptableAnswers entirely when absent or empty (key not present)", () => {
    expect("acceptableAnswers" in parseGeneratedVocabRecallDraft(validVocabInput, baseSpec)).toBe(false);
    expect(
      "acceptableAnswers" in
        parseGeneratedVocabRecallDraft({ ...validVocabInput, acceptableAnswers: [] }, baseSpec),
    ).toBe(false);
  });

  it("rejects a whitespace-only acceptableAnswers entry", () => {
    expect(() =>
      parseGeneratedVocabRecallDraft(
        { ...validVocabInput, acceptableAnswers: ["gar", "   "] },
        baseSpec,
      ),
    ).toThrow(/acceptableAnswers\[1\]/);
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedTranslationDraft — optional acceptableAnswers (2026-07-18)
// Enumerating structurally-different renderings (e.g. TR Bence / Bana göre) so
// the validator no longer false-flags them `ambiguous`.
// ---------------------------------------------------------------------------

describe("parseGeneratedTranslationDraft acceptableAnswers", () => {
  it("exposes acceptableAnswers as an optional string[] on the translation tool schema", () => {
    const props = TRANSLATION_GENERATION_TOOL.input_schema.properties as Record<
      string,
      { type: string; items?: { type: string } }
    >;
    expect(props.acceptableAnswers).toBeDefined();
    expect(props.acceptableAnswers.type).toBe("array");
    expect(props.acceptableAnswers.items?.type).toBe("string");
    // Optional — must NOT be in the required set.
    expect(
      (TRANSLATION_GENERATION_TOOL.input_schema.required as string[]) ?? [],
    ).not.toContain("acceptableAnswers");
  });

  it("parses acceptableAnswers verbatim when present (whole-sentence renderings, not normalised)", () => {
    const content = parseGeneratedTranslationDraft(
      {
        ...validTranslationInput,
        acceptableAnswers: ["Bana göre bu doğru.", "Bence bu doğru."],
      },
      baseSpec,
    );
    expect(content.acceptableAnswers).toEqual([
      "Bana göre bu doğru.",
      "Bence bu doğru.",
    ]);
  });

  it("omits acceptableAnswers entirely when absent or empty (key not present)", () => {
    expect(
      "acceptableAnswers" in
        parseGeneratedTranslationDraft(validTranslationInput, baseSpec),
    ).toBe(false);
    expect(
      "acceptableAnswers" in
        parseGeneratedTranslationDraft(
          { ...validTranslationInput, acceptableAnswers: [] },
          baseSpec,
        ),
    ).toBe(false);
  });

  it("rejects a whitespace-only acceptableAnswers entry", () => {
    expect(() =>
      parseGeneratedTranslationDraft(
        {
          ...validTranslationInput,
          acceptableAnswers: ["Bana göre bu doğru.", "   "],
        },
        baseSpec,
      ),
    ).toThrow(/acceptableAnswers\[1\]/);
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedClozeDraft — multiple-choice `options` deduplication
// ---------------------------------------------------------------------------

describe("parseGeneratedClozeDraft options dedup", () => {
  it("removes duplicate distractors, preserving first-occurrence order", () => {
    const content = parseGeneratedClozeDraft(
      { ...validClozeInput, options: ["lleguen", "llegan", "llegan", "llegaron"] },
      baseSpec,
    );
    expect(content.options).toEqual(["lleguen", "llegan", "llegaron"]);
  });

  it("collapses a correct answer repeated among the options to one entry", () => {
    // Observed in prod: "sütü | süti | sütı | sütü" — the answer itself appears
    // twice, a direct giveaway. Dedup leaves it exactly once.
    const content = parseGeneratedClozeDraft(
      { ...validClozeInput, options: ["lleguen", "llegan", "lleguen", "llegaron"] },
      baseSpec,
    );
    expect(content.options).toEqual(["lleguen", "llegan", "llegaron"]);
  });

  it("leaves already-distinct options untouched", () => {
    const content = parseGeneratedClozeDraft(
      { ...validClozeInput, options: ["lleguen", "llegan", "llegaron"] },
      baseSpec,
    );
    expect(content.options).toEqual(["lleguen", "llegan", "llegaron"]);
  });

  it("omits `options` entirely when dedup leaves fewer than two distinct values", () => {
    // A 0/1-option multiple choice is degenerate; fall back to free-text cloze.
    const content = parseGeneratedClozeDraft(
      { ...validClozeInput, options: ["lleguen", "lleguen"] },
      baseSpec,
    );
    expect("options" in content).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// generateBatch (mocked SDK)
// ---------------------------------------------------------------------------

describe("generateBatch", () => {
  const mockCreate = vi.fn();
  const mockClient = {
    messages: { create: mockCreate },
  } as unknown as ReturnType<typeof createClaudeClient>;

  beforeEach(() => {
    mockCreate.mockReset();
  });

  // ---- Happy-path × 3 types ----

  it("request shape for the default model is unchanged (model-request shaping guard)", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: validClozeInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });
    await generateOneDraft(mockClient, baseSpec, 0);
    expect(requestShape(mockCreate.mock.calls[0][0])).toMatchSnapshot();
  });

  it("request shape for a non-phrase translation draft is unchanged (phrases guard)", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "tool_use", id: "toolu_1", name: TOOL_NAME_BY_TYPE.translation, input: validTranslationInput }],
      stop_reason: "tool_use",
      usage: baseUsage,
    });
    await generateOneDraft(mockClient, { ...baseSpec, exerciseType: ExerciseType.TRANSLATION }, 0);
    expect(requestShape(mockCreate.mock.calls[0][0])).toMatchSnapshot();
  });

  it("modelOverride claude-sonnet-5-5 shapes an auto + strict request with the suffix block", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "tool_use", id: "toolu_1", name: TOOL_NAME_BY_TYPE.cloze, input: validClozeInput }],
      stop_reason: "tool_use",
      usage: baseUsage,
    });
    await generateOneDraft(mockClient, { ...baseSpec, modelOverride: "claude-sonnet-5-5" }, 0);
    const req = mockCreate.mock.calls[0][0];
    expect(req.model).toBe("claude-sonnet-5-5");
    expect(req.tool_choice).toEqual({ type: "auto" });
    expect(req.tools[0].strict).toBe(true);
    expect(req.temperature).toBeUndefined();
    expect(req.thinking).toEqual({ type: "between_tools" });
    expect(req.system).toHaveLength(2);
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.system[1]).toEqual({
      type: "text",
      text: `Respond only by calling the ${req.tools[0].name} tool.`,
    });
  });

  it("a reply with no tool call under auto mode is a malformed draft, not a crash", async () => {
    mockCreate.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Here is an exercise..." }],
      usage: baseUsage,
    });
    const r = await generateOneDraft(mockClient, { ...baseSpec, modelOverride: "claude-sonnet-5-5" }, 0);
    expect(r.kind).toBe("malformed");
  });

  it("metadata.modelId follows the override", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "tool_use", id: "toolu_1", name: TOOL_NAME_BY_TYPE.cloze, input: validClozeInput }],
      stop_reason: "tool_use",
      usage: baseUsage,
    });
    const r = await generateOneDraft(mockClient, { ...baseSpec, modelOverride: "claude-opus-5-5" }, 0);
    expect(r.kind).toBe("draft");
    if (r.kind === "draft") expect(r.draft.metadata.modelId).toBe("claude-opus-5-5");
  });

  it("produces a valid cloze draft and dispatches the cloze tool", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: validClozeInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts, tokenUsage, malformedDrafts } = await generateBatch(
      mockClient,
      baseSpec,
    );

    expect(drafts).toHaveLength(1);
    expect(isClozeContent(drafts[0].contentJson)).toBe(true);
    expect(drafts[0].metadata.modelId).toBe(GENERATION_MODEL);
    expect(drafts[0].metadata.grammarPointKey).toBe(grammarPoint.key);
    expect(drafts[0].metadata.inBatchDuplicate).toBe(false);
    expect(tokenUsage.inputTokens).toBe(baseUsage.input_tokens);
    expect(tokenUsage.outputTokens).toBe(baseUsage.output_tokens);
    expect(malformedDrafts).toEqual([]);

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.model).toBe(GENERATION_MODEL);
    expect(callArgs.temperature).toBe(GENERATION_TEMPERATURE);
    expect(callArgs.tools).toHaveLength(1);
    expect(callArgs.tool_choice).toEqual({
      type: "tool",
      name: TOOL_NAME_BY_TYPE.cloze,
    });
    expect(callArgs.system).toEqual([
      {
        type: "text",
        text: expect.any(String),
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("threads acceptableAnswers through the cloze parser when supplied", async () => {
    // Regression: the "Sınıfta sekiz ___ var" case from Turkish A1. The
    // generator must be able to declare every lexeme that satisfies the
    // grammar point so the evaluator marks chair/student/book/etc. as
    // fully correct.
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1b",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: {
            ...validClozeInput,
            acceptableAnswers: ["llegues", "vengas", "estés"],
          },
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts } = await generateBatch(mockClient, baseSpec);
    const content = drafts[0].contentJson;
    expect(content.type).toBe(ExerciseType.CLOZE);
    if (content.type !== ExerciseType.CLOZE) throw new Error("type guard");
    expect(content.acceptableAnswers).toEqual(["llegues", "vengas", "estés"]);
  });

  it("omits acceptableAnswers from the draft when the generator passes an empty array", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1c",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: { ...validClozeInput, acceptableAnswers: [] },
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts } = await generateBatch(mockClient, baseSpec);
    const content = drafts[0].contentJson;
    if (content.type !== ExerciseType.CLOZE) throw new Error("type guard");
    expect(content.acceptableAnswers).toBeUndefined();
  });

  it("rejects acceptableAnswers entries that are empty/whitespace", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1d",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: { ...validClozeInput, acceptableAnswers: ["llegues", "   "] },
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts } = await generateBatch(
      mockClient,
      baseSpec,
    );
    expect(drafts).toEqual([]);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].errorMessage).toContain("acceptableAnswers[1]");
    expect(malformedDrafts[0].errorKind).toBe("other");
  });

  it("produces a valid translation draft and dispatches the translation tool", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_2",
          name: TOOL_NAME_BY_TYPE.translation,
          input: validTranslationInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts } = await generateBatch(mockClient, {
      ...baseSpec,
      exerciseType: ExerciseType.TRANSLATION,
    });

    expect(drafts).toHaveLength(1);
    expect(isTranslationContent(drafts[0].contentJson)).toBe(true);

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.tool_choice.name).toBe(TOOL_NAME_BY_TYPE.translation);
  });

  it("produces a valid vocab_recall draft and dispatches the vocab tool", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_3",
          name: TOOL_NAME_BY_TYPE.vocab_recall,
          input: validVocabInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts } = await generateBatch(mockClient, {
      ...baseSpec,
      exerciseType: ExerciseType.VOCAB_RECALL,
    });

    expect(drafts).toHaveLength(1);
    expect(isVocabRecallContent(drafts[0].contentJson)).toBe(true);

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.tool_choice.name).toBe(TOOL_NAME_BY_TYPE.vocab_recall);
  });

  // ---- Guards ----

  it("rejects EN before any Claude call", async () => {
    const enSpec = { ...baseSpec, language: Language.EN } as unknown as GenerationSpec;
    await expect(generateBatch(mockClient, enSpec)).rejects.toThrow(
      /resolved decision #4/,
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("rejects unsupported exerciseType before any Claude call", async () => {
    const unsupported = {
      ...baseSpec,
      exerciseType: "listening" as unknown as ExerciseType,
    };
    await expect(generateBatch(mockClient, unsupported)).rejects.toThrow(
      /Unsupported exerciseType/,
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  // ---- Per-ordinal loss tolerance ----
  //
  // The three malformed-response cases below used to abort the whole batch;
  // post-loss-tolerance they capture the failure into `malformedDrafts` and
  // continue. With count=1 the batch returns 0 drafts + 1 malformed entry.
  // Token usage still folds in — Claude's call cost real tokens. See
  // `.claude/bugs/cloze-empty-correct-answer/` and
  // `.claude/bugs/vocab-recall-multi-word-rejected/` for the production
  // incidents that motivated the change.

  it("records malformed instead of throwing when no tool_use block is returned", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "text", text: "Sorry, I cannot do that." }],
      stop_reason: "end_turn",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts, tokenUsage } = await generateBatch(
      mockClient,
      baseSpec,
    );

    expect(drafts).toHaveLength(0);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].ordinal).toBe(0);
    expect(malformedDrafts[0].errorMessage).toMatch(
      /ordinal=0 malformed: Generator did not return a tool use block\. Stop reason: end_turn/,
    );
    expect(malformedDrafts[0].errorKind).toBe("no_tool_call:end_turn");
    // Token usage still accounted for — Claude's call cost real tokens.
    expect(tokenUsage.inputTokens).toBe(baseUsage.input_tokens);
    expect(tokenUsage.outputTokens).toBe(baseUsage.output_tokens);
  });

  it("records malformed instead of throwing when the tool name is wrong", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_x",
          name: "submit_random_thing",
          input: validClozeInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts } = await generateBatch(
      mockClient,
      baseSpec,
    );

    expect(drafts).toHaveLength(0);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].errorMessage).toMatch(
      /ordinal=0 malformed: Unexpected tool name: expected "submit_cloze_exercise"/,
    );
  });

  it("records malformed instead of throwing when the parser rejects the tool input", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_y",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: {
            ...validClozeInput,
            sentence: "no blank here", // missing '___' → cloze parser throws
          },
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts } = await generateBatch(
      mockClient,
      baseSpec,
    );

    expect(drafts).toHaveLength(0);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].errorMessage).toMatch(
      /ordinal=0 malformed: cloze draft: invalid sentence/,
    );
  });

  it("salvages surrounding drafts when one ordinal in the middle is malformed", async () => {
    // Three calls: two valid clozes flanking one with an empty correctAnswer
    // (the actual production failure from 2026-05-12, jobId 58f8f79c).
    let callIndex = 0;
    mockCreate.mockImplementation(() => {
      const idx = callIndex++;
      const sentence = `Espero que ___ pronto número ${idx}.`;
      const input = {
        ...validClozeInput,
        sentence,
        // Middle ordinal mimics the production "correctAnswer must contain
        // non-whitespace characters" throw path.
        correctAnswer: idx === 1 ? "" : `lleguen${idx}`,
      };
      return Promise.resolve({
        content: [
          {
            type: "tool_use",
            id: `toolu_${idx}`,
            name: TOOL_NAME_BY_TYPE.cloze,
            input,
          },
        ],
        stop_reason: "tool_use",
        usage: baseUsage,
      });
    });

    const { drafts, malformedDrafts, tokenUsage } = await generateBatch(
      mockClient,
      { ...baseSpec, count: 3 },
    );

    // Surrounding ordinals (0 and 2) survived; ordinal 1 was captured.
    expect(drafts).toHaveLength(2);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].ordinal).toBe(1);
    expect(malformedDrafts[0].errorMessage).toMatch(
      /ordinal=1 malformed: cloze draft: invalid correctAnswer/,
    );

    // All 3 Claude calls fired (no short-circuit), and all 3 contribute to
    // token usage — including the one that produced the malformed payload.
    expect(mockCreate).toHaveBeenCalledTimes(3);
    expect(tokenUsage.inputTokens).toBe(baseUsage.input_tokens * 3);
    expect(tokenUsage.outputTokens).toBe(baseUsage.output_tokens * 3);
  });

  it("accepts vocab_recall multi-word expectedWord and normalizes whitespace", async () => {
    // Regression for `.claude/bugs/vocab-recall-multi-word-rejected/`: the
    // validator used to reject any whitespace in expectedWord, which killed
    // the es-b1-environment-vocab cell every time Claude proposed `medio
    // ambiente` (a canonical positive example from that umbrella's
    // curriculum). The fix relaxes the validator to allow multi-word
    // lexemes and normalizes the stored value (trim + collapse internal
    // whitespace runs) so dedup, grading, and display all agree.
    let callIndex = 0;
    mockCreate.mockImplementation(() => {
      const idx = callIndex++;
      // Ordinal 0: messy whitespace around a multi-word lexeme — exercises
      // both the "multi-word is fine" and the normalization paths.
      const expectedWord = idx === 0 ? "  medio   ambiente " : `palabra${idx}`;
      return Promise.resolve({
        content: [
          {
            type: "tool_use",
            id: `toolu_v_${idx}`,
            name: TOOL_NAME_BY_TYPE.vocab_recall,
            input: {
              ...validVocabInput,
              prompt: `Definition ${idx}.`,
              expectedWord,
              exampleSentence: `Ejemplo ${idx} con ${expectedWord.trim()}.`,
            },
          },
        ],
        stop_reason: "tool_use",
        usage: baseUsage,
      });
    });

    const { drafts, malformedDrafts } = await generateBatch(mockClient, {
      ...baseSpec,
      exerciseType: ExerciseType.VOCAB_RECALL,
      count: 2,
    });

    expect(drafts).toHaveLength(2);
    expect(malformedDrafts).toHaveLength(0);
    expect(isVocabRecallContent(drafts[0].contentJson)).toBe(true);
    const firstContent = drafts[0].contentJson as VocabRecallContent;
    expect(firstContent.expectedWord).toBe("medio ambiente");
    const secondContent = drafts[1].contentJson as VocabRecallContent;
    expect(secondContent.expectedWord).toBe("palabra1");
  });

  it("captures vocab_recall whitespace-only expectedWord as malformed", async () => {
    // The relaxed validator still rejects whitespace-only `expectedWord`:
    // multi-word is fine, but the lexeme has to contain at least one
    // non-whitespace character.
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_v_ws",
          name: TOOL_NAME_BY_TYPE.vocab_recall,
          input: {
            ...validVocabInput,
            expectedWord: "   ",
          },
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts } = await generateBatch(mockClient, {
      ...baseSpec,
      exerciseType: ExerciseType.VOCAB_RECALL,
      count: 1,
    });

    expect(drafts).toHaveLength(0);
    expect(malformedDrafts).toHaveLength(1);
    expect(malformedDrafts[0].errorMessage).toMatch(
      /ordinal=0 malformed: vocab_recall draft: invalid expectedWord: must contain non-whitespace characters/,
    );
  });

  it("returns an empty drafts array when every ordinal is malformed", async () => {
    // The cell-level orchestrator (runOneCell) decides this is a fail-closed
    // condition; generateBatch itself just reports it.
    mockCreate.mockResolvedValue({
      content: [{ type: "text", text: "I cannot do that." }],
      stop_reason: "end_turn",
      usage: baseUsage,
    });

    const { drafts, malformedDrafts } = await generateBatch(mockClient, {
      ...baseSpec,
      count: 3,
    });

    expect(drafts).toHaveLength(0);
    expect(malformedDrafts).toHaveLength(3);
    expect(malformedDrafts.map((m) => m.ordinal)).toEqual([0, 1, 2]);
  });

  // ---- Within-batch behavior ----

  it("sends a byte-identical system prompt for every ordinal so prompt caching hits across the batch", async () => {
    let callIndex = 0;
    mockCreate.mockImplementation(() => {
      const idx = callIndex++;
      return Promise.resolve({
        content: [
          {
            type: "tool_use",
            id: `toolu_${idx}`,
            name: TOOL_NAME_BY_TYPE.cloze,
            input: {
              ...validClozeInput,
              sentence: `Yo ___ ejercicio número ${idx} aquí.`,
            },
          },
        ],
        stop_reason: "tool_use",
        usage: baseUsage,
      });
    });

    const { drafts } = await generateBatch(mockClient, {
      ...baseSpec,
      count: 3,
    });

    expect(drafts).toHaveLength(3);
    const systemTexts = mockCreate.mock.calls.map(
      (c) => c[0].system[0].text as string,
    );
    expect(systemTexts[0]).toBe(systemTexts[1]);
    expect(systemTexts[1]).toBe(systemTexts[2]);
    // Recent-stems hint renders "(none yet)" because intra-batch feedback is
    // dropped — this is the cache-stability guarantee.
    expect(systemTexts[0]).toContain("(none yet)");
    expect(systemTexts[2]).not.toContain("yo ___ ejercicio numero 0 aqui.");
  });

  // ---- Token aggregation ----

  it("aggregates tokenUsage across drafts (3-draft happy path)", async () => {
    const usage = {
      input_tokens: 100,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 50,
      output_tokens: 200,
    };
    let callIndex = 0;
    mockCreate.mockImplementation(() => {
      const idx = callIndex++;
      return Promise.resolve({
        content: [
          {
            type: "tool_use",
            id: `toolu_${idx}`,
            name: TOOL_NAME_BY_TYPE.cloze,
            input: {
              ...validClozeInput,
              sentence: `Frase ${idx} con ___ aquí.`,
            },
          },
        ],
        stop_reason: "tool_use",
        usage,
      });
    });

    const { tokenUsage } = await generateBatch(mockClient, {
      ...baseSpec,
      count: 3,
    });

    expect(tokenUsage).toEqual({
      inputTokens: 300,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 150,
      outputTokens: 600,
    });
  });

  it("falls back to 0 when usage cache fields are missing", async () => {
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: validClozeInput,
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 100, output_tokens: 200 },
    });

    const { tokenUsage } = await generateBatch(mockClient, baseSpec);
    expect(tokenUsage.cacheCreationInputTokens).toBe(0);
    expect(tokenUsage.cacheReadInputTokens).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// systemPromptOverride seam (eval-harness) — Req 2.1, 2.2
// ---------------------------------------------------------------------------

describe("generateBatch systemPromptOverride", () => {
  const mockCreate = vi.fn();
  const mockClient = {
    messages: { create: mockCreate },
  } as unknown as ReturnType<typeof createClaudeClient>;
  const buildSpy = vi.mocked(buildGenerationSystemPrompt);

  beforeEach(() => {
    mockCreate.mockReset();
    buildSpy.mockClear();
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "toolu_override",
          name: TOOL_NAME_BY_TYPE.cloze,
          input: validClozeInput,
        },
      ],
      stop_reason: "tool_use",
      usage: baseUsage,
    });
  });

  it("uses the override body verbatim as the cached system block and skips buildGenerationSystemPrompt", async () => {
    const override =
      "VERBATIM OVERRIDE SYSTEM PROMPT — must not fetch from Langfuse.";

    await generateBatch(mockClient, {
      ...baseSpec,
      systemPromptOverride: override,
    });

    // (a) the request's system[0].text is the override verbatim, still wrapped
    // with the same ephemeral cache_control the no-override path uses.
    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.system).toEqual([
      {
        type: "text",
        text: override,
        cache_control: { type: "ephemeral" },
      },
    ]);
    // and the internal builder (Langfuse fetch) was never invoked.
    expect(buildSpy).not.toHaveBeenCalled();
  });

  it("falls through to buildGenerationSystemPrompt when no override is set (unchanged behavior)", async () => {
    await generateBatch(mockClient, baseSpec);

    // (b) without an override the builder runs and its (fallback) text is used.
    expect(buildSpy).toHaveBeenCalledTimes(1);
    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.system).toEqual([
      {
        type: "text",
        text: expect.any(String),
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(callArgs.system[0].text).not.toBe("");
  });
});

// ---------------------------------------------------------------------------
// sentence-construction generation tool
// ---------------------------------------------------------------------------

describe("sentence-construction generation tool", () => {
  it("registers the tool name", () => {
    expect(TOOL_NAME_BY_TYPE[ExerciseType.SENTENCE_CONSTRUCTION]).toBe(
      "submit_sentence_construction_exercise",
    );
  });
  it("maps the type to its tool, named consistently", () => {
    const tool = GENERATION_TOOL_BY_TYPE[ExerciseType.SENTENCE_CONSTRUCTION];
    expect(tool).toBe(SENTENCE_CONSTRUCTION_GENERATION_TOOL);
    expect(tool.name).toBe(TOOL_NAME_BY_TYPE[ExerciseType.SENTENCE_CONSTRUCTION]);
  });
  it("requires the core fields and declares promptMode/modelAnswers", () => {
    const schema = SENTENCE_CONSTRUCTION_GENERATION_TOOL.input_schema as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(schema.required).toEqual(
      expect.arrayContaining(["instructions", "promptMode", "prompt", "modelAnswers"]),
    );
    expect(schema.properties).toHaveProperty("keywords");
    expect(schema.properties).toHaveProperty("register");
    expect(schema.properties).toHaveProperty("targetStructure");
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedSentenceConstructionDraft
// ---------------------------------------------------------------------------

describe("parseGeneratedSentenceConstructionDraft", () => {
  const spec: GenerationSpec = {
    ...baseSpec,
    exerciseType: ExerciseType.SENTENCE_CONSTRUCTION,
  };

  it("parses a valid grammar_target draft", () => {
    const out = parseGeneratedSentenceConstructionDraft(
      {
        instructions: "Write one sentence in Spanish.",
        promptMode: "grammar_target",
        prompt: "Write a sentence using the present subjunctive to express a wish.",
        targetStructure: "present subjunctive",
        modelAnswers: ["Espero que vengas.", "Ojalá llueva."],
      },
      spec,
    );
    expect(out.type).toBe(ExerciseType.SENTENCE_CONSTRUCTION);
    expect(out.promptMode).toBe("grammar_target");
    expect(out.modelAnswers).toHaveLength(2);
  });

  it("parses keywords mode with a non-empty keyword list", () => {
    const out = parseGeneratedSentenceConstructionDraft(
      {
        instructions: "Write one sentence.",
        promptMode: "keywords",
        prompt: "Use these words: ayer, biblioteca, libro.",
        keywords: ["ayer", "biblioteca", "libro"],
        modelAnswers: ["Ayer olvidé un libro en la biblioteca.", "Ayer fui a la biblioteca por un libro."],
      },
      spec,
    );
    expect(out.keywords).toEqual(["ayer", "biblioteca", "libro"]);
  });

  it("rejects keywords mode with no keywords", () => {
    expect(() =>
      parseGeneratedSentenceConstructionDraft(
        { instructions: "x", promptMode: "keywords", prompt: "p", modelAnswers: ["a", "b"] },
        spec,
      ),
    ).toThrow(/keywords/);
  });

  it("rejects an unknown promptMode", () => {
    expect(() =>
      parseGeneratedSentenceConstructionDraft(
        { instructions: "x", promptMode: "freeform", prompt: "p", modelAnswers: ["a", "b"] },
        spec,
      ),
    ).toThrow(/promptMode/);
  });

  it("rejects fewer than 2 or more than 3 model answers", () => {
    expect(() =>
      parseGeneratedSentenceConstructionDraft(
        { instructions: "x", promptMode: "situation", prompt: "p", modelAnswers: ["only one"] },
        spec,
      ),
    ).toThrow(/modelAnswers/);
  });

  it("rejects more than 3 model answers", () => {
    expect(() =>
      parseGeneratedSentenceConstructionDraft(
        { instructions: "x", promptMode: "situation", prompt: "p", modelAnswers: ["a", "b", "c", "d"] },
        spec,
      ),
    ).toThrow(/modelAnswers/);
  });

  it("drops keywords supplied outside keywords mode", () => {
    const out = parseGeneratedSentenceConstructionDraft(
      { instructions: "x", promptMode: "situation", prompt: "p", keywords: ["stray"], modelAnswers: ["a", "b"] },
      spec,
    );
    expect(out.keywords).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedContextualParaphraseDraft
// ---------------------------------------------------------------------------

describe("parseGeneratedContextualParaphraseDraft", () => {
  const spec = { exerciseType: ExerciseType.CONTEXTUAL_PARAPHRASE } as never;

  it("parses an avoid-constraint draft", () => {
    const out = parseGeneratedContextualParaphraseDraft(
      {
        instructions: "Rewrite the sentence.",
        sourceText: "Me gusta mucho el café por la mañana.",
        constraintKind: "avoid",
        bannedTerms: ["gustar"],
        constraintLabel: "Say this without using «gustar».",
        referenceParaphrases: [
          "Disfruto mucho del café por la mañana.",
          "Adoro tomar café por la mañana.",
        ],
      },
      spec,
    );
    expect(out.type).toBe(ExerciseType.CONTEXTUAL_PARAPHRASE);
    expect(out.constraintKind).toBe("avoid");
    expect(out.bannedTerms).toEqual(["gustar"]);
    expect(out.referenceParaphrases).toHaveLength(2);
  });

  it("rejects an avoid draft with no bannedTerms", () => {
    expect(() =>
      parseGeneratedContextualParaphraseDraft(
        {
          instructions: "Rewrite.",
          sourceText: "X.",
          constraintKind: "avoid",
          constraintLabel: "Avoid.",
          referenceParaphrases: ["a", "b"],
        },
        spec,
      ),
    ).toThrow(/bannedTerms/);
  });

  it("rejects a register draft with no targetRegister", () => {
    expect(() =>
      parseGeneratedContextualParaphraseDraft(
        {
          instructions: "Rewrite.",
          sourceText: "X.",
          constraintKind: "register",
          constraintLabel: "Formal.",
          referenceParaphrases: ["a", "b"],
        },
        spec,
      ),
    ).toThrow(/targetRegister/);
  });
});

// ---------------------------------------------------------------------------
// generateOneDraft — dictation branch
// ---------------------------------------------------------------------------

function mockDictationClient() {
  return {
    messages: {
      create: async () => ({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            name: "submit_dictation_exercise",
            input: {
              title: "El tiempo",
              referenceText: "No te preocupes, el tiempo lo cura todo.",
              sentences: ["No te preocupes, el tiempo lo cura todo."],
              tested: ["sinalefa"],
              durationSec: 7,
              domain: "daily routine",
              register: "informal",
            },
          },
        ],
        usage: { input_tokens: 10, output_tokens: 20 },
      }),
    },
  } as never;
}

describe("generateOneDraft — dictation branch", () => {
  it("produces a dictation draft (no veto)", async () => {
    const res = await generateOneDraft(mockDictationClient(), dictSpec as never, 0);
    expect(res.kind).toBe("draft");
    if (res.kind !== "draft") return;
    expect(res.draft.contentJson.type).toBe(ExerciseType.DICTATION);
    // The specific voice is a (batchSeed, ordinal) hash detail; what the draft
    // must carry is a voice from this cell's pool, with its own locale.
    const content = res.draft.contentJson as { voiceId: string; languageCode?: string };
    const voice = dictationVoicePoolFor(Language.ES, "B1").find(
      (v) => v.voiceId === content.voiceId,
    );
    expect(voice).toBeDefined();
    expect(content.languageCode).toBe(voice!.languageCode);
  });
});

function mockFreeWritingClient() {
  return {
    messages: {
      create: async () => ({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            name: "submit_free_writing_exercise",
            input: {
              instructions: "Escribe un párrafo.",
              title: "El teletrabajo",
              task: "Da tu opinión y justifícala.",
              domain: "opinión · argumentación",
              requiredElements: [
                { id: "thesis", label: "Expón tu opinión en la primera frase." },
                { id: "reasons", label: "Da dos razones." },
              ],
              topicHint: "trabajo",
            },
          },
        ],
        usage: { input_tokens: 10, output_tokens: 20 },
      }),
    },
  } as never;
}

const fwSpec = {
  language: Language.ES,
  cefrLevel: "B2",
  exerciseType: ExerciseType.FREE_WRITING,
  grammarPoint: {
    key: "es-b2-fw-remote-work",
    kind: "free-writing",
    name: "El teletrabajo",
    description: "Opinion essay on remote work.",
    cefrLevel: "B2",
    language: Language.ES,
    examplesPositive: ["a", "b"],
    examplesNegative: ["*c"],
    commonErrors: ["d"],
    freeWriting: { register: "formal" },
  },
  topicDomain: null,
  count: 1,
  batchSeed: "test",
};

describe("generateOneDraft — free-writing branch", () => {
  it("produces a free-writing draft with code-injected register + CEFR band", async () => {
    const res = await generateOneDraft(mockFreeWritingClient(), fwSpec as never, 0);
    expect(res.kind).toBe("draft");
    if (res.kind !== "draft") return;
    expect(res.draft.contentJson.type).toBe(ExerciseType.FREE_WRITING);
    expect(res.draft.contentJson).toMatchObject({
      register: "formal",
      minWords: 150,
      maxWords: 200,
      suggestedMinutes: 25,
    });
  });
});

describe("dictation generation tool + voice pool", () => {
  it("registers a dictation generation tool", () => {
    expect(TOOL_NAME_BY_TYPE[ExerciseType.DICTATION]).toBe("submit_dictation_exercise");
    expect(GENERATION_TOOL_BY_TYPE[ExerciseType.DICTATION]).toBe(DICTATION_GENERATION_TOOL);
    expect(DICTATION_GENERATION_TOOL.name).toBe("submit_dictation_exercise");
    expect(DICTATION_GENERATION_TOOL.input_schema.required).toEqual(
      expect.arrayContaining(["title", "referenceText", "sentences", "tested", "durationSec"]),
    );
  });

  it("has a non-empty ES dictation voice pool", () => {
    expect(DICTATION_VOICE_POOL_BY_LANGUAGE[Language.ES].length).toBeGreaterThan(0);
    expect(DICTATION_VOICE_POOL_BY_LANGUAGE[Language.ES][0]).toMatchObject({
      voiceId: expect.any(String),
      accent: expect.any(String),
    });
  });

  it("has a Turkish dictation voice pool (Burcu, the only neural tr-TR voice)", () => {
    const pool = DICTATION_VOICE_POOL_BY_LANGUAGE[Language.TR];
    expect(pool.length).toBeGreaterThan(0);
    expect(pool[0].voiceId).toBe("Burcu");
  });

  it("has a German dictation voice pool covering DE, AT and CH", () => {
    const pool = dictationVoicePoolFor(Language.DE, "A1");
    expect(pool.map((v) => v.voiceId)).toEqual([
      "Vicki",
      "Daniel",
      "Hannah",
      "Sabrina",
    ]);
    // German regional variation is available from A1: Austrian and Swiss
    // Standard German introduce no spelling ambiguity, and Goethe A1/A2
    // listening already includes both.
    expect(dictationVoicePoolFor(Language.DE, "B2")).toEqual(
      dictationVoicePoolFor(Language.DE, "A1"),
    );
  });

  it("holds Spanish to es-ES at A1/A2 and opens up at B1/B2", () => {
    // seseo: es-MX / es-US pronounce c/z before e/i as s, so "gracias" and
    // "*grasias" are the same audio. A1/A2 dictation is where the c/z/s
    // spelling rule is being established, so those levels stay peninsular;
    // B1/B2 want the accent breadth (the order DELE introduces it in).
    for (const level of ["A1", "A2"] as const) {
      expect(dictationVoicePoolFor(Language.ES, level).map((v) => v.voiceId)).toEqual([
        "Sergio",
        "Lucia",
      ]);
    }
    for (const level of ["B1", "B2"] as const) {
      expect(dictationVoicePoolFor(Language.ES, level).map((v) => v.voiceId)).toEqual([
        "Sergio",
        "Lucia",
        "Mia",
        "Andres",
        "Lupe",
        "Pedro",
      ]);
    }
  });

  it("gives Turkish its single neural voice at every level", () => {
    for (const level of ["A1", "A2", "B1", "B2"] as const) {
      expect(dictationVoicePoolFor(Language.TR, level).map((v) => v.voiceId)).toEqual([
        "Burcu",
      ]);
    }
  });

  // The synth Lambda sends VoiceId + LanguageCode together; Polly rejects the
  // pair when the locale is not one the voice speaks. Before 2026-09-04 the
  // locale was derived from the LANGUAGE (ES -> es-ES), which is why a
  // Mexican voice could not be added without this becoming per-voice.
  it("pins each voice to the locale it actually speaks", () => {
    const expected: Record<string, string> = {
      Lucia: "es-ES",
      Sergio: "es-ES",
      Mia: "es-MX",
      Andres: "es-MX",
      Lupe: "es-US",
      Pedro: "es-US",
      Vicki: "de-DE",
      Daniel: "de-DE",
      Hannah: "de-AT",
      Sabrina: "de-CH",
      Burcu: "tr-TR",
    };
    for (const language of [Language.ES, Language.DE, Language.TR]) {
      for (const voice of dictationVoicePoolFor(language, "B2")) {
        expect(voice.languageCode).toBe(expected[voice.voiceId]);
        expect(voice.accent.length).toBeGreaterThan(0);
      }
    }
  });

  // An empty pool throws inside parseGeneratedDictationDraft, so a language
  // whose dictation curriculum ships before its voices fails at generation
  // time rather than at build time. DE sat at `[]` from the pool's
  // introduction until German dictation umbrellas were authored (2026-09-04);
  // this table-driven check is what stops the next language repeating it.
  it("configures a non-empty voice pool for every non-EN language and level", () => {
    for (const language of [Language.ES, Language.DE, Language.TR]) {
      for (const level of ["A1", "A2", "B1", "B2"] as const) {
        const pool = dictationVoicePoolFor(language, level);
        expect(pool.length).toBeGreaterThan(0);
        for (const voice of pool) {
          expect(voice).toMatchObject({
            voiceId: expect.any(String),
            accent: expect.any(String),
            languageCode: expect.any(String),
          });
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedDictationDraft
// ---------------------------------------------------------------------------

const dictSpec = {
  language: Language.ES,
  cefrLevel: "B1",
  exerciseType: ExerciseType.DICTATION,
  grammarPoint: {
    key: "es-b1-dictation",
    kind: "dictation",
    name: "x",
    description: "x",
    cefrLevel: "B1",
    language: Language.ES,
    examplesPositive: ["a", "b"],
    examplesNegative: ["*c"],
    commonErrors: ["d"],
  },
  topicDomain: null,
  count: 1,
  batchSeed: "test",
} as const;

describe("parseGeneratedDictationDraft", () => {
  it("parses a dictation draft and assigns voice/accent/waveform by ordinal", () => {
    const content = parseGeneratedDictationDraft(
      {
        title: "El tiempo",
        referenceText: "No te preocupes, el tiempo lo cura todo.",
        sentences: ["No te preocupes, el tiempo lo cura todo."],
        tested: ["sinalefa"],
        durationSec: 7,
        domain: "daily routine",
        register: "informal",
      },
      dictSpec as never,
      0,
    );
    expect(content.type).toBe(ExerciseType.DICTATION);
    expect(content.referenceText).toContain("el tiempo");
    // Which voice a given (batchSeed, ordinal) lands on is a hash detail; what
    // must hold is that the voice comes from this cell's pool and that the
    // accent + locale stored on the row describe THAT voice.
    const pool = dictationVoicePoolFor(Language.ES, "B1");
    const chosen = pool.find((v) => v.voiceId === content.voiceId);
    expect(chosen).toBeDefined();
    expect(content.accent).toBe(chosen!.accent);
    expect(content.languageCode).toBe(chosen!.languageCode);
    expect(Array.isArray(content.waveform)).toBe(true);
    expect(content.waveform.length).toBeGreaterThan(0);
    expect(content.audioUrl).toBeUndefined(); // never set at generation time
  });

  it("assigns the Turkish voice for a TR spec", () => {
    const trSpec = {
      language: Language.TR,
      cefrLevel: "A1",
      exerciseType: ExerciseType.DICTATION,
      grammarPoint: {
        key: "tr-a1-dictation",
        kind: "dictation",
        name: "x",
        description: "x",
        cefrLevel: "A1",
        language: Language.TR,
        examplesPositive: ["a", "b"],
        examplesNegative: ["*c"],
        commonErrors: ["d"],
      },
      topicDomain: null,
      count: 1,
      batchSeed: "test",
    } as never;
    const content = parseGeneratedDictationDraft(
      {
        title: "Selam",
        referenceText: "Bugün hava güzel.",
        sentences: ["Bugün hava güzel."],
        tested: ["ünlü uyumu"],
        durationSec: 4,
      },
      trSpec,
      0,
    );
    expect(content.voiceId).toBe("Burcu");
  });

  const draftFor = (spec: unknown, ordinal: number) =>
    parseGeneratedDictationDraft(
      {
        title: "t",
        referenceText: "No te preocupes, el tiempo lo cura todo.",
        sentences: ["No te preocupes, el tiempo lo cura todo."],
        tested: ["x"],
        durationSec: 7,
      },
      spec as never,
      ordinal,
    );

  // `ordinal` is the index WITHIN one batch (generator-pool.ts), so a plain
  // `pool[ordinal % pool.length]` would hand every 3-draft top-up the same
  // first three voices and never reach the rest of a six-voice pool. The
  // rotation is offset by the batch seed so the pool is covered across jobs.
  it("reaches every voice in the pool across batches", () => {
    const seen = new Set<string>();
    for (let batch = 0; batch < 40; batch++) {
      for (let ordinal = 0; ordinal < 3; ordinal++) {
        seen.add(draftFor({ ...dictSpec, batchSeed: `seed-${batch}` }, ordinal).voiceId);
      }
    }
    expect([...seen].sort()).toEqual(
      dictationVoicePoolFor(Language.ES, "B1")
        .map((v) => v.voiceId)
        .sort(),
    );
  });

  it("is deterministic for a given batch seed and ordinal", () => {
    const a = draftFor({ ...dictSpec, batchSeed: "stable-seed" }, 2);
    const b = draftFor({ ...dictSpec, batchSeed: "stable-seed" }, 2);
    expect(a.voiceId).toBe(b.voiceId);
    expect(a.languageCode).toBe(b.languageCode);
  });

  it("varies the voice within one batch", () => {
    const spec = { ...dictSpec, batchSeed: "within-batch" };
    const voices = [0, 1, 2].map((ordinal) => draftFor(spec, ordinal).voiceId);
    expect(new Set(voices).size).toBe(3);
  });

  it("never reaches a seseo voice at A1/A2, whatever the seed", () => {
    for (const cefrLevel of ["A1", "A2"] as const) {
      for (let batch = 0; batch < 40; batch++) {
        const content = draftFor(
          { ...dictSpec, cefrLevel, batchSeed: `seed-${batch}` },
          batch % 3,
        );
        expect(content.languageCode).toBe("es-ES");
      }
    }
  });

  it("rejects a dictation draft whose sentences do not join to referenceText", () => {
    expect(() =>
      parseGeneratedDictationDraft(
        { title: "t", referenceText: "A B C.", sentences: ["A B."], tested: ["x"], durationSec: 5 },
        dictSpec as never,
        0,
      ),
    ).toThrow(/sentences/);
  });

  it("accepts NFC-equivalent referenceText and sentences (precomposed vs decomposed accents)", () => {
    // Same visible text, different Unicode normalization forms:
    // referenceText uses precomposed é (U+00E9); sentences use decomposed
    // e + combining acute (U+0301). The integrity check must NFC-normalize so
    // these compare equal rather than spuriously rejecting the draft.
    const precomposed = "El café está aquí."; // U+00E9 in "café"
    const decomposed = "El café está aquí.".normalize("NFD"); // e + combining marks
    expect(precomposed).not.toBe(decomposed); // byte-different
    expect(precomposed.normalize("NFC")).toBe(decomposed.normalize("NFC")); // canonically equal

    const content = parseGeneratedDictationDraft(
      {
        title: "El café",
        referenceText: precomposed,
        sentences: [decomposed],
        tested: ["acentos"],
        durationSec: 5,
      },
      dictSpec as never,
      0,
    );
    expect(content.type).toBe(ExerciseType.DICTATION);
    expect(content.referenceText).toBe(precomposed);
  });
});

describe("parseGeneratedFreeWritingDraft", () => {
  const TOPIC = {
    key: "es-b2-fw-remote-work",
    kind: "free-writing" as const,
    name: "El teletrabajo",
    description: "Opinion essay on remote work.",
    cefrLevel: CefrLevel.B2,
    language: Language.ES,
    examplesPositive: ["a", "b"],
    examplesNegative: ["*c"],
    commonErrors: ["d"],
    freeWriting: { register: "formal" as const },
  };
  const spec: GenerationSpec = {
    language: Language.ES,
    cefrLevel: CefrLevel.B2,
    exerciseType: ExerciseType.FREE_WRITING,
    grammarPoint: TOPIC,
    topicDomain: null,
    count: 1,
    batchSeed: "test",
  };
  const validInput = {
    instructions: "Escribe un párrafo.",
    title: "El teletrabajo: ¿avance o aislamiento?",
    task: "Da tu opinión sobre el teletrabajo y justifícala con dos razones.",
    domain: "opinión · argumentación",
    requiredElements: [
      { id: "thesis", label: "Expón tu opinión en la primera frase." },
      { id: "reasons", label: "Da dos razones.", detail: "una a favor, una en contra" },
    ],
    topicHint: "trabajo",
  };

  it("injects register + CEFR band and keeps model-authored fields", () => {
    const content = parseGeneratedFreeWritingDraft(validInput, spec);
    expect(content.type).toBe(ExerciseType.FREE_WRITING);
    expect(content.register).toBe("formal");
    expect(content.minWords).toBe(150);
    expect(content.maxWords).toBe(200);
    expect(content.suggestedMinutes).toBe(25);
    expect(content.title).toBe(validInput.title);
    expect(content.requiredElements).toHaveLength(2);
    expect(content.requiredElements[1].detail).toBe("una a favor, una en contra");
    expect(content.topicHint).toBe("trabajo");
  });

  // The parser rejecting `[]` is the SYMPTOM side. Until 2026-09-06 the tool
  // schema left `requiredElements` unbounded, so an empty array was
  // schema-valid, the API accepted it, and the draft was thrown away as
  // malformed after it had been paid for — ~44% of all free-writing drafts
  // (46 of them in the 2026-09-05 nightly alone, which was that run's entire
  // free-writing shortfall). Bounding the array puts the constraint at the API
  // boundary where it can shape the response instead of failing it.
  it("bounds requiredElements in the tool schema so an empty array is not valid input", () => {
    const props = FREE_WRITING_GENERATION_TOOL.input_schema.properties as Record<
      string,
      { minItems?: number; maxItems?: number }
    >;
    expect(props.requiredElements.minItems).toBe(2);
    expect(props.requiredElements.maxItems).toBe(4);
  });

  // The API does not enforce minItems/maxItems on a non-strict tool, and
  // strictToolSchema strips them for the 5.5 families, so the parser is the
  // real gate for the whole 2–4 range.
  it("parser still rejects an empty requiredElements (stripped minItems)", () => {
    expect(() => parseGeneratedFreeWritingDraft({ ...validInput, requiredElements: [] }, spec)).toThrow(
      /requiredElements/,
    );
  });

  it("parser enforces the 2–4 range: rejects 1 and 5, accepts 2 and 4", () => {
    const el = (n: number) => ({ id: `e${n}`, label: `Element ${n}` });
    const withN = (n: number) => ({ ...validInput, requiredElements: Array.from({ length: n }, (_, i) => el(i)) });
    expect(() => parseGeneratedFreeWritingDraft(withN(1), spec)).toThrow(/must have 2\u20134 entries \(got 1\)/);
    expect(() => parseGeneratedFreeWritingDraft(withN(5), spec)).toThrow(/must have 2\u20134 entries \(got 5\)/);
    expect(parseGeneratedFreeWritingDraft(withN(2), spec).requiredElements).toHaveLength(2);
    expect(parseGeneratedFreeWritingDraft(withN(4), spec).requiredElements).toHaveLength(4);
  });

  // The prompt states the same range in prose. If the two drift, the model is
  // told one thing and validated against another.
  it("states the same range in the free-writing system prompt", () => {
    const props = FREE_WRITING_GENERATION_TOOL.input_schema.properties as Record<
      string,
      { minItems?: number; maxItems?: number }
    >;
    const { minItems, maxItems } = props.requiredElements;
    expect(FREE_WRITING_GENERATION_SYSTEM_PROMPT).toContain(
      `Required elements (${minItems}\u2013${maxItems})`,
    );
  });

  // Verbatim shape from the Langfuse `generate` trace for
  // de:a1:free_writing:de-a1-fw-my-family (2026-09-06, claude-sonnet-4-6): the
  // model returned the array as a JSON-ENCODED STRING rather than an array.
  // Every draft shaped like this was discarded after being paid for - ~44% of
  // all free-writing drafts. The German typographic quotes in `detail` are
  // kept because they are the suspected trigger: the model appears to dodge
  // nested-quote escaping by stringifying the whole value.
  const STRINGIFIED_REQUIRED_ELEMENTS = JSON.stringify([
    {
      id: "two_members",
      label: "Nenn zwei Familienmitglieder beim Namen.",
      detail: 'z. B. „Meine Schwester Lisa …" oder „Mein Vater …"',
    },
    {
      id: "one_detail_each",
      label: "Sag eine einfache Sache über jede Person.",
      detail: "z. B. was sie gern isst, wie sie ist, oder was sie macht.",
    },
  ]);

  it("accepts requiredElements delivered as a JSON-encoded string", () => {
    const content = parseGeneratedFreeWritingDraft(
      { ...validInput, requiredElements: STRINGIFIED_REQUIRED_ELEMENTS },
      spec,
    );
    expect(content.requiredElements).toHaveLength(2);
    expect(content.requiredElements[0].id).toBe("two_members");
    expect(content.requiredElements[1].label).toBe("Sag eine einfache Sache über jede Person.");
    expect(content.requiredElements[0].detail).toContain("Meine Schwester Lisa");
  });

  it("still rejects a string that does not parse as JSON", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft(
        { ...validInput, requiredElements: "two members, one detail each" },
        spec,
      ),
    ).toThrow(/requiredElements/);
  });

  it("still rejects a JSON string that is not an array", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft(
        { ...validInput, requiredElements: JSON.stringify({ id: "x", label: "y" }) },
        spec,
      ),
    ).toThrow(/requiredElements/);
  });

  it("still rejects a JSON string holding an empty array", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft({ ...validInput, requiredElements: "[]" }, spec),
    ).toThrow(/requiredElements/);
  });

  it("still applies per-element validation to a parsed string", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft(
        { ...validInput, requiredElements: JSON.stringify([{ id: "a", label: "A" }, { id: "x" }]) },
        spec,
      ),
    ).toThrow(/label/);
  });

  it("rejects an empty requiredElements list", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft({ ...validInput, requiredElements: [] }, spec),
    ).toThrow(/requiredElements/);
  });

  it("rejects a required element missing its label", () => {
    expect(() =>
      parseGeneratedFreeWritingDraft(
        { ...validInput, requiredElements: [{ id: "a", label: "A" }, { id: "x" }] },
        spec,
      ),
    ).toThrow(/label/);
  });

  it("throws when the topic entry has no register", () => {
    const noReg = { ...spec, grammarPoint: { ...TOPIC, freeWriting: undefined } };
    expect(() => parseGeneratedFreeWritingDraft(validInput, noReg)).toThrow(/register/);
  });
});

// ---------------------------------------------------------------------------
// parseGeneratedConjugationDraft
// ---------------------------------------------------------------------------

describe("parseGeneratedConjugationDraft", () => {
  const VALID = {
    instructions: "Write the correct form.",
    lemma: "ir",
    lemmaGloss: "to go",
    featureBundle: "condicional · 1ª pers. plural",
    features: [{ term: "condicional", gloss: "conditional" }],
    subject: { pronoun: "nosotros", gloss: "we" },
    targetForm: "iríamos",
    breakdown: "ir- + -íamos",
    exampleSentences: ["Iríamos al cine."],
  };

  it("parses a conjugation draft (trims targetForm)", () => {
    const out = parseGeneratedConjugationDraft(
      { ...VALID, targetForm: " iríamos ", acceptableForms: ["nos iríamos"] },
      {} as never,
    );
    expect(out.type).toBe(ExerciseType.CONJUGATION);
    expect(out.targetForm).toBe("iríamos");
    expect(out.lemma).toBe("ir");
    expect(out.acceptableForms).toEqual(["nos iríamos"]);
  });

  it("parses features and subject", () => {
    const out = parseGeneratedConjugationDraft(
      {
        ...VALID,
        features: [
          { term: "geçmiş zaman", gloss: "past" },
          { term: "olumlu", gloss: "affirmative" },
        ],
        subject: { pronoun: "o", gloss: "he / she / it" },
      },
      {} as never,
    );
    expect(out.features).toEqual([
      { term: "geçmiş zaman", gloss: "past" },
      { term: "olumlu", gloss: "affirmative" },
    ]);
    expect(out.subject).toEqual({ pronoun: "o", gloss: "he / she / it" });
  });

  it("rejects an empty target form", () => {
    expect(() =>
      parseGeneratedConjugationDraft({ ...VALID, targetForm: "  " }, {} as never),
    ).toThrow(/targetForm/);
  });

  it("rejects a whitespace-only lemma", () => {
    expect(() =>
      parseGeneratedConjugationDraft({ ...VALID, lemma: "   " }, {} as never),
    ).toThrow(/lemma/);
  });

  it("rejects empty exampleSentences", () => {
    expect(() =>
      parseGeneratedConjugationDraft({ ...VALID, exampleSentences: [] }, {} as never),
    ).toThrow(/exampleSentences/);
  });

  it("rejects an empty features array", () => {
    expect(() =>
      parseGeneratedConjugationDraft({ ...VALID, features: [] }, {} as never),
    ).toThrow(/features/);
  });

  it("rejects a feature missing its gloss", () => {
    expect(() =>
      parseGeneratedConjugationDraft(
        { ...VALID, features: [{ term: "condicional" }] },
        {} as never,
      ),
    ).toThrow(/features/);
  });

  it("rejects a subject missing its pronoun", () => {
    expect(() =>
      parseGeneratedConjugationDraft(
        { ...VALID, subject: { gloss: "we" } },
        {} as never,
      ),
    ).toThrow(/subject/);
  });

  it("registers conjugation in the tool maps", () => {
    expect(TOOL_NAME_BY_TYPE[ExerciseType.CONJUGATION]).toBe("submit_conjugation_exercise");
    expect(GENERATION_TOOL_BY_TYPE[ExerciseType.CONJUGATION].name).toBe("submit_conjugation_exercise");
  });

  it("accepts a subjectless nominal draft (case form, no person)", () => {
    const { subject: _omit, ...noSubject } = VALID;
    const out = parseGeneratedConjugationDraft(
      {
        ...noSubject,
        lemma: "ev",
        lemmaGloss: "house",
        featureBundle: "bulunma · tekil",
        features: [
          { term: "bulunma", gloss: "locative" },
          { term: "tekil", gloss: "singular" },
        ],
        targetForm: "evde",
        breakdown: "ev + -de (locative)",
        exampleSentences: ["Ali evde."],
      },
      {} as never,
    );
    expect(out.subject).toBeUndefined();
    expect(out.features).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// resolveTopicDomain (Task 5 / Components A3, A4)
// ---------------------------------------------------------------------------

describe("resolveTopicDomain", () => {
  it("uses the per-draft topicTargets value when present", () => {
    const spec = { topicDomain: null, topicTargets: ["travel", "food"] } as never;
    expect(resolveTopicDomain(spec, 1)).toBe("food");
  });

  it("falls back to the cell-wide topicDomain when no target for the ordinal", () => {
    const spec = { topicDomain: "mixed", topicTargets: ["travel"] } as never;
    expect(resolveTopicDomain(spec, 5)).toBe("mixed");
  });

  it("returns null when neither is set", () => {
    const spec = { topicDomain: null } as never;
    expect(resolveTopicDomain(spec, 0)).toBeNull();
  });
});

describe("topicHint schema constraint", () => {
  it("constrains the SC tool's topicHint to the vocabulary", () => {
    const prop = (
      SENTENCE_CONSTRUCTION_GENERATION_TOOL as never as {
        input_schema: { properties: { topicHint: { enum?: string[] } } };
      }
    ).input_schema.properties.topicHint;
    expect(prop.enum).toEqual([...TOPIC_HINT_VALUES]);
  });
});

describe("generationModelFor (partial Haiku 5.5 switch)", () => {
  it.each([
    [Language.ES, "A1", ExerciseType.TRANSLATION],
    [Language.DE, "A2", ExerciseType.TRANSLATION],
    [Language.ES, "B1", ExerciseType.FREE_WRITING],
    [Language.DE, "A1", ExerciseType.FREE_WRITING],
  ])("%s %s %s → Haiku 5.5", (language, cefrLevel, exerciseType) => {
    expect(generationModelFor({ language, cefrLevel, exerciseType })).toBe(FAST_GENERATION_MODEL);
  });

  it.each([
    [Language.TR, "A1", ExerciseType.CLOZE, "Turkish stays on Sonnet"],
    [Language.ES, "A1", ExerciseType.CLOZE, "cloze regressed on Haiku in production (2026-10-11)"],
    [Language.DE, "B1", ExerciseType.VOCAB_RECALL, "vocab recall regressed on Haiku in production"],
    [Language.ES, "B1", ExerciseType.SENTENCE_CONSTRUCTION, "sentence construction weaker in the A/B"],
    [Language.ES, "B2", ExerciseType.CLOZE, "B2+ stays on Sonnet"],
    [Language.DE, "C1", ExerciseType.TRANSLATION, "B2+ stays on Sonnet"],
    [Language.ES, "A2", ExerciseType.DICTATION, "untested type stays on Sonnet"],
    [Language.DE, "A1", ExerciseType.CONJUGATION, "untested type stays on Sonnet"],
  ])("%s %s %s → Sonnet 4.6 (%s)", (language, cefrLevel, exerciseType) => {
    expect(generationModelFor({ language, cefrLevel, exerciseType })).toBe(GENERATION_MODEL);
  });

  it("FAST_GENERATION_MODEL is Haiku 5.5 and keeps a forced tool choice", () => {
    expect(FAST_GENERATION_MODEL).toBe("claude-haiku-5-5");
  });
});


// ---------------------------------------------------------------------------
// Phrase-mode translation (phrases feature, 2026-12-11)
// ---------------------------------------------------------------------------

describe("phrase-mode translation generation", () => {
  const phrasesPoint = getGrammarPoint("es-b1-phrases-restaurant-cafe");
  if (!phrasesPoint) throw new Error("test fixture missing: es-b1-phrases-restaurant-cafe");

  const seedA: PhraseTargetSeed = {
    targetId: "aaaaaaaa-0000-0000-0000-000000000001",
    phrase: "reservar una mesa a nombre de",
    displayForm: "reservar una mesa a nombre de (alguien)",
    gloss: "to book a table under the name of",
    variants: ["hacer una reserva a nombre de"],
    avoid: ["reservar una mesa en el nombre de"],
  };
  const seedB: PhraseTargetSeed = {
    targetId: "bbbbbbbb-0000-0000-0000-000000000002",
    phrase: "ir a pachas",
    displayForm: "ir a pachas",
    gloss: "to split the bill equally",
    variants: [],
    avoid: [],
  };

  const phraseSpec: GenerationSpec = {
    language: Language.ES,
    cefrLevel: CefrLevel.B1,
    exerciseType: ExerciseType.TRANSLATION,
    grammarPoint: phrasesPoint,
    topicDomain: null,
    count: 2,
    batchSeed: "phrase-seed",
    seedWords: [seedA.targetId, seedB.targetId],
    phraseTargets: [seedA, seedB],
  };

  const phraseInputA = {
    instructions: "Translate into Spanish.",
    sourceText: "I booked a table under the name of García for eight o'clock.",
    sourceLanguage: "EN",
    targetLanguage: "ES",
    referenceTranslation: "Reservé una mesa a nombre de García para las ocho.",
    acceptableAnswers: ["Hice una reserva a nombre de García para las ocho."],
    targetPhraseSpan: "booked a table under the name of",
  };
  const phraseInputB = {
    instructions: "Translate into Spanish.",
    sourceText: "Shall we split the bill?",
    sourceLanguage: "EN",
    targetLanguage: "ES",
    referenceTranslation: "¿Vamos a pachas?",
    targetPhraseSpan: "split the bill",
  };

  const mockCreate = vi.fn();
  const mockClient = { messages: { create: mockCreate } } as unknown as ReturnType<typeof createClaudeClient>;
  const reply = (input: unknown) => ({
    content: [{ type: "tool_use", id: "toolu_1", name: TOOL_NAME_BY_TYPE.translation, input }],
    stop_reason: "tool_use",
    usage: baseUsage,
  });

  beforeEach(() => {
    mockCreate.mockReset();
  });

  it("the phrase tool is the translation tool plus a required targetPhraseSpan, same name", () => {
    expect(TRANSLATION_PHRASE_GENERATION_TOOL.name).toBe(TRANSLATION_GENERATION_TOOL.name);
    const props = TRANSLATION_PHRASE_GENERATION_TOOL.input_schema.properties as Record<string, unknown>;
    const baseProps = TRANSLATION_GENERATION_TOOL.input_schema.properties as Record<string, unknown>;
    expect(Object.keys(props).sort()).toEqual([...Object.keys(baseProps), "targetPhraseSpan"].sort());
    expect(props.targetPhraseSpan).toMatchObject({ type: "string" });
    expect(TRANSLATION_PHRASE_GENERATION_TOOL.input_schema.required).toEqual([
      ...(TRANSLATION_GENERATION_TOOL.input_schema.required as string[]),
      "targetPhraseSpan",
    ]);
    // The grammar translation tool is untouched.
    expect(baseProps.targetPhraseSpan).toBeUndefined();
    expect(GENERATION_TOOL_BY_TYPE.translation).toBe(TRANSLATION_GENERATION_TOOL);
  });

  it("both translation tools shape as strict tools for the auto-mode families", () => {
    for (const tool of [TRANSLATION_GENERATION_TOOL, TRANSLATION_PHRASE_GENERATION_TOOL]) {
      const shaped = shapeToolRequest("claude-sonnet-5-5", { tool, thinking: "off", temperature: 0 });
      expect(shaped.tools[0]).toMatchObject({ strict: true });
    }
  });

  it("generationToolFor picks the phrase tool only for a phrases translation cell", () => {
    expect(generationToolFor(phraseSpec)).toBe(TRANSLATION_PHRASE_GENERATION_TOOL);
    expect(generationToolFor({ ...baseSpec, exerciseType: ExerciseType.TRANSLATION })).toBe(
      TRANSLATION_GENERATION_TOOL,
    );
    expect(generationToolFor(baseSpec)).toBe(CLOZE_GENERATION_TOOL);
  });

  it("sends the phrase tool and the ordinal's phrase in the user prompt", async () => {
    mockCreate.mockResolvedValue(reply(phraseInputB));
    await generateOneDraft(mockClient, phraseSpec, 1);
    const req = mockCreate.mock.calls[0][0];
    const schema = req.tools[0].input_schema as { properties: Record<string, unknown> };
    expect(schema.properties.targetPhraseSpan).toBeDefined();
    const userText = req.messages[0].content as string;
    expect(userText).toContain('"ir a pachas"');
    expect(userText).not.toContain(seedA.phrase);
  });

  it("fills targetPhrase from the seed and englishSpan from the model's span", async () => {
    mockCreate.mockResolvedValue(
      reply({
        ...phraseInputA,
        // A model that echoes phrase fields must not be trusted.
        targetPhrase: { targetId: "evil", phrase: "x", variants: [], avoid: [], englishSpan: "x" },
      }),
    );
    const r = await generateOneDraft(mockClient, phraseSpec, 0);
    expect(r.kind).toBe("draft");
    if (r.kind !== "draft") return;
    const content = r.draft.contentJson;
    expect(isTranslationContent(content)).toBe(true);
    if (!isTranslationContent(content)) return;
    expect(content.targetPhrase).toEqual({
      targetId: seedA.targetId,
      phrase: seedA.phrase,
      variants: seedA.variants,
      avoid: seedA.avoid,
      englishSpan: "booked a table under the name of",
    });
    expect(content.referenceTranslation).toBe(phraseInputA.referenceTranslation);
    expect(content.acceptableAnswers).toEqual(phraseInputA.acceptableAnswers);
    expect(content).not.toHaveProperty("targetPhraseSpan");
  });

  it("copies the seed's arrays rather than aliasing them", () => {
    const content = parseGeneratedTranslationDraft(phraseInputA, phraseSpec, 0);
    expect(content.targetPhrase?.variants).toEqual(seedA.variants);
    expect(content.targetPhrase?.variants).not.toBe(seedA.variants);
  });

  it.each([
    ["missing", { ...phraseInputA, targetPhraseSpan: undefined }],
    ["empty", { ...phraseInputA, targetPhraseSpan: "" }],
    ["not a substring", { ...phraseInputA, targetPhraseSpan: "reserved a table" }],
    ["case differs", { ...phraseInputA, targetPhraseSpan: "Booked a table under the name of" }],
  ])("rejects a phrase draft whose span is %s as malformed", async (_label, input) => {
    mockCreate.mockResolvedValue(reply(input));
    const r = await generateOneDraft(mockClient, phraseSpec, 0);
    expect(r.kind).toBe("malformed");
    if (r.kind === "malformed") {
      expect(r.malformed.errorMessage).toMatch(/Draft ordinal=0 malformed: .*targetPhraseSpan/);
      expect(r.malformed.errorKind).toBe("other");
    }
  });

  it("a bad span is counted and the batch continues", async () => {
    mockCreate
      .mockResolvedValueOnce(reply({ ...phraseInputA, targetPhraseSpan: "nope" }))
      .mockResolvedValueOnce(reply(phraseInputB));
    const result = await generateBatch(mockClient, phraseSpec);
    expect(result.drafts).toHaveLength(1);
    expect(result.malformedDrafts.map((m) => m.ordinal)).toEqual([0]);
    const content = result.drafts[0].contentJson;
    expect(isTranslationContent(content) && content.targetPhrase?.targetId).toBe(seedB.targetId);
  });

  it("an ordinal with no phrase seed is malformed without calling Claude", async () => {
    const spec: GenerationSpec = { ...phraseSpec, phraseTargets: [null, seedB] };
    const r = await generateOneDraft(mockClient, spec, 0);
    expect(r.kind).toBe("malformed");
    if (r.kind === "malformed") expect(r.malformed.errorMessage).toMatch(/phrase/i);
    expect(mockCreate).not.toHaveBeenCalled();

    const noTargets = await generateOneDraft(mockClient, { ...phraseSpec, phraseTargets: undefined }, 1);
    expect(noTargets.kind).toBe("malformed");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("the parser refuses a phrase cell draft without a seed for the ordinal", () => {
    expect(() => parseGeneratedTranslationDraft(phraseInputA, { ...phraseSpec, phraseTargets: [] }, 0)).toThrow(
      /phrase/i,
    );
  });

  it("a grammar translation draft ignores a stray targetPhraseSpan and gets no targetPhrase", () => {
    const content = parseGeneratedTranslationDraft(
      { ...validTranslationInput, targetPhraseSpan: "hope" },
      { ...baseSpec, exerciseType: ExerciseType.TRANSLATION },
    );
    expect(content.targetPhrase).toBeUndefined();
    expect(content).not.toHaveProperty("targetPhraseSpan");
  });

  it("generationModelFor routes a phrases cell to GENERATION_MODEL even for ES/DE A1–B1 translation", () => {
    for (const language of [Language.ES, Language.DE]) {
      for (const cefrLevel of ["A1", "A2", "B1"]) {
        expect(
          generationModelFor({ language, cefrLevel, exerciseType: ExerciseType.TRANSLATION, kind: "phrases" }),
        ).toBe(GENERATION_MODEL);
      }
    }
    expect(
      generationModelFor({ language: Language.ES, cefrLevel: "B1", exerciseType: ExerciseType.TRANSLATION, kind: "grammar" }),
    ).toBe(FAST_GENERATION_MODEL);
  });
});
