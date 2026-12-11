import { describe, expect, it } from 'vitest';
import { PgDialect, QueryBuilder } from 'drizzle-orm/pg-core';

import { exercises } from '../schema/exercises';
import { listedPhraseExerciseFilter, listedPhraseTargetFilter } from './listed-phrase';

describe('listedPhraseTargetFilter', () => {
  it('requires status=approved AND pos=phrase', () => {
    const { sql, params } = new PgDialect().sqlToQuery(listedPhraseTargetFilter());
    expect(sql).toContain('"vocab_target"."status" = $1');
    expect(sql).toContain('"vocab_target"."pos" = $2');
    expect(params).toEqual(['approved', 'phrase']);
  });
});

describe('listedPhraseExerciseFilter', () => {
  it('correlates the target id and umbrella against the outer exercises row, qualified', () => {
    const { sql } = new QueryBuilder()
      .select({ id: exercises.id })
      .from(exercises)
      .where(listedPhraseExerciseFilter())
      .toSQL();
    expect(sql).toContain('EXISTS');
    expect(sql).toContain("vt.id::text = exercises.content_json->'targetPhrase'->>'targetId'");
    expect(sql).toContain('vt.umbrella_key = exercises.grammar_point_key');
    expect(sql).toContain("vt.status = 'approved'");
    expect(sql).toContain("vt.pos = 'phrase'");
  });
});
