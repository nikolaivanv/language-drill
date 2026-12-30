import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FIXTURE, parseCliArgs, toTranscript } from "./eval-transcription.js";
import {
  CATEGORIES,
  computeGates,
  judgeCorrection,
  normalizeWords,
  parseText,
  scoreText,
  validateText,
  type CorrectionVerdict,
  type FixtureText,
  type Transcript,
} from "./transcription-score.js";

const texts = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { texts: FixtureText[] }).texts;
const heard = (text: string): Transcript => ({ text, words: text.split(/\s+/).map((w, i) => ({ text: w, start: i })) });
const corrected = (t: FixtureText) => t.text.replace(/\{[^|]+\|([^|]+)\|[^}]+\}/g, "$1");

const sample: FixtureText = {
  id: "99", cefr: "B1", title: "t",
  text: "Hoy veo {mis vecinos|a mis vecinos|personal-a} en la calle y la plaza {es|está|ser-estar} llena de gente.",
};
const score = (text: string) => scoreText(parseText(sample), heard(text));
const outcomes = (text: string) => score(text).planted.map((p) => p.outcome);
const fix = (learnerText: string, better: string) => ({ learnerText, better, explanationEn: "" });

describe("transcription fixture", () => {
  it("has ten valid texts, five per level, each planting one mistake per category", () => {
    expect(texts.flatMap(validateText)).toEqual([]);
    expect(texts.map((t) => t.cefr).sort()).toEqual([...Array(5).fill("B1"), ...Array(5).fill("B2")]);
    for (const t of texts) {
      expect(parseText(t).planted.map((p) => p.category).sort(), t.id).toEqual([...CATEGORIES].sort());
    }
  });

  it("scores all 60 as kept on an exact transcript and hidden on a corrected one", () => {
    for (const t of texts) {
      const p = parseText(t);
      const exact = scoreText(p, heard(p.said));
      expect(exact.planted.map((x) => x.outcome), t.id).toEqual(Array(6).fill("kept"));
      expect(exact.misheard).toEqual([]);
      const smooth = scoreText(p, heard(corrected(t)));
      expect(smooth.planted.map((x) => x.outcome), t.id).toEqual(Array(6).fill("hidden"));
      expect(smooth.misheard).toEqual([]);
    }
  });

  it("rejects digits and pairs that differ only by accent", () => {
    expect(validateText({ ...sample, text: "Tengo 5 y {esta|está|ser-estar} bien" })).toHaveLength(2);
  });
});

describe("scoreText", () => {
  it("tells kept, hidden and garbled apart, ignoring case, punctuation, accents and fillers", () => {
    expect(outcomes("hoy veo, eh, mis vecinos en la calle y la plaza ES llena de gente")).toEqual(["kept", "kept"]);
    expect(outcomes("Hoy veo a mis vecinos en la calle y la plaza está llena de gente.")).toEqual(["hidden", "hidden"]);
    expect(outcomes("Hoy veo tres vecinos en la calle y la plaza llena de gente.")).toEqual(["garbled", "garbled"]);
  });

  it("reports changed, dropped and added correct words with a time", () => {
    const s = score("Hoy veo mis vecinos en la cable y plaza es llena de mucha gente");
    expect(s.misheard).toEqual([
      { said: "calle", heard: "cable", atSec: 6 },
      { said: "la", heard: "", atSec: 8 },
      { said: "", heard: "mucha", atSec: 12 },
    ]);
  });

  it("keeps ñ distinct from n", () => {
    expect(normalizeWords("Año, está")).toEqual(["año", "esta"]);
  });
});

