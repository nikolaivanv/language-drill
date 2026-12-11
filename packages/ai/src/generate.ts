/**
 * packages/ai — Exercise generator core.
 *
 * The static surface of the generator: model constants, per-type tool schemas,
 * and the public types `GenerationSpec`, `ExerciseDraft`, `GenerateBatchResult`.
 * Parsers (Task 7), the deterministic ID derivation + guards + `generateBatch`
 * skeleton (Task 8), and the per-iter Claude/parse/dedup loop (Task 9) ship
 * separately.
 *
 * Calls Claude with `tool_choice: { type: 'tool', name: <type-specific> }` and
 * a single cached system block, the same pattern as `evaluate.ts`. Generation
 * uses temperature 0.7 (vs. evaluation's 0) — drafts need surface diversity.
 */

import type Anthropic from "@anthropic-ai/sdk";
import {
  type CefrLevel,
  type ClozeContent,
  type ConjugationContent,
  type ContextualParaphraseContent,
  type CoverageTarget,
  type DictationContent,
  type ExerciseContent,
  ExerciseType,
  type FreeWritingContent,
  type FreeWritingRequiredElement,
  Language,
  deterministicUuid,
  type GrammarPoint,
  type PhraseTargetSeed,
  type SentenceConstructionContent,
  TOPIC_HINT_VALUES,
  type TranslationContent,
  type VocabRecallContent,
} from "@language-drill/shared";

import { applyShaped, extractToolUse, modelErrorKind, shapeToolRequest, type Effort } from "./model-request.js";
import { ZERO_USAGE, addUsage, type ClaudeUsageBreakdown } from "./cost-model.js";
import {
  buildGenerationSystemPrompt,
  buildGenerationUserPrompt,
  canonicalSurface,
  isPhraseTranslationCell,
  type GenerationPromptInputs,
} from "./generation-prompts.js";
import {
  buildDictationGenerationSystemPrompt,
  buildDictationGenerationUserPrompt,
} from "./dictation-generation-prompts.js";
import {
  buildFreeWritingGenerationSystemPrompt,
  buildFreeWritingGenerationUserPrompt,
  freeWritingLengthFor,
} from "./free-writing-generation-prompts.js";

// ---------------------------------------------------------------------------
// Model + sampling constants
// ---------------------------------------------------------------------------

/**
 * Authoritative model id for the generator. Test-pinned equal to evaluate.ts's
 * MODEL constant via cross-file assertions in generate.test.ts (Task 10) and
 * evaluate.test.ts:320 — bumping the generator without bumping the evaluator
 * (or vice versa) fails CI.
 */
export const GENERATION_MODEL = "claude-sonnet-4-6" as const;

/**
 * The cheaper generator for the cells where it measured as good as
 * GENERATION_MODEL. 2026-10-10 A/B (19 cells, 5 drafts/arm, Sonnet 5.5
 * validator): approval 74/95 vs 74/95 at roughly a third of the arm cost; a
 * read of 57 drafts per model found ES/DE A1–B1 and free writing as natural
 * as Sonnet 4.6, but Turkish B2 drafts awkward and multi-field consistency
 * weaker (keyword lists contradicting the task, a register clash in
 * acceptableAnswers). See `generationModelFor`.
 */
export const FAST_GENERATION_MODEL = "claude-haiku-5-5" as const;

/** Languages, levels and exercise types `generationModelFor` routes to FAST_GENERATION_MODEL. */
const FAST_GENERATION_LANGUAGES: ReadonlySet<string> = new Set([Language.ES, Language.DE]);
const FAST_GENERATION_LEVELS: ReadonlySet<string> = new Set(["A1", "A2", "B1"]);
// Narrowed 2026-10-11 after the first production night (#780): Haiku-generated
// cloze passed the validator on 10/36 calls and vocab_recall on 20/54, with
// real defects — wrong answer keys, off-umbrella headwords, its own topic
// scaffolding leaked into learner-visible definitions — and some got past the
// validator. Translation (23/36) and free writing held up. Sentence
// construction was already weaker in the A/B, so it goes back too.
const FAST_GENERATION_TYPES: ReadonlySet<string> = new Set([
  ExerciseType.TRANSLATION,
  ExerciseType.FREE_WRITING,
]);

/**
 * The generator model for one production cell: FAST_GENERATION_MODEL for
 * Spanish and German translation and free writing at A1–B1, and
 * GENERATION_MODEL everywhere else (Turkish, B2+, cloze, vocab recall, sentence
 * construction, and untested types such as dictation, conjugation and
 * contextual paraphrase). A partial switch, so each
 * night's per-model costs and approval can confirm it before it widens.
 *
 * A `kind: 'phrases'` cell always gets GENERATION_MODEL: phrase-mode
 * translation (natural English around a curated collocation, plus a verbatim
 * span) was never part of the Haiku A/B.
 */
export function generationModelFor(cell: {
  language: string;
  cefrLevel: string;
  exerciseType: string;
  /** The grammar point's curriculum kind; `'phrases'` pins GENERATION_MODEL. */
  kind?: string;
}): string {
  if (cell.kind === "phrases") return GENERATION_MODEL;
  return FAST_GENERATION_LANGUAGES.has(cell.language) &&
    FAST_GENERATION_LEVELS.has(cell.cefrLevel) &&
    FAST_GENERATION_TYPES.has(cell.exerciseType)
    ? FAST_GENERATION_MODEL
    : GENERATION_MODEL;
}

export const GENERATION_MAX_TOKENS = 1024;

export const GENERATION_TEMPERATURE = 0.7;

/** One synthesizable dictation voice: who speaks, how we label it, and the
 *  Polly locale that voice actually speaks. */
export type DictationVoice = {
  voiceId: string;
  /** Learner-visible accent label. Must describe the voice truthfully. */
  accent: string;
  /** Polly BCP-47 locale, e.g. "es-MX". Stored on the row and sent to Polly. */
  languageCode: string;
};

/**
 * Every neural Polly voice we synthesize dictation with, keyed by language.
 * `voiceId`/`accent` are assigned by code (rotated per draft) — never by the
 * model — so a batch varies voice/accent deterministically. The audio-synth
 * Lambda reads `voiceId` + `languageCode` from the stored content to call Polly.
 *
 * Neural-engine voices only. Polly also offers standard-engine voices
 * (Conchita, Enrique, Miguel, Penelope, Hans, Marlene) and one generative-only
 * German voice (Lennart); `synthesizeToS3` sends `Engine: 'neural'`, and a
 * dictation drill is the last place to want the standard engine's articulation.
 *
 * Use `dictationVoicePoolFor` rather than reading this directly — Spanish is
 * scoped by level.
 */
export const DICTATION_VOICE_POOL_BY_LANGUAGE: Readonly<
  Record<Exclude<Language, Language.EN>, ReadonlyArray<DictationVoice>>
> = Object.freeze({
  [Language.ES]: [
    { voiceId: "Sergio", accent: "español peninsular · centro", languageCode: "es-ES" },
    { voiceId: "Lucia", accent: "español peninsular · centro", languageCode: "es-ES" },
    { voiceId: "Mia", accent: "español mexicano", languageCode: "es-MX" },
    { voiceId: "Andres", accent: "español mexicano", languageCode: "es-MX" },
    { voiceId: "Lupe", accent: "español estadounidense", languageCode: "es-US" },
    { voiceId: "Pedro", accent: "español estadounidense", languageCode: "es-US" },
  ],
  // Both neural de-DE voices (2026-09-04, when the German dictation umbrellas
  // were authored) plus the Austrian and Swiss Standard German voices. An empty
  // pool throws in parseGeneratedDictationDraft.
  [Language.DE]: [
    { voiceId: "Vicki", accent: "hochdeutsch · Standard", languageCode: "de-DE" },
    { voiceId: "Daniel", accent: "hochdeutsch · Standard", languageCode: "de-DE" },
    { voiceId: "Hannah", accent: "österreichisches Deutsch", languageCode: "de-AT" },
    { voiceId: "Sabrina", accent: "Schweizer Hochdeutsch", languageCode: "de-CH" },
  ],
  // The only neural tr-TR Polly voice is Burcu (Filiz is standard-engine only),
  // so the TR pool is single-voice.
  [Language.TR]: [
    { voiceId: "Burcu", accent: "standart Türkçe · İstanbul", languageCode: "tr-TR" },
  ],
});

/**
 * The voices a given cell may draw from.
 *
 * Spanish is scoped by level: es-MX and es-US voices use *seseo* (c/z before
 * e/i sound like s), so "gracias" and "*grasias" are the same audio. A1/A2
 * dictation is where the c/z/s spelling rule is still being established, so
 * those levels stay peninsular and B1/B2 get the full six — the order DELE
 * introduces regional variation in. (Spanish dictation already contains
 * spellings the audio cannot settle — b/v is homophonous in *every* accent —
 * but that one is unavoidable, whereas seseo is a choice.)
 *
 * German is not scoped: Austrian and Swiss Standard German add no spelling
 * ambiguity, and Goethe A1/A2 listening already includes both.
 */
