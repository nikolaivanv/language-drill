/**
 * Pure scoring for eval:transcription: parses the marked-up texts, aligns a
 * transcript with what the learner read, and says per planted mistake whether
 * the transcript kept it, hid it (wrote the correct form) or garbled it.
 *
 * Words are compared lowercased, without punctuation or accents: accents are
 * the transcriber's spelling, not something the learner said. The fixture must
 * therefore not plant a mistake that differs from its correction by an accent
 * alone (validateText rejects it).
 */

export const CATEGORIES = ["gender", "ser-estar", "verb-form", "subjunctive", "por-para", "personal-a"] as const;
export type Category = (typeof CATEGORIES)[number];

export type FixtureText = { id: string; cefr: "B1" | "B2"; title: string; text: string };

export type Planted = {
  /** `<text id>-<1-based position>`, e.g. `03-2`. */
  id: string;
  category: Category;
  said: string;
  correct: string;
  /** Word range [start, end) of the said form in `ParsedText.words`. */
  start: number;
  end: number;
};

export type ParsedText = {
  id: string;
  /** The text as the learner reads it, mistakes included. */
  said: string;
  words: string[];
  planted: Planted[];
};

export type TranscriptWord = { text: string; start: number | null };
export type Transcript = { text: string; words: TranscriptWord[] };

const MARKUP = /\{([^|{}]+)\|([^|{}]+)\|([^|{}]+)\}/g;

/** Hesitation sounds only: real words used as fillers ("este", "pues") are kept. */
const FILLERS = new Set(["eh", "ehh", "em", "ehm", "mm", "mmm", "hm", "hmm", "ah", "uh", "um"]);

export function normalizeWords(s: string): string[] {
  // Tilde (U+0303) is kept so ñ stays distinct from n.
  const folded = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u0302\u0304-\u036f]/g, "").normalize("NFC");
  return folded.match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function parseText(t: FixtureText): ParsedText {
  const planted: Planted[] = [];
  const words: string[] = [];
  let said = "";
  let last = 0;
  for (const m of t.text.matchAll(MARKUP)) {
    const before = t.text.slice(last, m.index);
    words.push(...normalizeWords(before));
    const start = words.length;
    words.push(...normalizeWords(m[1]!));
    planted.push({
      id: `${t.id}-${planted.length + 1}`,
      category: m[3] as Category,
      said: m[1]!,
      correct: m[2]!,
      start,
      end: words.length,
    });
    said += before + m[1]!;
    last = m.index + m[0].length;
  }
  words.push(...normalizeWords(t.text.slice(last)));
  said += t.text.slice(last);
  return { id: t.id, said, words, planted };
}

/** Authoring errors as messages; empty = valid. */
export function validateText(t: FixtureText): string[] {
  const errors: string[] = [];
  const p = parseText(t);
  if (/[{}|]/.test(p.said)) errors.push(`${t.id}: unbalanced markup`);
  if (/\d/.test(p.said)) errors.push(`${t.id}: contains a digit`);
  for (const m of p.planted) {
    if (!CATEGORIES.includes(m.category)) errors.push(`${m.id}: unknown category ${m.category}`);
    if (normalizeWords(m.said).join(" ") === normalizeWords(m.correct).join(" ")) {
      errors.push(`${m.id}: said and correct sound the same after normalising`);
    }
  }
  return errors;
}

/**
 * Word-level edit alignment. `refToHyp[i]` is the transcript word standing for
 * spoken word i (same or substituted), or null when it was dropped.
 */
export function alignWords(ref: string[], hyp: string[]): Array<number | null> {
  const n = ref.length;
  const m = hyp.length;
  // A substitution costs a little more than one gap but less than two, so a
  // changed word pairs with its replacement instead of becoming drop + insert.
  const SUB = 1.5;
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) cost[i]![0] = i;
  for (let j = 1; j <= m; j++) cost[0]![j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cost[i]![j] = Math.min(
        cost[i - 1]![j - 1]! + (ref[i - 1] === hyp[j - 1] ? 0 : SUB),
        cost[i - 1]![j]! + 1,
        cost[i]![j - 1]! + 1,
      );
    }
  }
  const refToHyp = new Array<number | null>(n).fill(null);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const same = ref[i - 1] === hyp[j - 1];
    if (cost[i]![j] === cost[i - 1]![j - 1]! + (same ? 0 : SUB)) {
      refToHyp[i - 1] = j - 1;
      i--;
      j--;
    } else if (cost[i]![j] === cost[i - 1]![j]! + 1) {
      i--;
    } else {
      j--;
    }
  }
  return refToHyp;
}