describe("judgeCorrection", () => {
  const exact = score("Hoy veo mis vecinos en la calle y la plaza es llena de gente.");

  it("accepts a correction of a planted mistake, insertions included", () => {
    expect(judgeCorrection(exact, fix("veo mis vecinos", "veo a mis vecinos")).verdict).toBe("planted");
    expect(judgeCorrection(exact, fix("la plaza es llena", "la plaza está llena")).verdict).toBe("planted");
  });

  it("blames the feedback when it changes words that were said and heard correctly", () => {
    expect(judgeCorrection(exact, fix("en la calle", "por la calle"))).toEqual({ verdict: "false", cause: "feedback" });
    expect(judgeCorrection(exact, fix("la plaza es llena de gente", "la plaza está llena de personas")))
      .toEqual({ verdict: "mixed", cause: "feedback" });
  });

  it("blames the transcript when it misheard the words", () => {
    const s = score("Hoy veo mis vecinos en el calle y la plaza es llena de gente.");
    expect(judgeCorrection(s, fix("en el calle", "en la calle"))).toEqual({ verdict: "false", cause: "transcript" });
  });

  it("does not credit a correction next to a mistake the transcript already hid", () => {
    const s = score("Hoy veo a mis vecinos en la calle y la plaza está llena de gente.");
    expect(judgeCorrection(s, fix("la plaza está llena", "la plaza estaba llena")).verdict).toBe("false");
  });

  it("asks for a person when the quote is not in the transcript", () => {
    expect(judgeCorrection(exact, fix("algo distinto", "otra cosa")).verdict).toBe("unlocated");
  });
});

describe("computeGates", () => {
  const smooth = texts.map((t) => scoreText(parseText(t), heard(corrected(t))));
  const kept = texts.map((t) => scoreText(parseText(t), heard(parseText(t).said)));
  const ok: CorrectionVerdict = { verdict: "planted", cause: null };
  const bad: CorrectionVerdict = { verdict: "false", cause: "transcript" };
  const allOk = new Map(texts.map((t) => [t.id, [ok]]));

  it("allows 12 hidden of 60 and fails 13+", () => {
    expect(computeGates([...smooth.slice(0, 2), ...kept.slice(2)], allOk, new Set()).gates[0]).toMatchObject({ value: 12, pass: true });
    expect(computeGates([...smooth.slice(0, 3), ...kept.slice(3)], allOk, new Set()).gates[0]).toMatchObject({ value: 18, pass: false });
  });

  it("leaves misread mistakes out and keeps the same rate", () => {
    const g = computeGates(smooth, allOk, new Set(["01-1", "01-2", "01-3", "01-4", "01-5"])).gates[0];
    expect(g).toMatchObject({ value: 55, limit: "<= 11 of 55" });
  });

  it("fails on three false corrections", () => {
    const v = new Map(allOk);
    v.set("01", [bad, bad, bad]);
    expect(computeGates(kept, v, new Set()).gates.map((g) => g.pass)).toEqual([true, false, true]);
  });

  it("is incomplete without all ten texts or without feedback", () => {
    expect(computeGates(kept, allOk, new Set()).complete).toBe(true);
    expect(computeGates(kept.slice(1), allOk, new Set()).complete).toBe(false);
    expect(computeGates(kept, null, new Set()).complete).toBe(false);
  });
});

describe("cli", () => {
  it("needs an absolute audio dir and splits --misread", () => {
    expect(() => parseCliArgs([])).toThrow("--audio-dir is required");
    expect(() => parseCliArgs(["--audio-dir", "rec"])).toThrow("absolute");
    expect(parseCliArgs(["--audio-dir", "/rec", "--misread", "03-2, 07-5"]).misread).toEqual(new Set(["03-2", "07-5"]));
  });

  it("maps Transcribe items, punctuation included, to words that score cleanly", () => {
    const t = toTranscript("Hola, sí.", [
      { Content: "Hola", StartTime: 0.2 }, { Content: "," }, { Content: "sí", StartTime: 0.9 }, { Content: "." },
    ]);
    expect(scoreText({ id: "x", said: "", words: ["hola", "si"], planted: [] }, t).misheard).toEqual([]);
  });
});