export function dictationVoicePoolFor(
  language: Exclude<Language, Language.EN>,
  cefrLevel: CefrLevel | `${CefrLevel}`,
): ReadonlyArray<DictationVoice> {
  const all = DICTATION_VOICE_POOL_BY_LANGUAGE[language] ?? [];
  if (language !== Language.ES) return all;
  const beginner = cefrLevel === "A1" || cefrLevel === "A2";
  return beginner ? all.filter((v) => v.languageCode === "es-ES") : all;
}

/**
 * Rotation index for a draft's voice. `ordinal` is the index WITHIN one batch
 * (see `runGeneratorPool`), so `ordinal % pool.length` alone would hand every
 * small top-up the same first voices and never reach the tail of a six-voice
 * pool. Offsetting by the batch seed — unique per job on both the scheduled and
 * admin paths — spreads the pool across batches while staying deterministic for
 * a given (seed, ordinal), which is what makes a re-run reproducible.
 */
export function dictationVoiceIndex(batchSeed: string, ordinal: number, poolSize: number): number {
  let h = 0;
  for (let i = 0; i < batchSeed.length; i++) h = (h * 31 + batchSeed.charCodeAt(i)) >>> 0;
  return (h + ordinal) % poolSize;
}

// ---------------------------------------------------------------------------
// Tool-name map
// ---------------------------------------------------------------------------

// DICTATION and FREE_WRITING are both batch-generated now. (Free-writing prompts
// are drafted + validated here; they have no audio step.)
export const TOOL_NAME_BY_TYPE: Readonly<Record<ExerciseType, string>> = Object.freeze({
  cloze: "submit_cloze_exercise",
  translation: "submit_translation_exercise",
  vocab_recall: "submit_vocab_recall_exercise",
  sentence_construction: "submit_sentence_construction_exercise",
  dictation: "submit_dictation_exercise",
  free_writing: "submit_free_writing_exercise",
  conjugation: "submit_conjugation_exercise",
  contextual_paraphrase: "submit_contextual_paraphrase_exercise",
});

// ---------------------------------------------------------------------------
// Per-type tool schemas — input_schema mirrors the matching ExerciseContent
// shape from @language-drill/shared field-for-field. The discriminator (`type`)
// is set by the parser, not by Claude — the tool name is the discriminator at
// the message-API level.
// ---------------------------------------------------------------------------

export const CLOZE_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.cloze,
  description:
    "Submit a single cloze (fill-in-the-blank) exercise targeting the configured grammar point.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative instructing the learner what to do (e.g. 'Fill in the blank with the correct subjunctive form.').",
      },
      sentence: {
        type: "string",
        description:
          "The full sentence with exactly one blank rendered as `___` (three underscores).",
      },
      correctAnswer: {
        type: "string",
        description:
          "The canonical fill for the blank. Must satisfy the targeted grammar point. If the sentence's surrounding text does not pick out one specific lexeme/form, you MUST also populate `acceptableAnswers` with every other lexeme/form that fits — otherwise the exercise is ambiguous and will be rejected.",
      },
      acceptableAnswers: {
        type: "array",
        items: { type: "string" },
        description:
          "Every additional lexeme/form (beyond `correctAnswer`) that fits the blank and satisfies the targeted grammar point in this exact sentence. Required whenever the surrounding text does not single out one specific word — e.g. for 'Sınıfta sekiz ___ var', supply ['öğrenci', 'kitap', 'kalem', ...]. Omit (or pass `[]`) only when the sentence references the blank's referent explicitly enough that no other lexeme plausibly fits.",
      },
      options: {
        type: "array",
        items: { type: "string" },
        description:
          "Optional multiple-choice distractors (3–4 items). When present, must include the correctAnswer.",
      },
      topicHint: {
        type: "string",
        description:
          "Optional topic theme (e.g. 'travel', 'work', 'family').",
        enum: [...TOPIC_HINT_VALUES],
      },
      glossEn: {
        type: "string",
        description:
          "Optional one-line English gloss shown above the sentence as a disambiguation device — chiefly for Turkish accusative (definiteness-marking) clozes where a short L2-only sentence cannot force the case. Include it for CEFR A1–A2; omit it for B1+. It MUST convey meaning/case WITHOUT stating the rule's outcome or naming the required form: 'I drink the coffee' is allowed; 'use the accusative -yi' is forbidden (it must not state the rule's outcome or name the required form).",
      },
    },
    required: ["instructions", "sentence", "correctAnswer"],
    additionalProperties: false,
  },
};

export const TRANSLATION_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.translation,
  description:
    "Submit a single translation exercise (English source → target language) targeting the configured grammar point.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative instructing the learner to translate the source text into the target language.",
      },
      sourceText: {
        type: "string",
        description:
          "The English sentence to translate. Must use vocabulary appropriate for the target CEFR level.",
      },
      sourceLanguage: {
        type: "string",
        description:
          "Always 'EN' in round 1 (resolved decision #2 in the exercise-generation plan).",
      },
      targetLanguage: {
        type: "string",
        description:
          "The target language code: 'ES', 'DE', or 'TR'. Must match the spec's language.",
      },
      referenceTranslation: {
        type: "string",
        description:
          "A canonical correct translation. Other valid translations are accepted at evaluation time; this is the anchor.",
      },
      acceptableAnswers: {
        type: "array",
        items: { type: "string" },
        description:
          "Every OTHER structurally-distinct rendering that is equally correct — a different construction, not a surface tweak. REQUIRED whenever the source admits more than one natural rendering (e.g. TR 'In my opinion…' → both 'Bence …' and 'Bana göre …'). Do NOT repeat referenceTranslation here. Omit only when the source admits exactly one structure.",
      },
      topicHint: {
        type: "string",
        description:
          "Optional topic theme (e.g. 'travel', 'work', 'family').",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: [
      "instructions",
      "sourceText",
      "sourceLanguage",
      "targetLanguage",
      "referenceTranslation",
    ],
  },
};

/**
 * The translation tool for a `kind: 'phrases'` cell: the grammar translation
 * tool plus a required `targetPhraseSpan`. Same name, so `extractToolUse` and
 * the translation parser serve both; selected by `generationToolFor`. The
 * grammar tool above is left untouched so grammar cells send byte-identical
 * requests.
 */
export const TRANSLATION_PHRASE_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.translation,
  description:
    "Submit a single translation exercise (English source → target language) that tests the curated phrase named in the user message.",
  input_schema: {
    ...TRANSLATION_GENERATION_TOOL.input_schema,
    properties: {
      ...(TRANSLATION_GENERATION_TOOL.input_schema.properties as Record<string, unknown>),
      targetPhraseSpan: {
        type: "string",
        description:
          "The exact substring of sourceText — copied character for character, same case — that the target phrase renders. Only the words the phrase covers, not the whole sentence.",
      },
    },
    required: [...(TRANSLATION_GENERATION_TOOL.input_schema.required ?? []), "targetPhraseSpan"],
  },
};

export const VOCAB_RECALL_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.vocab_recall,
  description:
    "Submit a single vocabulary recall exercise (definition/context → target word) for the configured frequency band.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative instructing the learner to produce the target word.",
      },
      prompt: {
        type: "string",
        description:
          "The definition, description, or contextual clue. May be in the target language at higher CEFR levels; in English at lower levels.",
      },
      expectedWord: {
        type: "string",
        description:
          "The target lexeme the learner should produce. Usually a single word, but a short multi-word lexeme (e.g. 'medio ambiente', 'cambio climático', 'efecto invernadero') is allowed when the curriculum names one. Use the canonical headword form: no leading/trailing whitespace, no internal whitespace runs longer than a single space, and no surrounding articles unless the article is part of the lexeme itself.",
      },
      acceptableAnswers: {
        type: "array",
        items: { type: "string" },
        description:
          "Optional. Every OTHER headword the prompt/definition picks out equally well — true near-synonyms a learner could defend given only the definition (e.g. 'gar' when expectedWord is 'istasyon' and the definition describes a station). Canonical headword forms, same conventions as expectedWord, plus the citation-form variants the generation rules call for (an ES adjective's feminine singular; a fixed expression's legitimate word-order or clitic-placement variant); do NOT repeat expectedWord here. Omit when the definition picks out exactly one headword.",
      },
      hints: {
        type: "array",
        items: { type: "string" },
        description:
          "Progressive hints the UI can reveal (first letter, syllable count, partial reveal, etc.).",
      },
      exampleSentence: {
        type: "string",
        description:
          "An example sentence using the target word in context, with the target word visible.",
      },
      topicHint: {
        type: "string",
        description:
          "Optional topic theme (e.g. 'travel', 'work', 'family').",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: [
      "instructions",
      "prompt",
      "expectedWord",
      "hints",
      "exampleSentence",
    ],
  },
};

