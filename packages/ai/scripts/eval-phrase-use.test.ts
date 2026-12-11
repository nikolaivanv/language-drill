import { readFileSync } from "node:fs";

import { ExerciseType, Language } from "@language-drill/shared";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_FIXTURE,
  buildPhraseExercise,
  parsePhraseUseFixture,
  summarizePhraseUseRun,
  type PhraseUseCaseResult,
} from "./eval-phrase-use.js";

const minimal = {
  phrases: {
    p: {
      targetId: "t-1",
      phrase: "desempeñar un papel",
      variants: ["interpretar un papel"],
      avoid: ["jugar un papel"],
      grammarPointKey: "es-b1-phrases-films-media",
    },
  },
  cases: [
    {
      id: "c1",
      phrase: "p",
      sourceText: "She played a role.",
      englishSpan: "played a role",
      referenceTranslation: "Desempeñó un papel.",
      acceptableAnswers: ["Interpretó un papel."],
      userAnswer: "Jugó un papel.",
      expectedPhraseUse: "mis-collocated",
    },
  ],
};

describe("parsePhraseUseFixture", () => {
  it("resolves each case's phrase reference into a full case", () => {
    const [c] = parsePhraseUseFixture(minimal);
    expect(c.id).toBe("c1");
    expect(c.phrase.phrase).toBe("desempeñar un papel");
    expect(c.phrase.grammarPointKey).toBe("es-b1-phrases-films-media");
    expect(c.expectedPhraseUse).toBe("mis-collocated");
    expect(c.acceptableAnswers).toEqual(["Interpretó un papel."]);
  });

  it("rejects an unknown phrase reference", () => {
    const bad = { ...minimal, cases: [{ ...minimal.cases[0], phrase: "nope" }] };
    expect(() => parsePhraseUseFixture(bad)).toThrow(/c1.*unknown phrase 'nope'/);
  });

  it("rejects an expectedPhraseUse outside the verdict set", () => {
    const bad = { ...minimal, cases: [{ ...minimal.cases[0], expectedPhraseUse: "partly" }] };
    expect(() => parsePhraseUseFixture(bad)).toThrow(/c1.*expectedPhraseUse/);
  });

  it("rejects an englishSpan that is not part of sourceText", () => {
    const bad = { ...minimal, cases: [{ ...minimal.cases[0], englishSpan: "acted a role" }] };
    expect(() => parsePhraseUseFixture(bad)).toThrow(/c1.*englishSpan/);
  });

  it("rejects duplicate case ids", () => {
    const bad = { ...minimal, cases: [minimal.cases[0], minimal.cases[0]] };
    expect(() => parsePhraseUseFixture(bad)).toThrow(/duplicate case id 'c1'/);
  });

  it("parses the committed fixture: ≥12 cases over 3 phrases, every verdict per phrase", () => {
    const cases = parsePhraseUseFixture(JSON.parse(readFileSync(DEFAULT_FIXTURE, "utf8")));
    expect(cases.length).toBeGreaterThanOrEqual(12);
    const byPhrase = new Map<string, Set<string>>();
    for (const c of cases) {
      const s = byPhrase.get(c.phrase.phrase) ?? new Set<string>();
      s.add(c.expectedPhraseUse);
      byPhrase.set(c.phrase.phrase, s);
    }
    expect(byPhrase.size).toBe(3);
    for (const verdicts of byPhrase.values()) {
      expect([...verdicts].sort()).toEqual(["avoided", "mis-collocated", "used"]);
    }
    // The avoid-list collocate sharing the target's object noun.
    expect(
      cases.some((c) => /jugó un papel/.test(c.userAnswer) && c.expectedPhraseUse === "mis-collocated"),
    ).toBe(true);
  });
});

describe("buildPhraseExercise", () => {
  it("builds an EN→ES translation carrying targetPhrase", () => {
    const [c] = parsePhraseUseFixture(minimal);
    const ex = buildPhraseExercise(c);
    expect(ex.type).toBe(ExerciseType.TRANSLATION);
    expect(ex.sourceLanguage).toBe(Language.EN);
    expect(ex.targetLanguage).toBe(Language.ES);
    expect(ex.sourceText).toBe("She played a role.");
    expect(ex.acceptableAnswers).toEqual(["Interpretó un papel."]);
    expect(ex.targetPhrase).toEqual({
      targetId: "t-1",
      phrase: "desempeñar un papel",
      variants: ["interpretar un papel"],
      avoid: ["jugar un papel"],
      englishSpan: "played a role",
    });
  });

  it("omits acceptableAnswers when the case lists none", () => {
    const [c] = parsePhraseUseFixture({ ...minimal, cases: [{ ...minimal.cases[0], acceptableAnswers: [] }] });
    expect(buildPhraseExercise(c)).not.toHaveProperty("acceptableAnswers");
  });
});

describe("summarizePhraseUseRun", () => {
  const ok: PhraseUseCaseResult = { id: "a", expected: "used", actual: "used", score: 0.9, match: true };
  it("passes only when every case matched", () => {
    expect(summarizePhraseUseRun([ok]).passed).toBe(true);
    const miss: PhraseUseCaseResult = { id: "b", expected: "mis-collocated", actual: "used", score: 1, match: false };
    const s = summarizePhraseUseRun([ok, miss]);
    expect(s.passed).toBe(false);
    expect(s.mismatches).toEqual(["b"]);
    expect(s.matched).toBe(1);
  });

  it("counts an errored case as a failure", () => {
    const err: PhraseUseCaseResult = { id: "c", expected: "used", actual: null, score: null, match: false, error: "boom" };
    const s = summarizePhraseUseRun([ok, err]);
    expect(s.passed).toBe(false);
    expect(s.mismatches).toEqual(["c"]);
  });

  it("does not pass an empty run", () => {
    expect(summarizePhraseUseRun([]).passed).toBe(false);
  });
});
