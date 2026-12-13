/**
 * Pure picker for phrases-cell seeding (Phrases feature, Task 6). Each
 * translation draft of a `kind: 'phrases'` umbrella is seeded with ONE curated
 * phrase (an approved `vocab_target` row); a phrase is covered once it has
 * `perTarget` approved exercises. Deficit-ranked like `pickVariantSeeds`, not a
 * one-shot exclude like `pickTargetSeeds`: a phrase needs two exercises, so
 * using it once must not take it out of rotation.
 */

import type { PhraseTargetSeed } from '@language-drill/shared';

export type PickPhraseTargetSeedsOptions = {
  targets: readonly PhraseTargetSeed[];
  /** Approved exercises per target id (absent = 0). */
  approvedCountByTarget: ReadonlyMap<string, number>;
  /**
   * `sourceText` of each target's approved exercises (already capped by the
   * loader). Attached to that target's seeds as `existingSourceTexts`.
   */
  existingSourceTextsByTarget?: ReadonlyMap<string, readonly string[]>;
  /** Maximum number of draft slots to fill. */
  count: number;
  /** Approved exercises a target needs before it counts as covered. */
  perTarget: number;
};

/**
 * Fewest-approved first (ties by targetId), ONE slot per phrase per call. Drafts
 * of one run cannot see each other, so giving a phrase both its slots at once
 * produced near-duplicate pairs (dev smoke 2026-12-13); written in a later run,
 * the second draft is shown the first one's `sourceText` and told to differ.
 * Each seed carries its `occurrence` (= approved so far), so the second exercise
 * also gets a different context directive. Returns fewer than `count` seeds when
 * fewer phrases are short — never pads with nulls, because an unseeded phrases
 * draft would free-generate an off-list phrase.
 */
export function pickPhraseTargetSeeds(opts: PickPhraseTargetSeedsOptions): PhraseTargetSeed[] {
  const { targets, approvedCountByTarget, existingSourceTextsByTarget, count, perTarget } = opts;
  const approved = (t: PhraseTargetSeed): number => approvedCountByTarget.get(t.targetId) ?? 0;
  return targets
    .filter((t) => approved(t) < perTarget)
    .sort((a, b) => {
      const d = approved(a) - approved(b);
      if (d !== 0) return d;
      return a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
    })
    .slice(0, Math.max(0, count))
    .map((t) => {
      const existing = existingSourceTextsByTarget?.get(t.targetId);
      return {
        ...t,
        occurrence: approved(t),
        ...(existing && existing.length > 0 ? { existingSourceTexts: [...existing] } : {}),
      };
    });
}
