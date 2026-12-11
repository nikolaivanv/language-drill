import { describe, it, expect, vi } from 'vitest';

vi.mock('../db', () => ({ db: {} }));
vi.mock('@language-drill/db', async (orig) => await orig());
vi.mock('./exercise-filters', () => ({ approvedStatusFilter: () => ({}) }));

import { PgDialect } from 'drizzle-orm/pg-core';
import { creditedUsedPredicate, derivePhraseState, orderRowsByPhraseNeed, type PhraseStat } from './phrase-coverage';

describe('derivePhraseState', () => {
  it('not-yet without stat or approved exercise', () => {
    expect(derivePhraseState(undefined)).toBe('not-yet');
    expect(derivePhraseState({ exercises: 0, attempts: 0, bestUsedScore: null })).toBe('not-yet');
  });
  it('untested when never answered', () => {
    expect(derivePhraseState({ exercises: 2, attempts: 0, bestUsedScore: null })).toBe('untested');
  });
  it('avoided-only attempts (no used score) are weak, even if they scored 1.0', () => {
    expect(derivePhraseState({ exercises: 1, attempts: 1, bestUsedScore: null })).toBe('practiced-weak');
  });
  it('used 0.8 is strong; used 0.69 is weak; 0.7 is strong', () => {
    expect(derivePhraseState({ exercises: 1, attempts: 1, bestUsedScore: 0.8 })).toBe('practiced-strong');
    expect(derivePhraseState({ exercises: 1, attempts: 1, bestUsedScore: 0.69 })).toBe('practiced-weak');
    expect(derivePhraseState({ exercises: 1, attempts: 1, bestUsedScore: 0.7 })).toBe('practiced-strong');
  });
});

describe('orderRowsByPhraseNeed', () => {
  const row = (id: string, targetId: string) => ({ id, contentJson: { targetPhrase: { targetId } } });
  it('orders untested, then weak, then strong, stable within a group', () => {
    const stats = new Map<string, PhraseStat>([
      ['strong', { exercises: 1, attempts: 2, bestUsedScore: 0.9 }],
      ['weak', { exercises: 1, attempts: 1, bestUsedScore: null }],
      ['fresh', { exercises: 1, attempts: 0, bestUsedScore: null }],
      ['fresh2', { exercises: 1, attempts: 0, bestUsedScore: null }],
    ]);
    const rows = [row('a', 'strong'), row('b', 'fresh'), row('c', 'weak'), row('d', 'fresh2')];
    expect(orderRowsByPhraseNeed(rows, stats).map((r) => r.id)).toEqual(['b', 'd', 'c', 'a']);
  });
});

describe('creditedUsedPredicate', () => {
  it('requires phraseUse used and evidence_weight null or > 0', () => {
    const { sql } = new PgDialect().sqlToQuery(creditedUsedPredicate());
    expect(sql).toContain("'phraseUse') = 'used'");
    expect(sql).toMatch(/"evidence_weight" is null or .*"evidence_weight" > 0/);
  });
});
