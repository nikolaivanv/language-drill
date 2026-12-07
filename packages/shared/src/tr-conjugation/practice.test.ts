import { describe, expect, it } from 'vitest';
import { TR_PRACTICE_POINTS, practicePointFor } from './practice';
import { TR_SECTIONS } from './sections';

describe('practicePointFor', () => {
  it.each(['imperative', 'reported-past', 'optative', 'ability', 'necessity'] as const)(
    'returns null for %s (no approved drill rows)',
    (id) => {
      expect(practicePointFor(id)).toBeNull();
    },
  );

  it('returns the grammar point key for a drillable section', () => {
    expect(practicePointFor('aorist')).toBe('tr-a2-aorist');
  });

  it('every practice point belongs to some section', () => {
    const keys = new Set(TR_SECTIONS.map((s) => s.grammarPointKey));
    for (const p of TR_PRACTICE_POINTS) expect(keys.has(p)).toBe(true);
  });
});
