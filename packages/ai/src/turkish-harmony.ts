/**
 * packages/ai — Deterministic Turkish vowel-harmony + word-formedness checker.
 *
 * Turkish vowel harmony and suffix-allomorph selection are closed-class,
 * algorithmic rules: the allomorph a suffix takes is a pure function of the
 * stem's last vowel. Delegating that to an LLM at generation/validation/
 * evaluation time is what let `domat___ / ler → domatler` (a non-word) ship.
 * This module computes the rule exactly, in-process, with no Claude call.
 *
 * Two entry points: `checkTurkishCloze` (suffixal cloze blanks) and
 * `checkTurkishClitics` (free-standing mI / dA in any Turkish running text).
 * Both are pure and total: any internal failure degrades to a pass rather than
 * throwing, so a caller in the per-ordinal generation loop can never be
 * aborted by it (protects the batch-survival invariant).
 *
 * The combiner that maps a verdict onto a routing decision lives in
 * `packages/db/src/generation/deterministic-checks.ts` — this module owns the
 * linguistics only.
 */

import {
  type ClozeContent,
  type ExerciseContent,
  isClozeContent,
  isFreeWritingContent,
  isTranslationContent,
  Language,
} from "@language-drill/shared";

import { loadFrequency } from "./frequency/index.js";

// ---------------------------------------------------------------------------
// Vowel inventory — the canonical source. The evaluator prompt's TR note
// (packages/ai/src/prompts.ts) cites this table so the two cannot drift.
// front:  e i ö ü      back:      a ı o u
// rounded: o ö u ü     unrounded: a e ı i
// ---------------------------------------------------------------------------

export type TurkishVowel = "a" | "e" | "ı" | "i" | "o" | "ö" | "u" | "ü";

export const VOWELS = Object.freeze({
  front: new Set<TurkishVowel>(["e", "i", "ö", "ü"]),
  back: new Set<TurkishVowel>(["a", "ı", "o", "u"]),
  rounded: new Set<TurkishVowel>(["o", "ö", "u", "ü"]),
  unrounded: new Set<TurkishVowel>(["a", "e", "ı", "i"]),
});

/**
 * Maps every Turkish vowel — both cases — to its lowercase identity. Turkish
 * casing is special (`I`↔`ı`, `İ`↔`i`), and JS `.toLowerCase()` mis-handles
 * the dotless/dotted pair, so vowel classification uses this explicit table
 * rather than locale lowercasing. (Lexicon lookups, by contrast, use plain
 * `.toLowerCase()` to match how `build-frequency.ts` keyed `tr.json`.)
 */
const VOWEL_IDENTITY: ReadonlyMap<string, TurkishVowel> = new Map([
  ["a", "a"], ["A", "a"],
  ["e", "e"], ["E", "e"],
  ["ı", "ı"], ["I", "ı"],
  ["i", "i"], ["İ", "i"],
  ["o", "o"], ["O", "o"],
  ["ö", "ö"], ["Ö", "ö"],
  ["u", "u"], ["U", "u"],
  ["ü", "ü"], ["Ü", "ü"],
]);

const isLowVowel = (v: TurkishVowel): boolean => v === "a" || v === "e";

/** Returns the first Turkish vowel in `word`, or `null` if it has none. */
export function firstVowel(word: string): TurkishVowel | null {
  for (const ch of word) {
    const v = VOWEL_IDENTITY.get(ch);
    if (v !== undefined) return v;
  }
  return null;
}

/** Returns the last Turkish vowel in `word`, or `null` if it has none. */
export function lastVowel(word: string): TurkishVowel | null {
  let found: TurkishVowel | null = null;
  for (const ch of word) {
    const v = VOWEL_IDENTITY.get(ch);
    if (v !== undefined) found = v;
  }
  return found;
}

