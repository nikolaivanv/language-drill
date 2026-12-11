/**
 * Tests for attribution prompt wiring (Tasks A2 + A3).
 * Minimal translation fixture copied from evaluate.test.ts.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { buildUserPrompt, EVALUATION_SYSTEM_PROMPT, EVALUATION_SYSTEM_PROMPT_VERSION } from "./prompts.js";
import { ExerciseType, Language, CefrLevel } from "@language-drill/shared";
import type { TranslationContent, ClozeContent, VocabRecallContent } from "@language-drill/shared";

// Minimal TRANSLATION fixture — matches the shape used in evaluate.test.ts.
const translationContent: TranslationContent = {
  type: ExerciseType.TRANSLATION,
  instructions: "Translate the following sentence.",
  sourceText: "The cat is on the table.",
  sourceLanguage: Language.EN,
  targetLanguage: Language.ES,
  referenceTranslation: "El gato esta en la mesa.",
};

describe("attribution prompt wiring", () => {
  const exercise = translationContent as any;

  it("system prompt instructs per-error grammarPointKey attribution", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/grammarPointKey/);
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/in scope/i);
  });

  it("version is bumped to today", () => {
    expect(EVALUATION_SYSTEM_PROMPT_VERSION).toBe("evaluate@2026-12-11");
  });

  // 2026-09-22 — a cloze meaning verdict must be made on the sentence with the
  // answer substituted in. From a learner report where `No la limpies` was
  // marked wrong because the evaluator judged it against the stem's
  // continuation without ever assembling the sentence, losing the instrument
  // phrase that makes it coherent.
  it("requires substituting the answer into the blank before judging meaning", () => {
    const prompt = EVALUATION_SYSTEM_PROMPT;
    expect(prompt).toContain("Substitute before you judge meaning");
    // The verdict must be about the assembled sentence, not the bare answer.
    expect(prompt).toMatch(/judge THAT sentence/);
    expect(prompt).toContain("never about the answer read on its own");
    // Sits with the morpheme-level check it mirrors.
    expect(prompt.indexOf("Substitute before you judge meaning")).toBeGreaterThan(
      prompt.indexOf("Verify before you score"),
    );
  });

  it("requires morpheme-level verification before declaring an answer correct", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/morpheme by morpheme/i);
  });

  it("forbids reciting suffix paradigms in feedback", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/never recite/i);
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/paradigm/i);
  });

  it("forbids guessing learner intent from accidental real words", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toMatch(/presumed intent|do not assume the learner meant/i);
  });

  it("appends a Grammar points in scope block when keys are provided", () => {
    const out = buildUserPrompt(exercise, "answer", "TR" as any, "A1" as any, undefined, [
      { key: "tr-a1-vowel-harmony", name: "Vowel harmony" },
      { key: "tr-a1-locative", name: "Locative case" },
    ]);
    expect(out).toMatch(/Grammar points in scope/);
    expect(out).toMatch(/tr-a1-vowel-harmony — Vowel harmony/);
    expect(out).toMatch(/tr-a1-locative — Locative case/);
  });

  it("omits the scope block when no keys are provided", () => {
    const out = buildUserPrompt(exercise, "answer", "TR" as any, "A1" as any);
    expect(out).not.toMatch(/Grammar points in scope/);
  });
});

describe("anti-anchoring blocks", () => {
  const cloze: ClozeContent = {
    type: ExerciseType.CLOZE,
    instructions: "Fill in the blank.",
    sentence: "El portero no ___ entrar al edificio sin identificación.",
    correctAnswer: "dejó",
  };
  const vocab: VocabRecallContent = {
    type: ExerciseType.VOCAB_RECALL,
    instructions: "Recall the word.",
    prompt: "the person who guards a door",
    expectedWord: "portero",
    hints: ["works at an entrance"],
    exampleSentence: "El ___ abrió la puerta.",
  };

  it("cloze prompt states what the learner saw and forbids inventing context", () => {
    const out = buildUserPrompt(cloze as any, "deja", "ES" as any, "B1" as any);
    expect(out).toContain("Judge the user's answer as a response to what they actually saw");
    expect(out).toContain('both the present "deja"');
    expect(out).toMatch(/Do NOT invent unstated context/);
  });

  it("vocab_recall prompt judges a valid synonym on the visible prompt, not the reference", () => {
    const out = buildUserPrompt(vocab as any, "guardia", "ES" as any, "B1" as any);
    expect(out).toContain("judge it on whether it satisfies what the learner saw");
  });
});

// Cloze `options` are an opt-in scaffold in the UI — hidden behind a "show
// answer options" toggle, and revealing them is what sets the submit flag. The
// prompt must not claim the learner saw a list they never opened, nor apply the
// "must be among the Options" narrowing to a free-production answer.
describe("cloze options visibility", () => {
  const clozeWithOptions: ClozeContent = {
    type: ExerciseType.CLOZE,
    instructions: "Fill in the blank.",
    sentence: "Yo siempre ___ en el baño antes de salir de casa.",
    correctAnswer: "me miro",
    options: ["me miro", "te miras", "se mira", "nos miramos"],
  };

  it("omits the option list entirely when the learner did not reveal it", () => {
    const out = buildUserPrompt(
      clozeWithOptions as any,
      "me ducho",
      "ES" as any,
      "B1" as any,
      undefined,
      undefined,
      { optionsRevealed: false },
    );
    expect(out).not.toContain("**Options:**");
    expect(out).not.toContain("te miras");
    // The over-accept guard from PR #612 must not fire — it is only legitimate
    // when the learner actually saw the options.
    expect(out).not.toContain("among the **Options**");
  });

  it("tells the evaluator not to fault the learner for an off-list answer when options were hidden", () => {
    const out = buildUserPrompt(
      clozeWithOptions as any,
      "me ducho",
      "ES" as any,
      "B1" as any,
      undefined,
      undefined,
      { optionsRevealed: false },
    );
    expect(out).toContain("was NOT shown any list of candidate options");
    expect(out).toMatch(/never tell the learner they should have picked from/i);
  });

  it("defaults to hidden when the caller says nothing (UI default is collapsed)", () => {
    const out = buildUserPrompt(clozeWithOptions as any, "me ducho", "ES" as any, "B1" as any);
    expect(out).not.toContain("**Options:**");
    expect(out).toContain("was NOT shown any list of candidate options");
  });

  it("renders the options and keeps the among-options guard once revealed", () => {
    const out = buildUserPrompt(
      clozeWithOptions as any,
      "me ducho",
      "ES" as any,
      "B1" as any,
      undefined,
      undefined,
      { optionsRevealed: true },
    );
    expect(out).toContain("**Options:** me miro, te miras, se mira, nos miramos");
    expect(out).toContain("among the **Options**");
    expect(out).not.toContain("was NOT shown any list of candidate options");
  });

  it("does not claim options exist for an optionless cloze, revealed or not", () => {
    const bare: ClozeContent = {
      type: ExerciseType.CLOZE,
      instructions: "Fill in the blank.",
      sentence: "El portero no ___ entrar.",
      correctAnswer: "dejó",
    };
    for (const optionsRevealed of [true, false]) {
      const out = buildUserPrompt(bare as any, "deja", "ES" as any, "B1" as any, undefined, undefined, {
        optionsRevealed,
      });
      expect(out).not.toContain("**Options:**");
      expect(out).not.toContain("among the **Options**");
    }
  });
});

// A cloze may carry `glossEn` — an English gloss of the sentence's meaning that
// the generator is told to add at A1/A2 as a disambiguation device, and that the
// UI shows the learner (apps/web/components/drill/cloze-prompt.tsx). It was
// rendered to NOBODY downstream, so the evaluator judged a person/tense/referent
// choice the gloss had already fixed, and #612's "any form the sentence licenses
// is correct" rule made that a full-credit answer.
describe("cloze meaning gloss", () => {
  const glossed: ClozeContent = {
    type: ExerciseType.CLOZE,
    instructions: "Fill in the blank with the correct form of the verb.",
    sentence: "No ___ comer la sopa sin sal.",
    correctAnswer: "puedo",
    glossEn: "I can't eat the soup without salt.",
  };

  it("renders the gloss and labels it as learner-visible", () => {
    const out = buildUserPrompt(glossed as any, "puedes", "ES" as any, "A1" as any);
    expect(out).toContain(
      "**Meaning (shown to the learner):** I can't eat the soup without salt.",
    );
  });

  it("names the Meaning line in the visibility clause and makes it binding", () => {
    const out = buildUserPrompt(glossed as any, "puedes", "ES" as any, "A1" as any);
    expect(out).toContain("the **Meaning** line");
    expect(out).toMatch(/contradicts the stated meaning is NOT correct/);
  });

  it("omits the Meaning line and its binding clause for an unglossed cloze", () => {
    const bare: ClozeContent = {
      type: ExerciseType.CLOZE,
      instructions: "Fill in the blank.",
      sentence: "El portero no ___ entrar.",
      correctAnswer: "dejó",
    };
    const out = buildUserPrompt(bare as any, "deja", "ES" as any, "B1" as any);
    expect(out).not.toContain("**Meaning");
    expect(out).not.toContain("contradicts the stated meaning");
  });

  it("treats an empty-string gloss as absent", () => {
    const out = buildUserPrompt(
      { ...glossed, glossEn: "" } as any,
      "puedes",
      "ES" as any,
      "A1" as any,
    );
    expect(out).not.toContain("**Meaning");
  });

  it("keeps the #612 tense-licensing example for an unglossed cloze", () => {
    const bare: ClozeContent = {
      type: ExerciseType.CLOZE,
      instructions: "Fill in the blank.",
      sentence: "El portero no ___ entrar al edificio sin identificación.",
      correctAnswer: "dejó",
    };
    const out = buildUserPrompt(bare as any, "deja", "ES" as any, "B1" as any);
    expect(out).toContain('both the present "deja"');
  });
});

describe("vocab_recall citation-form rule (evaluate@2026-10-17a)", () => {
  const verb: VocabRecallContent = {
    type: ExerciseType.VOCAB_RECALL,
    instructions: "Recall the word.",
    prompt: "to remember something or someone",
    expectedWord: "acordarse de",
    hints: [],
    exampleSentence: "No puedo ___ su nombre.",
  };

  it("states the citation-form rule when there is no article requirement", () => {
    const out = buildUserPrompt(verb as any, "acordarse", "ES" as any, "B1" as any);
    expect(out).toContain("CITATION FORM");
    expect(out).toContain("score 0.8");
    expect(out).toContain("A valid synonym is held to the same citation-form rule.");
    expect(out).toMatch(/listed in \*\*Acceptable Answers\*\* is fully correct/);
  });

  it("omits the citation-form rule for an article-bearing noun", () => {
    const noun = { ...verb, expectedWord: "espalda", articleForm: "la espalda" };
    expect(buildUserPrompt(noun as any, "espalda", "ES" as any, "A2" as any)).not.toContain("CITATION FORM");
  });

  it("pins the evaluator version", () => {
    expect(EVALUATION_SYSTEM_PROMPT_VERSION).toBe("evaluate@2026-12-11");
  });
});

describe("corrected-answer rule (evaluate@2026-11-08)", () => {
  it("asks for the full corrected answer and a rewrite on a task miss", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain("**Corrected Answer**");
    expect(EVALUATION_SYSTEM_PROMPT).toContain("never echo an answer you scored down unchanged");
    expect(EVALUATION_SYSTEM_PROMPT).toContain("For a cloze, give only the corrected word(s) for the blank");
  });
});

describe("TR possessor agreement (evaluate@2026-11-11)", () => {
  it("accepts 3sg -(s)I after an overt plural genitive", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain("**Possessor agreement.**");
    expect(EVALUATION_SYSTEM_PROMPT).toContain('"onların kapısı" = "their door"');
    expect(EVALUATION_SYSTEM_PROMPT).toContain("accept BOTH -(s)I and -lArI");
  });

  it("keeps -lArI required when no possessor word is present", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain(
      'Only without an overt possessor does "their X" require -lArI',
    );
  });
});

describe("TR predicate plural agreement (evaluate@2026-11-21)", () => {
  it("makes 3pl -lAr optional when the plural subject is overt", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain("**Predicate plural agreement.**");
    expect(EVALUATION_SYSTEM_PROMPT).toContain(
      '"Onlar odayı temizlemiyor" and "Onlar odayı temizlemiyorlar" are both correct standard Turkish',
    );
    expect(EVALUATION_SYSTEM_PROMPT).toContain(
      "An overt plural subject does NOT force -lAr — it is what licenses dropping it.",
    );
  });

  it("keeps -lAr obligatory when the subject is dropped", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain(
      "The 3rd person plural marker -lAr on a PREDICATE is obligatory only when the plural subject is NOT expressed",
    );
  });

  it("keeps the unmarked predicate right for non-human plural subjects", () => {
    expect(EVALUATION_SYSTEM_PROMPT).toContain('"Kediler küçük", not "Kediler küçükler"');
  });

  it("lists -lAr among the optional elements in the translation prompt", () => {
    const prompt = buildUserPrompt(
      {
        type: ExerciseType.TRANSLATION,
        instructions: "Translate the sentence into Turkish.",
        sourceText: "They are not cleaning the room.",
        sourceLanguage: Language.EN,
        targetLanguage: Language.TR,
        referenceTranslation: "Onlar odayı temizlemiyorlar.",
      } satisfies TranslationContent,
      "Onlar odayı temizlemiyor.",
      Language.TR,
      CefrLevel.A1,
    );

    expect(prompt).toContain(
      "the Turkish 3rd person plural predicate suffix -lAr whenever the plural subject is overt",
    );
    // The pro-drop list must cover `onlar`, the pronoun this exercise supplies.
    expect(prompt).toContain("Turkish ben/sen/o/biz/siz/onlar");
  });
});

describe("phrase translations (evaluate@2026-12-11)", () => {
  const phraseContent: TranslationContent = {
    type: ExerciseType.TRANSLATION,
    instructions: "Translate the sentence into Spanish.",
    sourceText: "She played the lead role in the film.",
    sourceLanguage: Language.EN,
    targetLanguage: Language.ES,
    referenceTranslation: "Interpretó el papel principal en la película.",
    targetPhrase: {
      targetId: "11111111-1111-4111-8111-111111111111",
      phrase: "interpretar el papel principal",
      variants: ["hacer el papel principal"],
      avoid: ["jugar un papel principal", "actuar el papel principal"],
      englishSpan: "played the lead role",
    },
  };
  const prompt = buildUserPrompt(phraseContent, "Actuó como protagonista en la película.", Language.ES, CefrLevel.B1);

  it("names the target phrase, its variants, the avoid list and the English cue", () => {
    expect(prompt).toContain("## Target Phrase");
    expect(prompt).toContain("**Target phrase:** interpretar el papel principal");
    expect(prompt).toContain("**Accepted variants:** hacer el papel principal");
    expect(prompt).toContain("**Mis-collocations to watch for:** jugar un papel principal; actuar el papel principal");
    expect(prompt).toContain('**English cue:** "played the lead role"');
  });

  it("states the three phraseUse rules", () => {
    expect(prompt).toMatch(/`used`: the answer contains the target phrase or one of its accepted variants, in any inflection/);
    expect(prompt).toMatch(/`avoided`: the answer is a correct sentence that conveys the meaning WITHOUT the target phrase/);
    expect(prompt).toMatch(/score the sentence normally/);
    expect(prompt).toContain("Natural, and natives also say «interpretar el papel principal»");
    expect(prompt).toMatch(/`mis-collocated`: the answer uses an entry from the mis-collocation list, or another wrong collocate or calque/);
    expect(prompt).toMatch(/It IS an error — list it in `errors` and score it as one/);
  });

  it("counts the phrase's lexical core as used through article changes, insertions and restructuring", () => {
    expect(prompt).toContain("Judge `used` by the phrase's lexical core, not its exact surface string");
    expect(prompt).toMatch(/a changed or added determiner/);
    expect(prompt).toMatch(/adjectives, adverbs or other words inserted inside it/);
    expect(prompt).toMatch(/reordering/);
    expect(prompt).toMatch(/passive or relative-clause restructuring/);
    expect(prompt).toMatch(/a different noun phrase filling an open slot/);
  });

  it("renders a slot phrase whose stored reference uses a changed article and an inserted modifier", () => {
    const slot: TranslationContent = {
      ...phraseContent,
      sourceText: "He played a key role in the negotiations.",
      referenceTranslation: "Desempeñó un papel clave en las negociaciones.",
      targetPhrase: {
        targetId: "22222222-2222-4222-8222-222222222222",
        phrase: "desempeñar un papel",
        variants: ["interpretar un papel"],
        avoid: ["jugar un papel"],
        englishSpan: "played a key role",
      },
    };
    // Non-contiguous, article changed: the core `interpretar … papel` is present.
    const p = buildUserPrompt(slot, "Interpretó el papel más importante en las negociaciones.", Language.ES, CefrLevel.B1);
    expect(p).toContain("**Target phrase:** desempeñar un papel");
    expect(p).toContain("**Accepted variants:** interpretar un papel");
    expect(p).toContain("Judge `used` by the phrase's lexical core");
  });

  it("keeps correctedAnswer verbatim for an avoided answer", () => {
    expect(prompt).toMatch(/For `avoided`, the answer is correct: correctedAnswer repeats it verbatim/);
  });

  it("omits the variants line when there are none", () => {
    const p = buildUserPrompt(
      { ...phraseContent, targetPhrase: { ...phraseContent.targetPhrase!, variants: [], avoid: [] } },
      "x",
      Language.ES,
      CefrLevel.B1,
    );
    expect(p).not.toContain("**Accepted variants:**");
    expect(p).not.toContain("**Mis-collocations to watch for:**");
  });

  it("leaves a translation without targetPhrase byte-identical to the pre-phrases prompt", () => {
    const p = buildUserPrompt(translationContent, "El gato está en la mesa.", Language.ES, CefrLevel.A2);
    expect(p).not.toContain("Target Phrase");
    expect(p).not.toContain("phraseUse");
    // sha256 of the prompt captured before the phrases change.
    expect(createHash("sha256").update(p).digest("hex")).toBe(
      "02b267ae7393d67286422de654f287e6113d02d964b49fd712dc432c17fe7ad7",
    );
  });
});