export type PlantedOutcome = "kept" | "hidden" | "garbled";
export type PlantedResult = Planted & {
  outcome: PlantedOutcome;
  heard: string;
  /** Transcript word range [hypStart, hypEnd) standing for the mistake. */
  hypStart: number;
  hypEnd: number;
  atSec: number | null;
};
export type Misheard = { said: string; heard: string; atSec: number | null };
export type TextScore = {
  id: string;
  planted: PlantedResult[];
  /** Correctly spoken words that the transcript changed, dropped or added to. */
  misheard: Misheard[];
  /** Normalised transcript words, and whether each one is what was said (planted mistakes excluded). */
  hyp: string[];
  hypFaithful: boolean[];
};

/** Splits transcript tokens into normalised words, keeping each word's start time. */
export function flattenTranscript(t: Transcript): Array<{ word: string; start: number | null }> {
  return t.words
    .flatMap((w) => normalizeWords(w.text).map((word) => ({ word, start: w.start })))
    .filter((w) => !FILLERS.has(w.word));
}

export function scoreText(parsed: ParsedText, transcript: Transcript): TextScore {
  const flat = flattenTranscript(transcript);
  const hyp = flat.map((w) => w.word);
  const ref = parsed.words;
  const map = alignWords(ref, hyp);
  const at = (j: number): number | null => flat[Math.min(j, flat.length - 1)]?.start ?? null;

  /** Transcript position just after the last aligned word before ref i. */
  const after = (i: number): number => {
    for (let k = i - 1; k >= 0; k--) if (map[k] !== null) return map[k]! + 1;
    return 0;
  };
  const before = (i: number): number => {
    for (let k = i; k < ref.length; k++) if (map[k] !== null) return map[k]!;
    return hyp.length;
  };

  const planted: PlantedResult[] = parsed.planted.map((p) => {
    const hypStart = after(p.start);
    const hypEnd = Math.max(hypStart, before(p.end));
    const heard = hyp.slice(hypStart, hypEnd).join(" ");
    const outcome: PlantedOutcome =
      heard === normalizeWords(p.said).join(" ")
        ? "kept"
        : heard === normalizeWords(p.correct).join(" ")
          ? "hidden"
          : "garbled";
    return { ...p, outcome, heard, hypStart, hypEnd, atSec: at(hypStart) };
  });

  const inPlantedRef = (i: number) => parsed.planted.some((p) => i >= p.start && i < p.end);
  const inPlantedHyp = (j: number) => planted.some((p) => j >= p.hypStart && j < p.hypEnd);
  const misheard: Misheard[] = [];
  const hypFaithful = new Array<boolean>(hyp.length).fill(false);
  const used = new Set<number>();
  ref.forEach((word, i) => {
    const j = map[i] ?? null;
    if (j !== null) used.add(j);
    if (inPlantedRef(i)) return;
    if (j === null) misheard.push({ said: word, heard: "", atSec: at(after(i)) });
    else if (hyp[j] === word) hypFaithful[j] = true;
    else misheard.push({ said: word, heard: hyp[j]!, atSec: at(j) });
  });
  hyp.forEach((word, j) => {
    if (!used.has(j) && !inPlantedHyp(j)) misheard.push({ said: "", heard: word, atSec: at(j) });
  });
  return { id: parsed.id, planted, misheard, hyp, hypFaithful };
}

export type Correction = { learnerText: string; better: string; explanationEn: string };
export type CorrectionVerdict = {
  /**
   * planted: every change touches a planted mistake.
   * mixed: a planted mistake plus a change to something said correctly.
   * false: only changes to things said correctly.
   * unlocated: the quoted words are not in the transcript, so a person must judge.
   */
  verdict: "planted" | "mixed" | "false" | "unlocated";
  /** For mixed/false: did the transcript mishear those words, or did the feedback flag correct ones? */
  cause: "transcript" | "feedback" | null;
};

