import type { PhraseTargetSeed } from '@language-drill/shared';
import { describe, expect, it } from 'vitest';

import { pickPhraseTargetSeeds } from './phrase-target-seed';

const target = (id: string): PhraseTargetSeed => ({
  targetId: id,
  phrase: `phrase ${id}`,
  displayForm: `phrase ${id}`,
  gloss: `gloss ${id}`,
  variants: [],
  avoid: [],
});

describe('pickPhraseTargetSeeds', () => {
  const A = target('a');
  const B = target('b');
  const C = target('c');

  it('deficit-ranks targets and caps each at perTarget - approved slots', () => {
    const picked = pickPhraseTargetSeeds({
      targets: [C, B, A],
      approvedCountByTarget: new Map([
        ['a', 0],
        ['b', 1],
        ['c', 2],
      ]),
      count: 5,
      perTarget: 2,
    });
    expect(picked.map((t) => t.targetId)).toEqual(['a', 'a', 'b']);
  });

  it('breaks deficit ties by targetId and stops at count', () => {
    const picked = pickPhraseTargetSeeds({
      targets: [C, B, A],
      approvedCountByTarget: new Map(),
      count: 4,
      perTarget: 2,
    });
    expect(picked.map((t) => t.targetId)).toEqual(['a', 'a', 'b', 'b']);
  });

  it('returns [] when there are no targets or every target is covered', () => {
    expect(
      pickPhraseTargetSeeds({ targets: [], approvedCountByTarget: new Map(), count: 3, perTarget: 2 }),
    ).toEqual([]);
    expect(
      pickPhraseTargetSeeds({
        targets: [A],
        approvedCountByTarget: new Map([['a', 3]]),
        count: 3,
        perTarget: 2,
      }),
    ).toEqual([]);
  });

  it('numbers each phrase occurrence (approved + slot) so its two exercises get distinct contexts', () => {
    const picked = pickPhraseTargetSeeds({
      targets: [B, A],
      approvedCountByTarget: new Map([['b', 1]]),
      count: 5,
      perTarget: 2,
    });
    expect(picked.map((t) => [t.targetId, t.occurrence])).toEqual([
      ['a', 0],
      ['a', 1],
      ['b', 1],
    ]);
  });

  it("attaches the phrase's existing approved sourceTexts", () => {
    const picked = pickPhraseTargetSeeds({
      targets: [A, B],
      approvedCountByTarget: new Map([['a', 1]]),
      existingSourceTextsByTarget: new Map([['a', ['Earlier sentence.']]]),
      count: 3,
      perTarget: 2,
    });
    const a = picked.find((t) => t.targetId === 'a');
    expect(a?.existingSourceTexts).toEqual(['Earlier sentence.']);
    expect(picked.find((t) => t.targetId === 'b')?.existingSourceTexts).toBeUndefined();
  });
});