/**
 * The harmonic vowel a suffix takes after a stem whose last vowel is
 * `stemLastVowel`:
 *   - 2-way (low/e-a): front → `e`, back → `a`.
 *   - 4-way (high/i-ı-u-ü): (back,unrounded)→`ı`, (back,rounded)→`u`,
 *     (front,unrounded)→`i`, (front,rounded)→`ü`.
 */
export function harmonize(
  stemLastVowel: TurkishVowel,
  paradigm: "2-way" | "4-way",
): TurkishVowel {
  const isFront = VOWELS.front.has(stemLastVowel);
  if (paradigm === "2-way") {
    return isFront ? "e" : "a";
  }
  const isRounded = VOWELS.rounded.has(stemLastVowel);
  if (isFront) return isRounded ? "ü" : "i";
  return isRounded ? "u" : "ı";
}

const BLANK_MARKER = "___";

/**
 * Returns the visible stem immediately before the `___` blank when the blank
 * is **suffixal** (a letter directly abuts it, no whitespace), else `null`.
 *
 * `"Pazarda taze domat___ satıyorlar."` → `"domat"`.
 * `"Sınıfta sekiz ___ var."` (space before `___`) → `null` (lexical blank).
 * No `___` → `null`.
 */
export function extractSuffixalStem(sentence: string): string | null {
  const idx = sentence.indexOf(BLANK_MARKER);
  if (idx <= 0) return null; // not present, or at string start (no stem)
  const prefix = sentence.slice(0, idx);
  const match = prefix.match(/[\p{L}]+$/u);
  return match ? match[0] : null;
}

/**
 * Suffix surfaces that do NOT obey vowel harmony — a frozen `e`/`i` after a
 * back-vowel stem is correct Turkish here (`okurken`, `akşamleyin`). Matched
 * against the (plain-lowercased) `correctAnswer` so the harmony veto is
 * skipped; word-formedness still runs. Without this, `oku___ / rken` would be
 * a false `wrong-harmony` rejection.
 */
const INVARIANT_SUFFIXES: ReadonlySet<string> = new Set([
  "ken",
  "leyin",
  "gil",
  "mtrak",
  "ımtırak",
  "imtırak",
]);

// Match as a SUFFIX of the answer surface: the visible blank fill may carry a
// linking consonant (e.g. aorist `oku` + `-r-` + `-ken` → answer `"rken"`),
// so an exact-equality check would miss it.
const isInvariantSuffix = (answerLc: string): boolean =>
  [...INVARIANT_SUFFIXES].some((s) => answerLc.endsWith(s));

/** Turkish final-consonant softening, reversed: undo `p→b, ç→c, t→d, k→ğ`
 *  so an accusative/possessive visible stem like `kitab` maps back to the
 *  lemma `kitap`. */
function deMutateFinal(stemLc: string): string {
  if (stemLc.length === 0) return stemLc;
  const last = stemLc[stemLc.length - 1];
  const reverse: Record<string, string> = { b: "p", c: "ç", d: "t", ğ: "k" };
  const replacement = reverse[last];
  return replacement ? stemLc.slice(0, -1) + replacement : stemLc;
}

/** Replaces the first Turkish vowel in `word` with `vowel` (used to render the
 *  expected allomorph, e.g. `"ler"` with expected vowel `"a"` → `"lar"`). */
function replaceFirstVowel(word: string, vowel: TurkishVowel): string {
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    if (VOWEL_IDENTITY.has(chars[i])) {
      chars[i] = vowel;
      return chars.join("");
    }
  }
  return word;
}

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

export type DeterministicVerdict =
  | { kind: "ok" }
  | { kind: "not-applicable" }
  | { kind: "wrong-harmony"; expected: string; actual: string; stem: string }
  | { kind: "non-word-stem"; reconstructed: string; stem: string };