/** Which word positions of `from` a rewrite into `to` touches; an insertion touches the gap `[pos, pos)`. */
export function changedRanges(from: string[], to: string[]): Array<[number, number]> {
  const map = alignWords(from, to);
  const out: Array<[number, number]> = [];
  let nextTo = 0;
  map.forEach((j, i) => {
    if (j === null) {
      out.push([i, i + 1]);
      return;
    }
    if (j > nextTo) out.push([i, i]);
    if (from[i] !== to[j]) out.push([i, i + 1]);
    nextTo = j + 1;
  });
  if (nextTo < to.length) out.push([from.length, from.length]);
  return out;
}

export function judgeCorrection(score: TextScore, c: Correction): CorrectionVerdict {
  // The transcript the model saw may hold fillers the score dropped.
  const quote = normalizeWords(c.learnerText).filter((w) => !FILLERS.has(w));
  const better = normalizeWords(c.better).filter((w) => !FILLERS.has(w));
  const starts: number[] = [];
  for (let s = 0; quote.length > 0 && s + quote.length <= score.hyp.length; s++) {
    if (quote.every((w, k) => score.hyp[s + k] === w)) starts.push(s);
  }
  if (starts.length === 0) return { verdict: "unlocated", cause: null };

  const judgeAt = (offset: number): CorrectionVerdict => {
    let hits = 0;
    let causes: Array<"transcript" | "feedback"> = [];
    for (const [a, b] of changedRanges(quote, better)) {
      const from = a + offset;
      const to = b + offset;
      // An insertion at the mistake's edge counts ("veo mis" -> "veo a mis"); changing the word next to it does not.
      const touches = (p: PlantedResult) =>
        from === to ? from >= p.hypStart && from <= p.hypEnd : from < p.hypEnd && to > p.hypStart;
      if (score.planted.some((p) => p.outcome !== "hidden" && touches(p))) {
        hits++;
        continue;
      }
      const near = score.hypFaithful.slice(from === to ? Math.max(0, from - 1) : from, from === to ? from + 1 : to);
      causes = [...causes, near.every(Boolean) ? "feedback" : "transcript"];
    }
    if (causes.length === 0) return { verdict: hits > 0 ? "planted" : "unlocated", cause: null };
    return {
      verdict: hits > 0 ? "mixed" : "false",
      cause: causes.includes("transcript") ? "transcript" : "feedback",
    };
  };
  // A short quote can occur twice; take the most charitable place.
  const RANK = { planted: 0, mixed: 1, unlocated: 2, false: 3 } as const;
  return starts.map(judgeAt).sort((x, y) => RANK[x.verdict] - RANK[y.verdict])[0]!;
}

// The go-ahead limits from the design doc.
export const LIMITS = { hiddenMax: 12, falseCorrectionsMax: 2, cleanTextsMin: 8, texts: 10, planted: 60 } as const;

export type Gate = { name: string; value: number; limit: string; pass: boolean };

/** Anything but a clean `planted` verdict counts against the feedback until a person has checked it. */
export function computeGates(
  scores: TextScore[],
  verdicts: Map<string, CorrectionVerdict[]> | null,
  misread: ReadonlySet<string>,
): { gates: Gate[]; complete: boolean } {
  const counted = scores.flatMap((s) => s.planted).filter((p) => !misread.has(p.id));
  const hidden = counted.filter((p) => p.outcome === "hidden").length;
  // Keep the 12-in-60 rate when misread mistakes are left out.
  const hiddenMax = Math.floor((LIMITS.hiddenMax / LIMITS.planted) * counted.length);
  const gates: Gate[] = [
    { name: "hidden mistakes", value: hidden, limit: `<= ${hiddenMax} of ${counted.length}`, pass: hidden <= hiddenMax },
  ];
  if (verdicts) {
    const all = [...verdicts.values()];
    const bad = all.flat().filter((v) => v.verdict !== "planted").length;
    const clean = all.filter((vs) => vs.every((v) => v.verdict === "planted")).length;
    gates.push(
      { name: "false corrections", value: bad, limit: `<= ${LIMITS.falseCorrectionsMax}`, pass: bad <= LIMITS.falseCorrectionsMax },
      { name: "texts with only real corrections", value: clean, limit: `>= ${LIMITS.cleanTextsMin} of ${LIMITS.texts}`, pass: clean >= LIMITS.cleanTextsMin },
    );
  }
  const complete = scores.length === LIMITS.texts && verdicts !== null && verdicts.size === LIMITS.texts;
  return { gates, complete };
}
