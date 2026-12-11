import type { PhraseUse, WordHintUnit } from '@language-drill/shared';

export type ResolveWordHintsDeps = {
  /** Return cached units, or null on a cache miss. */
  readCache: () => Promise<WordHintUnit[] | null>;
  /** Throw a typed limit/capacity error to abort before generating. */
  checkLimit: () => Promise<void>;
  /** Run the LLM call. */
  generate: () => Promise<WordHintUnit[]>;
  /** Persist units to the cache (best-effort; race-safe upsert). */
  writeCache: (units: WordHintUnit[]) => Promise<void>;
  /** Record one metered usage event. */
  meter: () => Promise<void>;
  /**
   * Phrase exercises only: tapping a word inside the English cue span would
   * hand over the target phrase, so overlapping units are returned unhintable.
   * Masking runs on the returned units only; the cache keeps the raw units.
   */
  phraseMask?: { sourceText: string; englishSpan: string };
};

const norm = (s: string) => s.toLowerCase();
const words = (s: string) => norm(s).match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Make every unit overlapping `englishSpan` (an exact substring of
 * `sourceText`) unhintable, dropping its lemma. Unit offsets come from
 * scanning `sourceText` forward. If any unit cannot be located (model output
 * drifted from the source) or the span is not found, fail safe: mask every
 * unit whose words appear among the span's words (case-insensitive).
 */
export function maskPhraseSpan(
  units: WordHintUnit[],
  sourceText: string,
  englishSpan: string,
): WordHintUnit[] {
  const hay = norm(sourceText);
  const spanStart = englishSpan ? hay.indexOf(norm(englishSpan)) : -1;
  const mask = (u: WordHintUnit): WordHintUnit => ({ text: u.text, hintable: false });

  const ranges: Array<[number, number]> = [];
  let cursor = 0;
  let aligned = spanStart >= 0;
  for (const u of units) {
    if (!aligned) break;
    const at = u.text ? hay.indexOf(norm(u.text), cursor) : -1;
    if (at < 0) {
      aligned = false;
      break;
    }
    ranges.push([at, at + u.text.length]);
    cursor = at + u.text.length;
  }

  if (aligned) {
    const spanEnd = spanStart + englishSpan.length;
    return units.map((u, i) =>
      ranges[i][0] < spanEnd && ranges[i][1] > spanStart ? mask(u) : u,
    );
  }

  const spanWords = new Set(words(englishSpan));
  return units.map((u) => (words(u.text).some((w) => spanWords.has(w)) ? mask(u) : u));
}

/**
 * Cache-or-generate the per-exercise word-hint map. Metering + gating happen
 * ONLY on a real cache miss with a non-empty generation.
 */
export async function resolveWordHints(
  deps: ResolveWordHintsDeps,
): Promise<{ units: WordHintUnit[]; cached: boolean }> {
  const m = deps.phraseMask;
  const out = (units: WordHintUnit[]) =>
    m ? maskPhraseSpan(units, m.sourceText, m.englishSpan) : units;
  const cached = await deps.readCache();
  if (cached !== null) return { units: out(cached), cached: true };

  await deps.checkLimit();
  const units = await deps.generate();
  if (units.length === 0) return { units: [], cached: false };

  await deps.writeCache(units);
  await deps.meter();
  return { units: out(units), cached: false };
}

export type HintUsage = { wordsRevealed: number; fullAnswerRevealed: boolean };

/** Down-weight curve (spec §Grading): 1.0 baseline; −0.15/word floored at 0.4; full-answer → 0.1. */
export function evidenceWeightFromHints(usage: HintUsage | undefined): number {
  if (!usage) return 1;
  if (usage.fullAnswerRevealed) return 0.1;
  return Math.max(0.4, 1 - 0.15 * Math.max(0, usage.wordsRevealed));
}

/**
 * Phrase translations: an `avoided` attempt (correct workaround) or one whose
 * full answer was revealed earns no phrase credit and no mastery evidence
 * (weight 0). Otherwise the hint-penalty weight applies unchanged.
 */
export function phraseEvidenceWeight(
  phraseUse: PhraseUse | undefined,
  usage: HintUsage | undefined,
  hintWeight: number,
): number {
  if (phraseUse === 'avoided' || usage?.fullAnswerRevealed) return 0;
  return hintWeight;
}
