/**
 * Tests for the scheduler-side phrase-target coverage (Phrases, Task 6 / R7).
 * Phrase cells are measured in exercise slots: two approved exercises per
 * approved phrase target.
 */

import { describe, expect, it } from 'vitest';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Db } from '@language-drill/db';

import {
  computePhraseTargetCoverage,
  computePhraseTargetCoveragePerUmbrella,
  loadPhraseTargetCoveragePerUmbrella,
} from './phrase-target-coverage';

describe('computePhraseTargetCoverage', () => {
  it('3 targets at {2,1,0} approved → 1 covered, 3 exercises missing', () => {
    const out = computePhraseTargetCoverage(
      ['t1', 't2', 't3'],
      new Map([
        ['t1', 2],
        ['t2', 1],
      ]),
    );
    expect(out).toEqual({
      approvedTargets: 3,
      coveredTargets: 1,
      need: 3,
      target: 6,
      approvedInPool: 3,
    });
  });

  it('caps each target at perTarget so a surplus never hides another gap', () => {
    const out = computePhraseTargetCoverage(
      ['t1', 't2'],
      new Map([
        ['t1', 5],
        ['t2', 0],
      ]),
    );
    expect(out).toMatchObject({ coveredTargets: 1, approvedInPool: 2, target: 4, need: 2 });
  });

  it('ignores approved exercises of a target that is no longer approved', () => {
    const out = computePhraseTargetCoverage(['t1'], new Map([['gone', 2]]));
    expect(out).toMatchObject({ approvedTargets: 1, coveredTargets: 0, need: 2 });
  });

  it('zero targets → zero target and zero need', () => {
    expect(computePhraseTargetCoverage([], new Map())).toEqual({
      approvedTargets: 0,
      coveredTargets: 0,
      need: 0,
      target: 0,
      approvedInPool: 0,
    });
  });
});

describe('computePhraseTargetCoveragePerUmbrella', () => {
  it('groups targets per umbrella and counts only exercises of the same umbrella', () => {
    const out = computePhraseTargetCoveragePerUmbrella(
      [
        { id: 't1', language: 'ES', umbrellaKey: 'es-b1-phrases-restaurant-cafe' },
        { id: 't2', language: 'ES', umbrellaKey: 'es-b1-phrases-restaurant-cafe' },
        { id: 't3', language: 'ES', umbrellaKey: 'es-b2-phrases-work-career' },
      ],
      [
        { language: 'ES', umbrellaKey: 'es-b1-phrases-restaurant-cafe', targetId: 't1' },
        { language: 'ES', umbrellaKey: 'es-b1-phrases-restaurant-cafe', targetId: 't1' },
        // A row in another umbrella naming t2 must not credit it here.
        { language: 'ES', umbrellaKey: 'es-b2-phrases-work-career', targetId: 't2' },
      ],
    );
    expect(out.get('ES|es-b1-phrases-restaurant-cafe')).toMatchObject({
      approvedTargets: 2,
      coveredTargets: 1,
      need: 2,
    });
    expect(out.get('ES|es-b2-phrases-work-career')).toMatchObject({
      approvedTargets: 1,
      coveredTargets: 0,
      need: 2,
    });
  });
});

describe('loadPhraseTargetCoveragePerUmbrella', () => {
  it('counts only LISTED targets (approved AND pos=phrase), the topic page predicate', async () => {
    const wheres: unknown[] = [];
    const queue: unknown[][] = [[{ id: 't1', language: 'ES', umbrellaKey: 'es-b1-phrases-restaurant-cafe' }], []];
    const db = {
      select: () => {
        const result = Promise.resolve(queue.shift() ?? []);
        const chain = {
          from: () => chain,
          where: (w: unknown) => {
            wheres.push(w);
            return result;
          },
        };
        return chain;
      },
    } as unknown as Db;
    const out = await loadPhraseTargetCoveragePerUmbrella(db, ['es-b1-phrases-restaurant-cafe']);
    expect(out.get('ES|es-b1-phrases-restaurant-cafe')).toMatchObject({ approvedTargets: 1 });
    const { sql, params } = new PgDialect().sqlToQuery(wheres[0] as SQL);
    expect(sql).toContain('"vocab_target"."pos" = $');
    expect(params).toEqual(expect.arrayContaining(['approved', 'phrase', 'es-b1-phrases-restaurant-cafe']));
  });
});