export const CONJUGATION_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.conjugation,
  description:
    "Submit a single conjugation/inflection drill: a lemma + an explicit feature bundle whose single correct inflected form the learner must produce.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: { type: "string", description: "Short imperative, e.g. 'Write the correct form.'" },
      lemma: { type: "string", description: "Citation/dictionary form of the word, e.g. 'ir', 'fahren', 'gitmek'." },
      lemmaGloss: { type: "string", description: "Short English gloss of the lemma, e.g. 'to go'." },
      featureBundle: {
        type: "string",
        description:
          "Human-readable feature bundle naming the exact cell to produce. Tense/mood is fixed by the grammar point; specify person/number (and polarity where relevant) in the target language's conventional notation, e.g. 'condicional · 1ª persona del plural' or 'geniş zaman · olumsuz · 1. çoğul'.",
      },
      features: {
        type: "array",
        description:
          "Ordered grammar dimensions OTHER than person/number — tense/mood, and polarity where the language marks it. Each item pairs the target-language term (conventional notation) with a 1–2 word English gloss. Do NOT include person/number here (that goes in `subject`).",
        items: {
          type: "object",
          properties: {
            term: { type: "string", description: "Target-language grammar term, e.g. 'geçmiş zaman', 'condicional', 'olumsuz'." },
            gloss: { type: "string", description: "Short English gloss, 1–2 words, e.g. 'past', 'conditional', 'negative'." },
          },
          required: ["term", "gloss"],
        },
      },
      subject: {
        type: "object",
        description: "The person cue, surfaced prominently — only for forms that agree with a person (verb/copula subject, or the possessor for possessives, e.g. {pronoun:'benim',gloss:'my'}). OMIT for pure case/number forms with no person.",
        properties: {
          pronoun: { type: "string", description: "Representative target-language person pronoun for the cell, e.g. 'o', 'nosotros', 'ich', or the possessor 'benim'." },
          gloss: { type: "string", description: "English gloss, e.g. 'he / she / it', 'we', 'I', 'my'." },
        },
        required: ["pronoun", "gloss"],
      },
      targetForm: { type: "string", description: "The single canonical correct inflected form, e.g. 'iríamos'. Must be exactly correct including diacritics." },
      acceptableForms: {
        type: "array",
        items: { type: "string" },
        description: "Other fully-correct forms (regional/orthographic variants, or with/without a clitic pronoun). Omit or pass [] when the form is unambiguous.",
      },
      breakdown: { type: "string", description: "Morphological breakdown for post-answer teaching: stem + ending (ES/DE) or stem + ordered suffix gloss (TR)." },
      exampleSentences: { type: "array", items: { type: "string" }, description: "1-2 short, natural sentences using the target form in context." },
      topicHint: {
        type: "string",
        description: "Optional topic theme.",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: ["instructions", "lemma", "lemmaGloss", "featureBundle", "features", "targetForm", "breakdown", "exampleSentences"],
  },
};

export const SENTENCE_CONSTRUCTION_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.sentence_construction,
  description:
    "Submit a single sentence-construction exercise: a prompt that asks the learner to write one full sentence exercising the configured grammar point, plus 2–3 model answers.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative telling the learner to write one sentence in the target language (e.g. 'Write one sentence in Spanish.').",
      },
      promptMode: {
        type: "string",
        enum: ["keywords", "situation", "grammar_target"],
        description:
          "The framing of this prompt. 'keywords': the learner must use a given set of words. 'situation': a real-life communicative goal (apologise, ask, describe). 'grammar_target': an explicit instruction to use the target structure. Set this to the mode named in the user message.",
      },
      prompt: {
        type: "string",
        description:
          "The task statement shown to the learner. For keywords mode, name the words to use. For situation mode, describe the scenario and goal. For grammar_target mode, state the structure to use. The prompt MUST be solvable only by exercising the configured grammar point.",
      },
      keywords: {
        type: "array",
        items: { type: "string" },
        description:
          "REQUIRED and non-empty when promptMode is 'keywords' (3–4 everyday words the learner must use). Omit for other modes.",
      },
      targetStructure: {
        type: "string",
        description:
          "Human-readable label of the grammar structure the learner must use (e.g. 'present subjunctive'). REQUIRED for grammar_target mode; optional otherwise.",
      },
      register: {
        type: "string",
        enum: ["informal", "neutral", "formal"],
        description:
          "Optional register constraint the learner's sentence must respect.",
      },
      modelAnswers: {
        type: "array",
        items: { type: "string" },
        description:
          "2 or 3 distinct, natural example sentences that satisfy the prompt AND exercise the target grammar point at the target CEFR level. These demonstrate that the prompt is solvable and seed the learner's 'show an example' hint.",
      },
      topicHint: {
        type: "string",
        description: "Optional topic theme (e.g. 'travel', 'work', 'family').",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: ["instructions", "promptMode", "prompt", "modelAnswers"],
  },
};

export const CONTEXTUAL_PARAPHRASE_GENERATION_TOOL: Anthropic.Tool = {
  name: TOOL_NAME_BY_TYPE.contextual_paraphrase,
  description:
    "Submit a single contextual-paraphrase exercise: a source sentence plus one transformation constraint (avoid a word/structure, shift register, or simplify for an audience) and 2–3 model paraphrases.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative telling the learner to rewrite the sentence to satisfy the constraint while keeping the meaning.",
      },
      sourceText: {
        type: "string",
        description:
          "The sentence the learner must rewrite, in the target language, natural at the target CEFR level.",
      },
      constraintKind: {
        type: "string",
        enum: ["avoid", "register", "simplify"],
        description:
          "The transformation required. Set this to the constraintKind named in the user message.",
      },
      bannedTerms: {
        type: "array",
        items: { type: "string" },
        description:
          "REQUIRED and non-empty when constraintKind is 'avoid': the word(s)/structure(s) that MUST appear in sourceText and MUST NOT appear in any valid paraphrase. Omit otherwise.",
      },
      targetRegister: {
        type: "string",
        enum: ["informal", "neutral", "formal"],
        description:
          "REQUIRED when constraintKind is 'register': the register the rewrite must adopt (must differ from the source's register). Omit otherwise.",
      },
      audience: {
        type: "string",
        description:
          "REQUIRED when constraintKind is 'simplify': the audience to simplify for (e.g. 'a child', 'a non-expert'). Omit otherwise.",
      },
      constraintLabel: {
        type: "string",
        description:
          "The task line shown to the learner, phrased in English, e.g. 'Say this without using «gustar»' or 'Rewrite this in a formal register'.",
      },
      referenceParaphrases: {
        type: "array",
        items: { type: "string" },
        description:
          "2 or 3 distinct, natural target-language paraphrases that preserve the source meaning AND satisfy the constraint (for 'avoid', none may contain any bannedTerm). These prove the task is solvable and seed the learner's reveal hint.",
      },
      topicHint: {
        type: "string",
        description: "Optional topic theme (e.g. 'travel', 'work', 'family').",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: [
      "instructions",
      "sourceText",
      "constraintKind",
      "constraintLabel",
      "referenceParaphrases",
    ],
  },
};

export const DICTATION_GENERATION_TOOL: Anthropic.Tool = {
  name: "submit_dictation_exercise",
  description:
    "Submit a single dictation listening clip: a short passage of natural, connected speech for the learner to transcribe by ear.",
  input_schema: {
    type: "object" as const,
    properties: {
      title: {
        type: "string",
        description:
          "Short title for the clip card (3–6 words), drawn from the clip's theme. Not read aloud.",
      },
      blurb: {
        type: "string",
        description: "Optional one-line brief shown under the title. Not read aloud.",
      },
      referenceText: {
        type: "string",
        description:
          "The full passage to be read aloud and transcribed — the grading reference. Natural connected speech with normal punctuation. No lists, no headings, no metadata.",
      },
      sentences: {
        type: "array",
        items: { type: "string" },
        description:
          "The referenceText split into its individual sentences, in order. Concatenated with single spaces they MUST equal referenceText.",
      },
      domain: {
        type: "string",
        description:
          "Everyday topical domain (e.g. 'daily routine', 'travel', 'work', 'weather'). Used for variety, not read aloud.",
      },
      register: {
        type: "string",
        description: "Register of the passage: 'informal', 'neutral', or 'formal'.",
      },
      tested: {
        type: "array",
        items: { type: "string" },
        description:
          "1–4 short labels of what the clip exercises (e.g. 'sinalefa', 'silent h', 'preterite vs imperfect'). Shown as chips; descriptive only.",
      },
      durationSec: {
        type: "number",
        description:
          "Estimated spoken duration in seconds at a natural pace (typically 6–18s for B1/B2). Approximate; refined when audio is synthesized.",
      },
    },
    required: ["title", "referenceText", "sentences", "tested", "durationSec"],
  },
};

/**
 * Bounds on a free-writing card's required elements — the tool schema's
 * minItems/maxItems AND the parser's check. The parser is the real gate: the
 * API does not enforce these on a non-strict tool, and `strictToolSchema`
 * strips them for the strict (5.5-family) request.
 */
const REQUIRED_ELEMENTS_MIN = 2;
const REQUIRED_ELEMENTS_MAX = 4;

