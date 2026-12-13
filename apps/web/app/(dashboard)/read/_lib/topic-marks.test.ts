import { describe, it, expect } from 'vitest';
import type { ReadingTopicItem } from '@language-drill/shared';
import { splitByItem } from './topic-marks';

const item = (...ranges: Array<[number, number]>): ReadingTopicItem => ({
  targetId: '00000000-0000-4000-8000-000000000001',
  displayForm: 'x',
  gloss: 'x',
  variants: [],
  exampleSentence: '',
  ranges: ranges.map(([start, end]) => ({ start, end })),
});

describe('splitByItem', () => {
  it('returns one unmarked segment where no item reaches', () => {
    expect(splitByItem(0, 5, [item([8, 10])])).toEqual([{ start: 0, end: 5, item: null }]);
  });

  it('cuts at the edges of an item', () => {
    // "? ¿": the end of one item, a space, the start of the next.
    expect(splitByItem(9, 12, [item([0, 10]), item([11, 20])])).toEqual([
      { start: 9, end: 10, item: 0 },
      { start: 10, end: 11, item: null },
      { start: 11, end: 12, item: 1 },
    ]);
  });

  it('finds every piece of a split item', () => {
    const items = [item([0, 4], [10, 12])];
    expect(splitByItem(0, 4, items)).toEqual([{ start: 0, end: 4, item: 0 }]);
    expect(splitByItem(4, 10, items)).toEqual([{ start: 4, end: 10, item: null }]);
    expect(splitByItem(10, 12, items)).toEqual([{ start: 10, end: 12, item: 0 }]);
  });

  it('keeps touching items apart', () => {
    const items = [item([0, 3]), item([3, 6])];
    expect(splitByItem(0, 6, items).map((s) => s.item)).toEqual([0, 1]);
  });
});