/**
 * Deterministic check for a Turkish cloze. Returns:
 *   - `wrong-harmony` — the blanked suffix is the wrong harmonic allomorph for
 *     the visible stem's last vowel (provably incorrect → reject upstream).
 *   - `non-word-stem` — harmony is fine but the visible stem is not a known
 *     Turkish lexeme (suspected mis-placed blank → flag upstream).
 *   - `not-applicable` — non-suffixal/lexical blank, no harmonizing vowel, or
 *     any internal failure (degrade-to-pass-through; never throws).
 *   - `ok` — checked and passes.
 *
 * Caller must already have narrowed `content` to a Turkish cloze; this function
 * does not re-check language (it has no language field on `ClozeContent`).
 */
export function checkTurkishCloze(content: ClozeContent): DeterministicVerdict {
  try {
    const stem = extractSuffixalStem(content.sentence);
    if (stem === null) return { kind: "not-applicable" };

    const answer = content.correctAnswer?.trim() ?? "";
    if (answer.length === 0) return { kind: "not-applicable" };

    const answerVowel = firstVowel(answer);
    if (answerVowel === null) return { kind: "not-applicable" };

    const stemVowel = lastVowel(stem);
    if (stemVowel === null) return { kind: "not-applicable" };

    const answerLc = answer.toLowerCase();

    // --- Harmony check (skipped for invariant/non-harmonic suffixes) -------
    if (!isInvariantSuffix(answerLc)) {
      const paradigm = isLowVowel(answerVowel) ? "2-way" : "4-way";
      const expectedVowel = harmonize(stemVowel, paradigm);
      if (expectedVowel !== answerVowel) {
        return {
          kind: "wrong-harmony",
          expected: replaceFirstVowel(answer, expectedVowel),
          actual: answer,
          stem,
        };
      }
    }

    // --- Word-formedness check ---------------------------------------------
    // Lexicon keys are plain-lowercased (build-frequency.ts), so look up with
    // plain `.toLowerCase()` for key parity. The reconstruction is naive
    // concatenation (no vowel-elision modelling); a miss only ever flags
    // (non-word-stem), never rejects, so an elision/irregular form is safe.
    const lex = loadFrequency(Language.TR);
    const stemLc = stem.toLowerCase();
    const reconstructed = stem + answer;
    const candidates = [stemLc, deMutateFinal(stemLc), reconstructed.toLowerCase()];
    const known = candidates.some((c) => lex.lookup(c) !== null);
    if (!known) {
      return { kind: "non-word-stem", reconstructed, stem };
    }

    return { kind: "ok" };
  } catch {
    return { kind: "not-applicable" };
  }
}

// ---------------------------------------------------------------------------
// Free-standing clitics
// ---------------------------------------------------------------------------

export type CliticVerdict =
  | { kind: "ok" }
  | {
      kind: "wrong-clitic";
      /** `certain` → reject; `suspected` → keep for human review. */
      confidence: "certain" | "suspected";
      word: string;
      actual: string;
      expected: string;
    };

/**
 * A word, an optional closing quote, whitespace, then a lowercase question
 * clitic (with any personal / copular ending) or additive dA. The word must
 * touch the whitespace, so `… (gitmek) mi` and `saat 5 mi` do not match.
 */