export const FREE_WRITING_GENERATION_TOOL: Anthropic.Tool = {
  name: "submit_free_writing_exercise",
  description:
    "Submit a single free-writing prompt: an open-ended writing task the learner answers in one paragraph. Do not set register or word counts — those are fixed by the system.",
  input_schema: {
    type: "object" as const,
    properties: {
      instructions: {
        type: "string",
        description:
          "Short imperative telling the learner what to do (e.g. 'Escribe un párrafo respondiendo a la pregunta.').",
      },
      title: {
        type: "string",
        description: "Short headline for the prompt card (e.g. 'El teletrabajo: ¿avance o aislamiento?').",
      },
      task: {
        type: "string",
        description:
          "The task statement shown to the learner: exactly what to write, on the configured topic, answerable in the configured word band.",
      },
      domain: {
        type: "string",
        description: "Topic-domain label for the card (e.g. 'opinión · argumentación').",
      },
      requiredElements: {
        type: "array",
        description: "2–4 concrete, checkable things the answer must contain.",
        // Bounded at the API boundary (2026-09-06). Unbounded, an empty array
        // was schema-valid: the model returned `[]`, the API accepted it, and
        // `parseGeneratedFreeWritingDraft` then discarded the paid-for draft as
        // malformed. That was ~44% of all free-writing drafts — 46 of them in
        // the 2026-09-05 nightly alone, exactly that run's free-writing
        // shortfall, invisible in `generation_jobs` because malformed drafts
        // only show up as `produced_count < requested_count`. Keep these bounds
        // in step with the "(2–4)" the system prompt states in prose.
        minItems: REQUIRED_ELEMENTS_MIN,
        maxItems: REQUIRED_ELEMENTS_MAX,
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Stable slug id (e.g. 'thesis', 'reasons')." },
            label: { type: "string", description: "What the learner must do, in the target language." },
            detail: { type: "string", description: "Optional one-line hint on how to satisfy it." },
          },
          required: ["id", "label"],
        },
      },
      topicHint: {
        type: "string",
        description: "Optional one-word topical theme (e.g. 'trabajo', 'viajes').",
        enum: [...TOPIC_HINT_VALUES],
      },
    },
    required: ["instructions", "title", "task", "domain", "requiredElements"],
  },
};

// DICTATION and FREE_WRITING are both batch-generated (see TOOL_NAME_BY_TYPE).
export const GENERATION_TOOL_BY_TYPE: Readonly<Record<ExerciseType, Anthropic.Tool>> = Object.freeze({
  cloze: CLOZE_GENERATION_TOOL,
  translation: TRANSLATION_GENERATION_TOOL,
  vocab_recall: VOCAB_RECALL_GENERATION_TOOL,
  sentence_construction: SENTENCE_CONSTRUCTION_GENERATION_TOOL,
  dictation: DICTATION_GENERATION_TOOL,
  free_writing: FREE_WRITING_GENERATION_TOOL,
  conjugation: CONJUGATION_GENERATION_TOOL,
  contextual_paraphrase: CONTEXTUAL_PARAPHRASE_GENERATION_TOOL,
});

