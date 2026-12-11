// The single definition of a "listed" phrase: an approved `vocab_target` row
// with pos='phrase'. Every surface that decides which phrases exist must use
// it — the topic page (GET /phrases/topics/:key), the generation seed loader,
// the scheduler's per-umbrella coverage, and the targeted phrases drill pull.
// Before this module the page filtered on pos while generation did not, and the
// drill served every approved exercise of the umbrella whether or not its
// phrase was still listed.
import { and, eq, sql, type SQL } from 'drizzle-orm';

import { vocabTarget } from '../schema/vocab';

/** Drizzle predicate over `vocab_target`: approved AND pos='phrase'. */
export function listedPhraseTargetFilter(): SQL {
  return and(eq(vocabTarget.status, 'approved'), eq(vocabTarget.pos, 'phrase')) as SQL;
}

/**
 * Predicate over `exercises`: the row's `content_json.targetPhrase.targetId`
 * names a listed phrase (see `listedPhraseTargetFilter`) of the same umbrella.
 * Correlated EXISTS against the `vocab_target` primary key; compares on text so
 * a malformed target id fails the predicate instead of the whole query.
 * Rows without a target id never match. The outer row is referenced with
 * qualified LITERALS (`exercises.content_json`), not interpolated column
 * objects: Drizzle renders an interpolated column unqualified in some
 * contexts, which would bind to the inner table. Use only on a query whose
 * FROM is the un-aliased `exercises` table.
 */
export function listedPhraseExerciseFilter(): SQL {
  return sql`EXISTS (
    SELECT 1 FROM vocab_target vt
    WHERE vt.id::text = exercises.content_json->'targetPhrase'->>'targetId'
      AND vt.umbrella_key = exercises.grammar_point_key
      AND vt.status = 'approved'
      AND vt.pos = 'phrase'
  )`;
}
