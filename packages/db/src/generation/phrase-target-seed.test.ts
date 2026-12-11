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
});