/** The tool a cell sends: the phrase translation tool for a phrases cell, else the type's tool. */
export function generationToolFor(
  spec: Pick<GenerationSpec, "exerciseType" | "grammarPoint">,
): Anthropic.Tool {
  return isPhraseTranslationCell(spec.grammarPoint, spec.exerciseType)
    ? TRANSLATION_PHRASE_GENERATION_TOOL
    : GENERATION_TOOL_BY_TYPE[spec.exerciseType];
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type GenerationSpec = {
  /** EN is rejected at the generator's top-level guard (Task 8 / Requirement 1.8). */
  language: Exclude<Language, Language.EN>;
  cefrLevel: CefrLevel;
  exerciseType: ExerciseType;
  grammarPoint: GrammarPoint;
  /** CLI passthrough; current prompts ignore the value (resolved decision #3). */
  topicDomain: string | null;
  /**
   * Per-draft topic-domain assignment (deficit water-fill). Length === count
   * when present. Overrides the cell-wide `topicDomain` per ordinal.
   */
  topicTargets?: readonly string[];
  /** 1..200; CLI default is 50. */
  count: number;
  /** Default `'phase-2-default'` from the CLI. Bump to add 50 more drafts to a cell. */
  batchSeed: string;
  /**
   * Eval-harness only: an explicit, already-rendered system-prompt body used
   * verbatim as the cached system block in `generateOneDraft`, bypassing the
   * Langfuse fetch (and its in-repo fallback) entirely. Production never sets
   * this — when undefined, generation behaves byte-identically to today. Lets
   * `pnpm eval:gen` drive a candidate generation prompt without mutating the
   * live Langfuse prompt or relying on the module-scope prompt cache.
   */
  systemPromptOverride?: string;
  /**
   * Generator model (default GENERATION_MODEL). Production sets it per cell
   * from `generationModelFor`; evals set it to compare models.
   */
  modelOverride?: string;
  /** Eval-only: effort for the generator (families with effort only). */
  effort?: Effort;
  /**
   * Surfaces already persisted in this cell, fed into the generator's system
   * prompt so Claude stops proposing what `exercises_dedup_idx` would reject
   * on insert. Populated by `runOneCell` for `vocab_recall` cells; left
   * undefined for cloze/translation (where the surface space is unbounded).
   * Frozen for the whole batch — same list across every ordinal in the cell
   * — so the prompt-cache prefix stays stable.
   */
  priorPoolSurfaces?: readonly string[];
  /**
   * Grammar points at or below this cell's CEFR level — the learner's "level
   * scope", resolved by the caller via `grammarPointsAtOrBelow` (the curriculum
   * lives in `@language-drill/db`, which this package must not depend on) and
   * threaded through to both the generation and validation prompts. Formatted
   * by `renderLevelScopeSection` for grammar-anchored types only.
   */
  levelScopePoints?: readonly GrammarPoint[];
  /**
   * Per-ordinal frequency seed (R5): `seedWords[ordinal]` is a content-word
   * lemma the generator should build the draft around, or `null` for an
   * unseeded ordinal. Injected into the per-draft USER prompt only (never the
   * cached system prompt), so the Anthropic cache prefix stays byte-identical
   * across the batch. Populated by `runOneCell` for cloze/translation cells
   * (task 15); `undefined` → every ordinal unseeded.
   */
  seedWords?: readonly (string | null)[];
  /**
   * Phrases cells only: the curated phrase each ordinal must test, aligned
   * with `seedWords` (`seedWords[i] === phraseTargets[i].targetId`). Resolved
   * by `runOneCell` from the umbrella's approved `vocab_target` rows (ai must
   * not import db). `undefined` for every non-phrases cell.
   */
  phraseTargets?: readonly (PhraseTargetSeed | null)[];
  /**
   * Phase 2 coverage controller: explicit per-ordinal axis targets
   * (`coverageTargets[ordinal]`) from the scheduler. `undefined` → no coverage
   * directive (CLI/admin and non-spec cells). Length matches `count` when set.
   */
  coverageTargets?: readonly CoverageTarget[];
};

/**
 * Resolves the topic domain to steer a single draft toward: the per-ordinal
 * `topicTargets` entry when present, falling back to the cell-wide
 * `topicDomain`. Used at the user-prompt call site in `generateOneDraft` so
 * per-draft topic diversity (deficit water-fill) overrides the cell default
 * without disturbing callers that never populate `topicTargets`.
 */
export function resolveTopicDomain(
  spec: Pick<GenerationSpec, "topicDomain" | "topicTargets">,
  ordinal: number,
): string | null {
  return spec.topicTargets?.[ordinal] ?? spec.topicDomain;
}

export type ExerciseDraft = {
  /** Deterministic UUID — see `exerciseDraftId` (Task 8). */
  id: string;
  /** The discriminated-union element; type-checked by the matching parser. */
  contentJson: ExerciseContent;
  metadata: {
    grammarPointKey: string;
    topicDomain: string | null;
    /** Always `=== GENERATION_MODEL` for drafts produced in this phase. */
    modelId: string;
    /** Total billable input across all three tiers (non-cached + cache-write + cache-read). */
    inputTokens: number;
    outputTokens: number;
    cacheCreationInputTokens: number;
    cacheReadInputTokens: number;
    /** True when the draft's canonical surface matches another draft earlier in the same batch. */
    inBatchDuplicate: boolean;
  };
};

export type MalformedDraft = {
  ordinal: number;
  /** The validator / parser message, with the `Draft ordinal=N malformed: ` prefix. */
  errorMessage: string;
  /** `modelErrorKind` of the failure: `refusal`, `no_tool_call:<stop_reason>`, or `other` (parse failure). */
  errorKind: string;
};

export type GenerateBatchResult = {
  drafts: ExerciseDraft[];
  tokenUsage: ClaudeUsageBreakdown;
  /**
   * Ordinals where Claude returned a payload that failed parsing or validation.
   * Per-ordinal failures no longer abort the batch (so one bad draft in 50
   * doesn't kill the other 49); the offending ordinals show up here for
   * caller-level logging and operational visibility. Token usage for the
   * malformed responses is still folded into `tokenUsage` — the Claude call
   * happened and cost real tokens.
   */
  malformedDrafts: MalformedDraft[];
};

// ---------------------------------------------------------------------------
// Per-type parsers — validate Claude's tool-input against the matching
// ExerciseContent shape, throw with a field-level message on any mismatch,
// return a typed literal ready for the generator's `drafts` array. Mirror of
// `parseEvaluationResult` (evaluate.ts:128-200). The caller (generateBatch)
// prefixes ordinal info on re-throw.
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function requireString(
  raw: Record<string, unknown>,
  field: string,
  ctx: string,
): string {
  const v = raw[field];
  if (typeof v !== "string" || v.length === 0) {
    throw new Error(
      `${ctx}: invalid ${field}: must be a non-empty string, got ${JSON.stringify(v)}`,
    );
  }
  return v;
}

function optionalString(
  raw: Record<string, unknown>,
  field: string,
  ctx: string,
): string | undefined {
  const v = raw[field];
  if (v === undefined) return undefined;
  if (typeof v !== "string") {
    throw new Error(
      `${ctx}: invalid ${field}: must be a string when present, got ${JSON.stringify(v)}`,
    );
  }
  return v;
}

function requireStringArray(
  raw: Record<string, unknown>,
  field: string,
  ctx: string,
): string[] {
  const v = raw[field];
  if (!Array.isArray(v)) {
    throw new Error(
      `${ctx}: invalid ${field}: must be an array, got ${JSON.stringify(v)}`,
    );
  }
  for (let i = 0; i < v.length; i++) {
    if (typeof v[i] !== "string") {
      throw new Error(
        `${ctx}: invalid ${field}[${i}]: must be a string, got ${JSON.stringify(v[i])}`,
      );
    }
  }
  return v as string[];
}

function optionalStringArray(
  raw: Record<string, unknown>,
  field: string,
  ctx: string,
): string[] | undefined {
  if (raw[field] === undefined) return undefined;
  return requireStringArray(raw, field, ctx);
}

function requireConjugationFeatures(
  raw: Record<string, unknown>,
  ctx: string,
): Array<{ term: string; gloss: string }> {
  const v = raw["features"];
  if (!Array.isArray(v) || v.length === 0) {
    throw new Error(
      `${ctx}: invalid features: must be a non-empty array, got ${JSON.stringify(v)}`,
    );
  }
  return v.map((item, i) => {
    if (!isObject(item)) {
      throw new Error(`${ctx}: invalid features[${i}]: must be an object, got ${JSON.stringify(item)}`);
    }
    const term = requireString(item, "term", `${ctx} features[${i}]`).trim();
    const gloss = requireString(item, "gloss", `${ctx} features[${i}]`).trim();
    return { term, gloss };
  });
}

function optionalConjugationSubject(
  raw: Record<string, unknown>,
  ctx: string,
): { pronoun: string; gloss: string } | undefined {
  const v = raw["subject"];
  if (v === undefined || v === null) return undefined;
  if (!isObject(v)) {
    throw new Error(`${ctx}: invalid subject: must be an object, got ${JSON.stringify(v)}`);
  }
  const pronoun = requireString(v, "pronoun", `${ctx} subject`).trim();
  const gloss = requireString(v, "gloss", `${ctx} subject`).trim();
  return { pronoun, gloss };
}

const ALL_LANGUAGE_CODES: ReadonlySet<string> = new Set(
  Object.values(Language),
);

export function parseGeneratedClozeDraft(
  input: unknown,
  _spec: GenerationSpec,
): ClozeContent {
  const ctx = "cloze draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }

  const instructions = requireString(input, "instructions", ctx);
  const sentence = requireString(input, "sentence", ctx);
  const correctAnswer = requireString(input, "correctAnswer", ctx);
  const acceptableAnswers = optionalStringArray(input, "acceptableAnswers", ctx);
  const rawOptions = optionalStringArray(input, "options", ctx);
  // Dedupe multiple-choice distractors. The generator occasionally repeats a
  // form — sometimes a distractor, sometimes the correctAnswer itself — which
  // shrinks the effective choice set or gives the answer away (observed ~3% of
  // TR cloze, e.g. "sütü | süti | sütı | sütü"). Preserve first-occurrence
  // order; if fewer than two distinct options remain, drop the field (a 0/1-
  // option MC is degenerate — fall back to a free-text cloze).
  const options =
    rawOptions === undefined
      ? undefined
      : ((distinct) => (distinct.length >= 2 ? distinct : undefined))([
          ...new Set(rawOptions),
        ]);
  const contextField = optionalString(input, "context", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);
  const glossEn = optionalString(input, "glossEn", ctx);

  if (correctAnswer.trim().length === 0) {
    throw new Error(
      `${ctx}: invalid correctAnswer: must contain non-whitespace characters`,
    );
  }
  if (!sentence.includes("___")) {
    throw new Error(
      `${ctx}: invalid sentence: must contain a '___' blank marker`,
    );
  }
  if (acceptableAnswers !== undefined) {
    for (let i = 0; i < acceptableAnswers.length; i++) {
      if (acceptableAnswers[i].trim().length === 0) {
        throw new Error(
          `${ctx}: invalid acceptableAnswers[${i}]: must contain non-whitespace characters`,
        );
      }
    }
  }

  return {
    type: ExerciseType.CLOZE,
    instructions,
    sentence,
    correctAnswer,
    ...(acceptableAnswers !== undefined && acceptableAnswers.length > 0
      ? { acceptableAnswers }
      : {}),
    ...(options !== undefined ? { options } : {}),
    ...(contextField !== undefined ? { context: contextField } : {}),
    ...(topicHint !== undefined ? { topicHint } : {}),
    ...(glossEn !== undefined ? { glossEn } : {}),
  };
}

export function parseGeneratedTranslationDraft(
  input: unknown,
  spec: GenerationSpec,
  /** Required for a phrases cell: indexes `spec.phraseTargets`. */
  ordinal?: number,
): TranslationContent {
  const ctx = "translation draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }

  const instructions = requireString(input, "instructions", ctx);
  const sourceText = requireString(input, "sourceText", ctx);
  const sourceLanguageRaw = requireString(input, "sourceLanguage", ctx);
  const targetLanguageRaw = requireString(input, "targetLanguage", ctx);
  const referenceTranslation = requireString(input, "referenceTranslation", ctx);
  const acceptableAnswers = optionalStringArray(input, "acceptableAnswers", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);

  if (!ALL_LANGUAGE_CODES.has(sourceLanguageRaw)) {
    throw new Error(
      `${ctx}: invalid sourceLanguage: not a known Language code, got ${JSON.stringify(sourceLanguageRaw)}`,
    );
  }
  if (!ALL_LANGUAGE_CODES.has(targetLanguageRaw)) {
    throw new Error(
      `${ctx}: invalid targetLanguage: not a known Language code, got ${JSON.stringify(targetLanguageRaw)}`,
    );
  }
  if (sourceLanguageRaw !== Language.EN) {
    throw new Error(
      `${ctx}: invalid sourceLanguage: round 1 supports only EN→target translations (got ${sourceLanguageRaw})`,
    );
  }
  if (targetLanguageRaw !== spec.language) {
    throw new Error(
      `${ctx}: invalid targetLanguage: must equal spec.language (${spec.language}), got ${targetLanguageRaw}`,
    );
  }
  if (sourceText.length === 0) {
    throw new Error(`${ctx}: invalid sourceText: must be non-empty`);
  }
  if (referenceTranslation.length === 0) {
    throw new Error(
      `${ctx}: invalid referenceTranslation: must be non-empty`,
    );
  }
  if (acceptableAnswers !== undefined) {
    for (let i = 0; i < acceptableAnswers.length; i++) {
      if (acceptableAnswers[i].trim().length === 0) {
        throw new Error(
          `${ctx}: invalid acceptableAnswers[${i}]: must contain non-whitespace characters`,
        );
      }
    }
  }

  return {
    type: ExerciseType.TRANSLATION,
    instructions,
    sourceText,
    sourceLanguage: sourceLanguageRaw as Language,
    targetLanguage: targetLanguageRaw as Language,
    referenceTranslation,
    ...(acceptableAnswers !== undefined && acceptableAnswers.length > 0
      ? { acceptableAnswers }
      : {}),
    ...(topicHint !== undefined ? { topicHint } : {}),
    ...(isPhraseTranslationCell(spec.grammarPoint, spec.exerciseType)
      ? { targetPhrase: parseTargetPhrase(input, spec, ordinal, sourceText, ctx) }
      : {}),
  };
}

/**
 * `targetPhrase` for a phrases-cell draft: every field from the ordinal's seed
 * (never from model output) except `englishSpan`, which is the model's
 * `targetPhraseSpan` and must occur verbatim (case-sensitive) in `sourceText`.
 */
function parseTargetPhrase(
  input: Record<string, unknown>,
  spec: GenerationSpec,
  ordinal: number | undefined,
  sourceText: string,
  ctx: string,
): NonNullable<TranslationContent["targetPhrase"]> {
  const seed = ordinal === undefined ? undefined : spec.phraseTargets?.[ordinal];
  if (!seed) {
    throw new Error(`${ctx}: phrases cell has no phrase seed for ordinal ${String(ordinal)}`);
  }
  const englishSpan = requireString(input, "targetPhraseSpan", ctx);
  if (englishSpan.trim().length === 0 || !sourceText.includes(englishSpan)) {
    throw new Error(
      `${ctx}: invalid targetPhraseSpan: must be a non-blank verbatim substring of sourceText, got ${JSON.stringify(englishSpan)}`,
    );
  }
  return {
    targetId: seed.targetId,
    phrase: seed.phrase,
    variants: [...seed.variants],
    avoid: [...seed.avoid],
    englishSpan,
  };
}

export function parseGeneratedVocabRecallDraft(
  input: unknown,
  _spec: GenerationSpec,
): VocabRecallContent {
  const ctx = "vocab_recall draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }

  const instructions = requireString(input, "instructions", ctx);
  const prompt = requireString(input, "prompt", ctx);
  const expectedWordRaw = requireString(input, "expectedWord", ctx);
  const acceptableAnswersRaw = optionalStringArray(input, "acceptableAnswers", ctx);
  const hints = requireStringArray(input, "hints", ctx);
  const exampleSentence = requireString(input, "exampleSentence", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);

  // Multi-word lexemes are valid headwords in several languages (Spanish
  // `medio ambiente`, `cambio climático`, etc.) and already ship in the
  // curated seeds — see `.claude/bugs/vocab-recall-multi-word-rejected/`.
  // Normalize to canonical surface (trim + collapse internal whitespace)
  // so downstream dedup, grading, and display agree on a single form.
  const expectedWord = expectedWordRaw.trim().replace(/\s+/g, " ");
  if (expectedWord.length === 0) {
    throw new Error(
      `${ctx}: invalid expectedWord: must contain non-whitespace characters, got ${JSON.stringify(expectedWordRaw)}`,
    );
  }

  // Same canonical-surface normalisation as expectedWord, so grading and
  // display agree on a single form for each alternate headword.
  const acceptableAnswers = acceptableAnswersRaw?.map((raw, i) => {
    const normalized = raw.trim().replace(/\s+/g, " ");
    if (normalized.length === 0) {
      throw new Error(
        `${ctx}: invalid acceptableAnswers[${i}]: must contain non-whitespace characters`,
      );
    }
    return normalized;
  });

  return {
    type: ExerciseType.VOCAB_RECALL,
    instructions,
    prompt,
    expectedWord,
    ...(acceptableAnswers !== undefined && acceptableAnswers.length > 0
      ? { acceptableAnswers }
      : {}),
    hints,
    exampleSentence,
    ...(topicHint !== undefined ? { topicHint } : {}),
  };
}

export function parseGeneratedConjugationDraft(
  input: unknown,
  _spec: GenerationSpec,
): ConjugationContent {
  const ctx = "conjugation draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }

  const instructions = requireString(input, "instructions", ctx);
  const lemma = requireString(input, "lemma", ctx).trim();
  const lemmaGloss = requireString(input, "lemmaGloss", ctx);
  const featureBundle = requireString(input, "featureBundle", ctx);
  const targetForm = requireString(input, "targetForm", ctx).trim().replace(/\s+/g, " ");
  const breakdown = requireString(input, "breakdown", ctx);
  const exampleSentences = requireStringArray(input, "exampleSentences", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);
  const acceptableFormsRaw = optionalStringArray(input, "acceptableForms", ctx);
  const acceptableForms = acceptableFormsRaw?.map((s) => s.trim()).filter((s) => s.length > 0);
  const features = requireConjugationFeatures(input, ctx);
  const subject = optionalConjugationSubject(input, ctx);

  if (lemma.length === 0) {
    throw new Error(`${ctx}: invalid lemma: must contain non-whitespace characters`);
  }
  if (targetForm.length === 0) {
    throw new Error(`${ctx}: invalid targetForm: must contain non-whitespace characters`);
  }
  if (exampleSentences.length === 0) {
    throw new Error(`${ctx}: invalid exampleSentences: must be non-empty`);
  }

  return {
    type: ExerciseType.CONJUGATION,
    instructions,
    lemma,
    lemmaGloss,
    featureBundle,
    features,
    ...(subject !== undefined ? { subject } : {}),
    targetForm,
    breakdown,
    exampleSentences,
    ...(acceptableForms && acceptableForms.length > 0 ? { acceptableForms } : {}),
    ...(topicHint !== undefined ? { topicHint } : {}),
  };
}

const PROMPT_MODES: ReadonlySet<string> = new Set([
  "keywords",
  "situation",
  "grammar_target",
]);
const REGISTERS: ReadonlySet<string> = new Set(["informal", "neutral", "formal"]);

export function parseGeneratedSentenceConstructionDraft(
  input: unknown,
  _spec: GenerationSpec,
): SentenceConstructionContent {
  const ctx = "sentence_construction draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }

  const instructions = requireString(input, "instructions", ctx);
  const promptMode = requireString(input, "promptMode", ctx);
  const prompt = requireString(input, "prompt", ctx);
  const keywords = optionalStringArray(input, "keywords", ctx);
  const targetStructure = optionalString(input, "targetStructure", ctx);
  const register = optionalString(input, "register", ctx);
  const modelAnswers = requireStringArray(input, "modelAnswers", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);

  if (!PROMPT_MODES.has(promptMode)) {
    throw new Error(
      `${ctx}: invalid promptMode: must be one of keywords|situation|grammar_target, got ${JSON.stringify(promptMode)}`,
    );
  }
  if (prompt.trim().length === 0) {
    throw new Error(`${ctx}: invalid prompt: must contain non-whitespace characters`);
  }
  if (promptMode === "keywords" && (!keywords || keywords.length === 0)) {
    throw new Error(
      `${ctx}: invalid keywords: promptMode 'keywords' requires a non-empty keywords array`,
    );
  }
  if (modelAnswers.length < 2 || modelAnswers.length > 3) {
    throw new Error(
      `${ctx}: invalid modelAnswers: expected 2–3 entries, got ${modelAnswers.length}`,
    );
  }
  for (let i = 0; i < modelAnswers.length; i++) {
    if (modelAnswers[i].trim().length === 0) {
      throw new Error(
        `${ctx}: invalid modelAnswers[${i}]: must contain non-whitespace characters`,
      );
    }
  }
  if (register !== undefined && !REGISTERS.has(register)) {
    throw new Error(
      `${ctx}: invalid register: must be one of informal|neutral|formal, got ${JSON.stringify(register)}`,
    );
  }

  // `keywords` is meaningful only in keywords mode; drop any stray array the
  // model emits in situation/grammar_target mode.
  const emitKeywords =
    promptMode === "keywords" && keywords !== undefined && keywords.length > 0;

  return {
    type: ExerciseType.SENTENCE_CONSTRUCTION,
    instructions,
    promptMode: promptMode as SentenceConstructionContent["promptMode"],
    prompt,
    ...(emitKeywords ? { keywords } : {}),
    ...(targetStructure !== undefined ? { targetStructure } : {}),
    ...(register !== undefined
      ? { register: register as SentenceConstructionContent["register"] }
      : {}),
    modelAnswers,
    ...(topicHint !== undefined ? { topicHint } : {}),
  };
}

const PARAPHRASE_CONSTRAINT_KINDS: ReadonlySet<string> = new Set([
  "avoid",
  "register",
  "simplify",
]);

export function parseGeneratedContextualParaphraseDraft(
  input: unknown,
  _spec: GenerationSpec,
): ContextualParaphraseContent {
  const ctx = "contextual_paraphrase draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }
  const instructions = requireString(input, "instructions", ctx);
  const sourceText = requireString(input, "sourceText", ctx);
  const constraintKind = requireString(input, "constraintKind", ctx);
  const bannedTerms = optionalStringArray(input, "bannedTerms", ctx);
  const targetRegister = optionalString(input, "targetRegister", ctx);
  const audience = optionalString(input, "audience", ctx);
  const constraintLabel = requireString(input, "constraintLabel", ctx);
  const referenceParaphrases = requireStringArray(input, "referenceParaphrases", ctx);
  const topicHint = optionalString(input, "topicHint", ctx);

  if (!PARAPHRASE_CONSTRAINT_KINDS.has(constraintKind)) {
    throw new Error(
      `${ctx}: invalid constraintKind: must be one of avoid|register|simplify, got ${JSON.stringify(constraintKind)}`,
    );
  }
  if (sourceText.trim().length === 0) {
    throw new Error(`${ctx}: invalid sourceText: must contain non-whitespace characters`);
  }
  if (constraintKind === "avoid" && (!bannedTerms || bannedTerms.length === 0)) {
    throw new Error(
      `${ctx}: invalid bannedTerms: constraintKind 'avoid' requires a non-empty bannedTerms array`,
    );
  }
  if (constraintKind === "register" && targetRegister === undefined) {
    throw new Error(
      `${ctx}: invalid targetRegister: constraintKind 'register' requires targetRegister`,
    );
  }
  if (
    targetRegister !== undefined &&
    !REGISTERS.has(targetRegister) // REGISTERS Set already defined for sentence_construction
  ) {
    throw new Error(
      `${ctx}: invalid targetRegister: must be one of informal|neutral|formal, got ${JSON.stringify(targetRegister)}`,
    );
  }
  if (constraintKind === "simplify" && (audience === undefined || audience.trim().length === 0)) {
    throw new Error(
      `${ctx}: invalid audience: constraintKind 'simplify' requires a non-empty audience`,
    );
  }
  if (referenceParaphrases.length < 2 || referenceParaphrases.length > 3) {
    throw new Error(
      `${ctx}: invalid referenceParaphrases: expected 2–3 entries, got ${referenceParaphrases.length}`,
    );
  }
  for (let i = 0; i < referenceParaphrases.length; i++) {
    if (referenceParaphrases[i].trim().length === 0) {
      throw new Error(`${ctx}: invalid referenceParaphrases[${i}]: must contain non-whitespace characters`);
    }
  }

  return {
    type: ExerciseType.CONTEXTUAL_PARAPHRASE,
    instructions,
    sourceText,
    constraintKind: constraintKind as ContextualParaphraseContent["constraintKind"],
    ...(constraintKind === "avoid" && bannedTerms ? { bannedTerms } : {}),
    ...(targetRegister !== undefined
      ? { targetRegister: targetRegister as ContextualParaphraseContent["targetRegister"] }
      : {}),
    ...(audience !== undefined ? { audience } : {}),
    constraintLabel,
    referenceParaphrases,
    ...(topicHint !== undefined ? { topicHint } : {}),
  };
}

const DICTATION_WAVEFORM_BARS = 40;

/** Deterministic decorative envelope (0..1), seeded from a hash of the
 *  reference text (so two equal-length texts get different envelopes) — the
 *  same draft always renders the same bars. Real amplitude envelopes are out
 *  of scope (decorative — see roadmap "smaller items"). */
function placeholderWaveform(seedText: string): number[] {
  const bars: number[] = [];
  let h = 0;
  for (let i = 0; i < seedText.length; i++) h = (h * 31 + seedText.charCodeAt(i)) >>> 0;
  for (let i = 0; i < DICTATION_WAVEFORM_BARS; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    bars.push(0.2 + ((h % 1000) / 1000) * 0.8); // 0.2..1.0
  }
  return bars;
}

export function parseGeneratedDictationDraft(
  input: unknown,
  spec: GenerationSpec,
  ordinal: number,
): DictationContent {
  const ctx = "dictation draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }
  const title = requireString(input, "title", ctx);
  const blurb = optionalString(input, "blurb", ctx);
  const referenceText = requireString(input, "referenceText", ctx);
  const sentences = requireStringArray(input, "sentences", ctx);
  const domain = optionalString(input, "domain", ctx);
  const register = optionalString(input, "register", ctx);
  const tested = requireStringArray(input, "tested", ctx);
  const durationSecRaw = input["durationSec"];

  if (sentences.length === 0) {
    throw new Error(`${ctx}: invalid sentences: must be a non-empty array`);
  }
  // Sentences must reconstitute the reference text (whitespace-normalized) so
  // the per-sentence display segmentation can't drift from the grading target.
  const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
  if (norm(sentences.join(" ")) !== norm(referenceText)) {
    throw new Error(
      `${ctx}: invalid sentences: joined sentences must equal referenceText`,
    );
  }
  if (tested.length === 0) {
    throw new Error(`${ctx}: invalid tested: must be a non-empty array`);
  }
  if (typeof durationSecRaw !== "number" || !Number.isFinite(durationSecRaw) || durationSecRaw <= 0) {
    throw new Error(
      `${ctx}: invalid durationSec: must be a positive number, got ${JSON.stringify(durationSecRaw)}`,
    );
  }

  // Voice/accent assigned by code (rotated per draft), never by the model.
  const pool = dictationVoicePoolFor(spec.language, spec.cefrLevel);
  if (pool.length === 0) {
    throw new Error(`${ctx}: no dictation voice pool configured for ${spec.language}`);
  }
  const voice = pool[dictationVoiceIndex(spec.batchSeed, ordinal, pool.length)];

  return {
    type: ExerciseType.DICTATION,
    title,
    ...(blurb !== undefined ? { blurb } : {}),
    referenceText,
    sentences,
    accent: voice.accent,
    voiceId: voice.voiceId,
    languageCode: voice.languageCode,
    ...(domain !== undefined ? { domain } : {}),
    ...(register !== undefined ? { register } : {}),
    tested,
    durationSec: durationSecRaw,
    waveform: placeholderWaveform(referenceText),
  };
}

/** Parses the requiredElements array from a free-writing tool input. */
function parseRequiredElements(
  raw: Record<string, unknown>,
  ctx: string,
): FreeWritingRequiredElement[] {
  let v = raw["requiredElements"];
  // Tool-use sometimes delivers this as a JSON-ENCODED STRING rather than an
  // array — observed in prod on 2026-09-06 (claude-sonnet-4-6), where drafts
  // whose `detail` carried German typographic quotes („ ") arrived as
  // `"[{\"id\": …}]"`. The model appears to dodge nested-quote escaping by
  // stringifying the whole value. Every such draft was discarded after being
  // paid for — ~44% of all free-writing drafts — so parse it here rather than
  // throw away a response that is correct apart from one layer of encoding.
  // A string that does not parse, or parses to something other than a
  // non-empty array, still falls through to the check below.
  if (typeof v === "string") {
    try {
      v = JSON.parse(v) as unknown;
    } catch {
      // leave `v` as the string; the array check below rejects it
    }
  }
  if (!Array.isArray(v) || v.length === 0) {
    // Name what actually arrived: the old message said only "must be a
    // non-empty array", which reads as an empty array when the real value was
    // a string, and that misreading survived into `generation_jobs.error_message`.
    throw new Error(
      `${ctx}: invalid requiredElements: must be a non-empty array (got ${
        Array.isArray(v) ? "an empty array" : typeof v
      })`,
    );
  }
  if (v.length < REQUIRED_ELEMENTS_MIN || v.length > REQUIRED_ELEMENTS_MAX) {
    throw new Error(
      `${ctx}: invalid requiredElements: must have ${REQUIRED_ELEMENTS_MIN}\u2013${REQUIRED_ELEMENTS_MAX} entries (got ${v.length})`,
    );
  }
  return v.map((el, i): FreeWritingRequiredElement => {
    if (!isObject(el)) {
      throw new Error(`${ctx}: invalid requiredElements[${i}]: must be an object`);
    }
    const id = requireString(el, "id", `${ctx}.requiredElements[${i}]`);
    const label = requireString(el, "label", `${ctx}.requiredElements[${i}]`);
    const detail = optionalString(el, "detail", `${ctx}.requiredElements[${i}]`);
    return { id, label, ...(detail !== undefined ? { detail } : {}) };
  });
}

export function parseGeneratedFreeWritingDraft(
  input: unknown,
  spec: GenerationSpec,
): FreeWritingContent {
  const ctx = "free_writing draft";
  if (!isObject(input)) {
    throw new Error(`${ctx}: must be an object, got ${typeof input}`);
  }
  const register = spec.grammarPoint.freeWriting?.register;
  if (!register) {
    throw new Error(`${ctx}: topic entry ${spec.grammarPoint.key} has no freeWriting.register`);
  }
  const band = freeWritingLengthFor(spec.cefrLevel);

  const instructions = requireString(input, "instructions", ctx);
  const title = requireString(input, "title", ctx);
  const task = requireString(input, "task", ctx);
  const domain = requireString(input, "domain", ctx);
  const requiredElements = parseRequiredElements(input, ctx);
  const topicHint = optionalString(input, "topicHint", ctx);

  return {
    type: ExerciseType.FREE_WRITING,
    instructions,
    title,
    task,
    domain,
    register,
    minWords: band.minWords,
    maxWords: band.maxWords,
    suggestedMinutes: band.suggestedMinutes,
    requiredElements,
    ...(topicHint !== undefined ? { topicHint } : {}),
  };
}

// ---------------------------------------------------------------------------
// Deterministic ID derivation
// ---------------------------------------------------------------------------

/**
 * Stable UUID for a draft. The hash inputs cover every dimension that defines
 * the draft's place in the pool: language, level, type, grammar point, batch
 * seed, and ordinal. Re-running the same `GenerationSpec` produces the same
 * IDs ordinal-by-ordinal — the property the CLI's `INSERT ... ON CONFLICT DO
 * NOTHING` relies on for safe re-runs (Requirement 3.3).
 *
 * Bump `spec.batchSeed` to add fresh drafts to a cell that's already filled.
 */
export function exerciseDraftId(spec: GenerationSpec, ordinal: number): string {
  return deterministicUuid(
    [
      spec.language,
      spec.cefrLevel,
      spec.exerciseType,
      spec.grammarPoint.key,
      spec.batchSeed,
      String(ordinal),
    ].join("|"),
  );
}

// ---------------------------------------------------------------------------
// Token-usage extraction
// ---------------------------------------------------------------------------

/** Reads `response.usage` and falls back to 0 for any unset cache field. */
function readUsage(response: Anthropic.Message): ClaudeUsageBreakdown {
  const u = response.usage;
  return {
    inputTokens: u.input_tokens ?? 0,
    cacheCreationInputTokens: u.cache_creation_input_tokens ?? 0,
    cacheReadInputTokens: u.cache_read_input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
  };
}

// ---------------------------------------------------------------------------
// generateOneDraft — single-ordinal Claude call. Stateless across ordinals so
// callers (sequential generateBatch + the parallel generator-pool in
// packages/db/src/generation/generator-pool.ts) can fan it out freely. The
// `inBatchDuplicate` flag is left `false` here — only the caller, which sees
// the whole batch in ordinal order, can populate it. Use
// `populateInBatchDuplicates` after collecting all results.
// ---------------------------------------------------------------------------

export type GenerateOneDraftResult =
  | { kind: "draft"; draft: ExerciseDraft; usage: ClaudeUsageBreakdown }
  | {
      kind: "malformed";
      malformed: MalformedDraft;
      usage: ClaudeUsageBreakdown;
    };

export async function generateOneDraft(
  client: Anthropic,
  spec: GenerationSpec,
  ordinal: number,
  signal?: AbortSignal,
): Promise<GenerateOneDraftResult> {
  const promptInputs: GenerationPromptInputs = {
    language: spec.language,
    cefrLevel: spec.cefrLevel,
    exerciseType: spec.exerciseType,
    grammarPoint: spec.grammarPoint,
    priorPoolSurfaces: spec.priorPoolSurfaces,
    levelScopePoints: spec.levelScopePoints,
  };

  // Empty `recentStems` — intra-batch diversity feedback was dropped when the
  // per-ordinal loop became parallelizable. Hard dedup is still enforced
  // downstream: `populateInBatchDuplicates` flags within-batch collisions,
  // `exercises_dedup_idx` rejects cross-batch collisions at INSERT time, and
  // `runRetryGeneration` (sequential, sees prior drafts via dedup-index
  // collision) handles retries.
  //
  // `systemPromptOverride` (eval-harness only) is used verbatim when present,
  // bypassing the Langfuse fetch + in-repo fallback in
  // `buildGenerationSystemPrompt`. Production never sets it, so the no-override
  // path is byte-identical to before.
  const isDictation = spec.exerciseType === ExerciseType.DICTATION;
  const isFreeWriting = spec.exerciseType === ExerciseType.FREE_WRITING;
  const phraseTarget = spec.phraseTargets?.[ordinal] ?? null;

  // A phrases cell never emits a draft without its phrase: an ordinal with no
  // seed is malformed before any tokens are spent.
  if (isPhraseTranslationCell(spec.grammarPoint, spec.exerciseType) && !phraseTarget) {
    return {
      kind: "malformed",
      malformed: {
        ordinal,
        errorMessage: `Draft ordinal=${ordinal} malformed: phrases cell has no phrase seed for this ordinal`,
        errorKind: "other",
      },
      usage: ZERO_USAGE,
    };
  }

  const systemText =
    spec.systemPromptOverride ??
    (isDictation
      ? await buildDictationGenerationSystemPrompt(promptInputs)
      : isFreeWriting
        ? await buildFreeWritingGenerationSystemPrompt(promptInputs)
        : await buildGenerationSystemPrompt(promptInputs, []));

  const userText = isDictation
    ? // Per-draft topic steering (resolveTopicDomain) does not apply to dictation —
      // this builder uses the cell-wide spec.topicDomain directly.
      buildDictationGenerationUserPrompt(promptInputs, ordinal, spec.topicDomain, spec.batchSeed, spec.seedWords?.[ordinal] ?? null)
    : isFreeWriting
      ? // Per-draft topic steering (resolveTopicDomain) does not apply to free_writing —
        // this builder does not take a topic domain at all (topic comes from the cell-wide spec elsewhere).
        buildFreeWritingGenerationUserPrompt(promptInputs, ordinal)
      : buildGenerationUserPrompt(
          promptInputs,
          ordinal,
          resolveTopicDomain(spec, ordinal),
          spec.seedWords?.[ordinal] ?? null,
          spec.coverageTargets,
          phraseTarget,
        );

  const tool = generationToolFor(spec);

  // Infrastructure-level failures (network, rate-limit, auth) propagate
  // — they're not per-ordinal data quality issues. Only the parse path
  // below is loss-tolerant.
  const model = spec.modelOverride ?? GENERATION_MODEL;
  const shaped = shapeToolRequest(model, {
    tool,
    thinking: "off",
    temperature: GENERATION_TEMPERATURE,
    effort: spec.effort,
  });
  const response = await client.messages.create(
    applyShaped({
      model,
      max_tokens: GENERATION_MAX_TOKENS,
      system: [
        {
          type: "text" as const,
          text: systemText,
          cache_control: { type: "ephemeral" as const },
        },
      ],
      messages: [{ role: "user" as const, content: userText }],
    }, shaped),
    { signal },
  );

  // Token usage is paid whether the parse succeeds or not — return it on
  // both branches so per-ordinal failures are still accounted for in cost
  // reporting.
  const usage = readUsage(response);

  let content: ExerciseContent;
  try {
    const input = extractToolUse(response, tool.name, { label: "Generator" });
    content = isDictation
      ? parseGeneratedDictationDraft(input, spec, ordinal)
      : isFreeWriting
        ? parseGeneratedFreeWritingDraft(input, spec)
        : parseToolInput(input, spec, ordinal);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      kind: "malformed",
      malformed: {
        ordinal,
        errorMessage: `Draft ordinal=${ordinal} malformed: ${message}`,
        errorKind: modelErrorKind(err),
      },
      usage,
    };
  }

  return {
    kind: "draft",
    draft: {
      id: exerciseDraftId(spec, ordinal),
      contentJson: content,
      metadata: {
        grammarPointKey: spec.grammarPoint.key,
        topicDomain: spec.topicDomain,
        modelId: model,
        inputTokens:
          usage.inputTokens +
          usage.cacheCreationInputTokens +
          usage.cacheReadInputTokens,
        outputTokens: usage.outputTokens,
        cacheCreationInputTokens: usage.cacheCreationInputTokens,
        cacheReadInputTokens: usage.cacheReadInputTokens,
        inBatchDuplicate: false,
      },
    },
    usage,
  };
}

