import { TR_SECTIONS } from './sections';
import type { TrSectionId } from './types';

/**
 * Grammar points whose public conjugation drill has approved rows, so a verb
 * page may link a "Practice" CTA to it.
 *
 * Verified 2026-12-07 against prod Neon (`exercises`, type 'conjugation',
 * review_status auto-approved/manual-approved, by grammar_point_key):
 *   tr-a1-present-continuous 30, tr-a1-dili-past 30, tr-a1-future 30,
 *   tr-a2-aorist 48, tr-b1-past-continuous-iyordu 50, tr-b1-real-conditional 50.
 * No approved rows (so excluded): tr-a1-imperative, tr-a2-optative,
 * tr-a2-mis-evidential, tr-a2-ability-necessity.
 */
export const TR_PRACTICE_POINTS: ReadonlySet<string> = new Set([
  'tr-a1-present-continuous',
  'tr-a1-dili-past',
  'tr-a1-future',
  'tr-a2-aorist',
  'tr-b1-past-continuous-iyordu',
  'tr-b1-real-conditional',
]);

/** Grammar point key to drill for a section, or null if it has no drill. */
export function practicePointFor(section: TrSectionId): string | null {
  const spec = TR_SECTIONS.find((s) => s.id === section);
  if (!spec) return null;
  return TR_PRACTICE_POINTS.has(spec.grammarPointKey) ? spec.grammarPointKey : null;
}