const CLITIC_PATTERN =
  /(\p{L}+)["'’”]?\s+(m[ıiuü](?:y[ıiuü][mz]|s[ıiuü]n(?:[ıiuü]z)?|d[ıiuü]r|yd[ıiuü]\p{L}*|ym[ıiuü]ş\p{L}*)?|d[ae])(?!\p{L})/gu;

/**
 * Common loans whose suffixes are front despite a back last vowel (saat mi,
 * rol mü). Their inflected forms (saatler) harmonise normally, so only the
 * bare form is listed.
 */
const FRONT_HARMONY_LOANS: ReadonlySet<string> = new Set([
  "saat", "dikkat", "kabahat", "sıhhat", "hakikat", "seyahat", "sanat",
  "kalp", "harf", "hal", "normal", "ideal", "final", "festival", "hayal",
  "ihtimal", "ihmal", "ihlal", "sosyal", "general", "terminal", "orijinal",
  "rol", "gol", "alkol", "petrol", "kontrol", "sembol", "meşgul", "kabul", "usul",
]);

const CIRCUMFLEX: Readonly<Record<string, string>> = { â: "a", î: "i", û: "u" };

/** The clitic respelled to harmonise after a word whose vowel is `after`. */
function harmonizeClitic(clitic: string, after: TurkishVowel): string {
  const high = harmonize(after, "4-way");
  const low = harmonize(after, "2-way");
  return clitic.replace(/[ıiuüae]/g, (v) => (v === "a" || v === "e" ? low : high));
}

const FRONT_COUNTERPART: Readonly<Record<string, TurkishVowel>> = {
  a: "e", ı: "i", o: "ö", u: "ü",
};

function checkCliticText(text: string): Extract<CliticVerdict, { kind: "wrong-clitic" }>[] {
  const found: Extract<CliticVerdict, { kind: "wrong-clitic" }>[] = [];
  for (const [, word, clitic] of text.matchAll(CLITIC_PATTERN)) {
    // `müdür` is also the noun "manager" ("bunun için müdür geldi").
    if (clitic === "müdür") continue;
    // Initialisms are read letter by letter; their spelling says nothing.
    if (word.length > 1 && word === word.toUpperCase()) continue;

    const plain = word.replace(/[âîû]/g, (c) => CIRCUMFLEX[c]);
    const vowel = lastVowel(plain);
    if (vowel === null) continue;
    const expected = harmonizeClitic(clitic, vowel);
    if (expected === clitic) continue;

    const front = FRONT_COUNTERPART[vowel];
    const isFrontVariant = front !== undefined && harmonizeClitic(clitic, front) === clitic;
    if (isFrontVariant && FRONT_HARMONY_LOANS.has(plain.toLowerCase())) continue;

    const suspected =
      // Names and foreign words harmonise by pronunciation, not spelling.
      /^\p{Lu}/u.test(word) ||
      /[qwx]|[aeıioöuü]{2}/.test(plain) ||
      // Unlisted loans of the saat / rol kind end in -l or -t.
      (isFrontVariant && /[lt]$/.test(plain)) ||
      // `de` is also the imperative of demek ("ona tamam de").
      clitic === "de";
    found.push({
      kind: "wrong-clitic",
      confidence: suspected ? "suspected" : "certain",
      word,
      actual: clitic,
      expected,
    });
  }
  return found;
}

/** The Turkish running text of an exercise, with cloze blanks filled in. */
function turkishTexts(content: ExerciseContent): string[] {
  if (isClozeContent(content)) {
    return [content.correctAnswer, ...(content.acceptableAnswers ?? [])].map((a) =>
      content.sentence.replaceAll(BLANK_MARKER, () => a.trim()),
    );
  }
  if (isTranslationContent(content)) {
    return [
      ...(content.sourceLanguage === Language.TR ? [content.sourceText] : []),
      ...(content.targetLanguage === Language.TR
        ? [content.referenceTranslation, ...(content.acceptableAnswers ?? [])]
        : []),
    ];
  }
  if (isFreeWritingContent(content)) return [content.title, content.task];
  return [];
}

/**
 * Checks that every free-standing mI / dA clitic harmonises with the word
 * before it. `açık miyiz` shipped as an approved cloze key because the clitic
 * is written separately, which `checkTurkishCloze` treats as a lexical blank.
 *
 * Returns the first `certain` error, else the first `suspected` one. Caller
 * must already know the exercise is Turkish.
 */
export function checkTurkishClitics(content: ExerciseContent): CliticVerdict {
  try {
    const found = turkishTexts(content).flatMap(checkCliticText);
    return found.find((v) => v.confidence === "certain") ?? found[0] ?? { kind: "ok" };
  } catch {
    return { kind: "ok" };
  }
}