/**
 * Walks drafts in ordinal order, setting `inBatchDuplicate = true` on every
 * occurrence after the first whose canonical surface matches an earlier draft
 * in the array. Mutates in place. Caller responsibility: pass drafts in
 * ordinal order so the marking is deterministic across serial and parallel
 * generation paths.
 */
export function populateInBatchDuplicates(drafts: ExerciseDraft[]): void {
  const seen = new Set<string>();
  for (const draft of drafts) {
    const surface = canonicalSurface(draft.contentJson);
    if (seen.has(surface)) {
      draft.metadata.inBatchDuplicate = true;
    } else {
      seen.add(surface);
    }
  }
}

// ---------------------------------------------------------------------------
// generateBatch — sequential wrapper. The parallel path lives in
// `packages/db/src/generation/generator-pool.ts` (calls `generateOneDraft`
// directly). This wrapper is kept for `runRetryGeneration` (count=1) and any
// other caller that wants serial semantics with no concurrency concerns.
// ---------------------------------------------------------------------------

export async function generateBatch(
  client: Anthropic,
  spec: GenerationSpec,
  signal?: AbortSignal,
): Promise<GenerateBatchResult> {
  // Top-of-function guards. The CLI rejects EN at argument-parse time; the
  // guard here exists so a caller that bypassed the CLI (e.g. an SDK consumer
  // in a future phase) can't sneak past resolved decision #4. The cast through
  // `Language` is needed because `spec.language` is statically typed as
  // `Exclude<Language, Language.EN>` — TS would otherwise reject the
  // comparison as tautologically false, but we want the runtime check.
  if ((spec.language as Language) === Language.EN) {
    throw new Error(
      "language EN is not a learning language for generation (resolved decision #4)",
    );
  }
  if (!(spec.exerciseType in TOOL_NAME_BY_TYPE)) {
    throw new Error(`Unsupported exerciseType: ${spec.exerciseType}`);
  }

  let tokenUsage: ClaudeUsageBreakdown = ZERO_USAGE;
  const drafts: ExerciseDraft[] = [];
  const malformedDrafts: MalformedDraft[] = [];

  for (let ordinal = 0; ordinal < spec.count; ordinal++) {
    const result = await generateOneDraft(client, spec, ordinal, signal);
    tokenUsage = addUsage(tokenUsage, result.usage);
    if (result.kind === "draft") {
      drafts.push(result.draft);
    } else {
      malformedDrafts.push(result.malformed);
    }
  }

  populateInBatchDuplicates(drafts);
  return { drafts, tokenUsage, malformedDrafts };
}

