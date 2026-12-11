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
 * Fewest-approved first (ties by targetId), each target filling at most
 * `perTarget - approved` consecutive slots. Each seed carries its
 * `occurrence` (approved + position among this target's slots), so two slots
 * of one phrase — or a slot after an approved exercise — get distinct context
 * directives, plus the target's existing approved `sourceText`s. Returns fewer than `count` seeds
 * when the remaining deficit is smaller — never pads with nulls, because an
 * unseeded phrases draft would free-generate an off-list phrase.
 */
export function pickPhraseTargetSeeds(opts: PickPhraseTargetSeedsOptions): PhraseTargetSeed[] {
  const { targets, approvedCountByTarget, existingSourceTextsByTarget, count, perTarget } = opts;
  const approved = (t: PhraseTargetSeed): number => approvedCountByTarget.get(t.targetId) ?? 0;
  const ranked = [...targets].sort((a, b) => {
    const d = approved(a) - approved(b);
    if (d !== 0) return d;
    return a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
  });

  const result: PhraseTargetSeed[] = [];
  for (const t of ranked) {
    const done = approved(t);
    const deficit = Math.max(0, perTarget - done);
    const existing = existingSourceTextsByTarget?.get(t.targetId);
    for (let i = 0; i < deficit && result.length < count; i++) {
      result.push({
        ...t,
        occurrence: done + i,
        ...(existing && existing.length > 0 ? { existingSourceTexts: [...existing] } : {}),
      });
    }
    if (result.length >= count) break;
  }
  return result;
}