// Dispatches to the matching parser. Exported via the function level only —
// not re-exported through the package barrel, since callers should use the
// per-type parsers directly when they know the type at compile time.
function parseToolInput(
  input: unknown,
  spec: GenerationSpec,
  ordinal: number,
): ExerciseContent {
  switch (spec.exerciseType) {
    case ExerciseType.CLOZE:
      return parseGeneratedClozeDraft(input, spec);
    case ExerciseType.TRANSLATION:
      return parseGeneratedTranslationDraft(input, spec, ordinal);
    case ExerciseType.VOCAB_RECALL:
      return parseGeneratedVocabRecallDraft(input, spec);
    case ExerciseType.SENTENCE_CONSTRUCTION:
      return parseGeneratedSentenceConstructionDraft(input, spec);
    case ExerciseType.CONJUGATION:
      return parseGeneratedConjugationDraft(input, spec);
    case ExerciseType.CONTEXTUAL_PARAPHRASE:
      return parseGeneratedContextualParaphraseDraft(input, spec);
    case ExerciseType.DICTATION:
      // Unreachable: generateOneDraft routes dictation to parseGeneratedDictationDraft
      // (which needs the ordinal) before reaching parseToolInput. Kept defensive.
      throw new Error(
        "Dictation exercises are parsed via parseGeneratedDictationDraft, not parseToolInput.",
      );
    case ExerciseType.FREE_WRITING:
      // Unreachable: generateOneDraft routes free_writing to
      // parseGeneratedFreeWritingDraft before reaching parseToolInput. Defensive.
      throw new Error(
        "Free-writing exercises are parsed via parseGeneratedFreeWritingDraft, not parseToolInput.",
      );
    default: {
      const _exhaustive: never = spec.exerciseType;
      throw new Error(
        `parseToolInput: unsupported exerciseType for generation: ${_exhaustive as string}`,
      );
    }
  }
}
