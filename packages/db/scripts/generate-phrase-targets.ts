/**
 * `pnpm phrases:author` — Claude-backed authoring of curated phrase targets.
 * For each `phrases` umbrella in scope, proposes phrases, validates them with a
 * second call, and inserts survivors `status='flagged'` (pos='phrase') for
 * human review. A failed Claude call aborts that umbrella only (no partial
 * insert); the run continues with the next.
 *
 * Required env: ANTHROPIC_API_KEY, DATABASE_URL.
 * Usage: pnpm phrases:author --language es [--level B1] [--umbrella <key>] \
 *          [--count 25] (--dry-run | --apply)
 * One of --dry-run / --apply is required; --dry-run prints the phrases and
 * never writes.
 */
import { fileURLToPath } from 'node:url';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { createClaudeClient } from '@language-drill/ai';
import type { CefrLevel as CefrLevelType, GrammarPoint, LearningLanguage } from '@language-drill/shared';

import { createDb, type Db } from '../src/client';
import { ALL_CURRICULA } from '../src/curriculum';
import { requireEnv } from '../src/lib/env';
import { vocabTarget } from '../src/schema/vocab';
import { runOnePhraseUmbrella } from '../src/vocab-target/run-one-phrase-umbrella';
import { parseLanguage, parseLevel, parseUmbrella } from './generate-vocab-targets';

const DEFAULT_COUNT = 25;

/** Phrases umbrellas in scope; an explicit non-phrases `--umbrella` key is an error. */
export function resolvePhraseUmbrellas(
  curricula: readonly GrammarPoint[],
  language: LearningLanguage,
  level: CefrLevelType | undefined,
  umbrellaKey: string | undefined,
): GrammarPoint[] {
  if (umbrellaKey !== undefined) {
    const hit = curricula.find((p) => p.key === umbrellaKey);
    if (!hit || hit.kind !== 'phrases') {
      throw new Error(`--umbrella "${umbrellaKey}" is not a phrases umbrella`);
    }
    if (hit.language !== language || (level !== undefined && hit.cefrLevel !== level)) {
      throw new Error(`--umbrella "${umbrellaKey}" is outside the selected language/level`);
    }
    return [hit];
  }
  return curricula.filter(
    (p) =>
      p.kind === 'phrases' &&
      p.language === language &&
      (level === undefined || p.cefrLevel === level),
  );
}

export function parseCount(argv: readonly string[]): number {
  const i = argv.indexOf('--count');
  if (i === -1) return DEFAULT_COUNT;
  const n = Number.parseInt(argv[i + 1] ?? '', 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error('--count must be a positive integer');
  return n;
}

/**
 * Every phrase the language already holds: any phrases-umbrella row plus
 * vocab-family rows tagged pos='phrase' or multi-word. Normalised lowercase.
 */
export async function loadAvoidPhrases(
  db: Db,
  language: LearningLanguage,
  curricula: readonly GrammarPoint[],
): Promise<string[]> {
  const phraseKeys = curricula
    .filter((p) => p.kind === 'phrases' && p.language === language)
    .map((p) => p.key);
  const conds = [eq(vocabTarget.pos, 'phrase'), like(vocabTarget.lemma, '% %')];
  if (phraseKeys.length > 0) conds.push(inArray(vocabTarget.umbrellaKey, phraseKeys));
  const rows = await db
    .select({ lemma: vocabTarget.lemma })
    .from(vocabTarget)
    .where(and(eq(vocabTarget.language, language), or(...conds)));
  return [...new Set(rows.map((r) => r.lemma.trim().toLowerCase()))];
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (!argv.includes('--language')) throw new Error('--language is required');
  const apply = argv.includes('--apply');
  const dryRun = argv.includes('--dry-run');
  if (apply === dryRun) throw new Error('pass exactly one of --dry-run or --apply');

  const language = parseLanguage(argv);
  const level = argv.includes('--level') ? parseLevel(argv) : undefined;
  const count = parseCount(argv);
  const umbrellas = resolvePhraseUmbrellas(ALL_CURRICULA, language, level, parseUmbrella(argv));

  const db = createDb(requireEnv('DATABASE_URL'));
  const client = createClaudeClient(requireEnv('ANTHROPIC_API_KEY'));
  process.stdout.write(
    `Authoring ${umbrellas.length} ${language} phrases umbrella(s), ~${count} phrases each${dryRun ? ' (dry run)' : ''}.\n`,
  );

  for (const umbrella of umbrellas) {
    // Reloaded per umbrella so phrases inserted earlier in this run are avoided.
    const avoidPhrases = await loadAvoidPhrases(db, language, ALL_CURRICULA);
    let result;
    try {
      result = await runOnePhraseUmbrella({
        db,
        client,
        umbrella,
        count,
        avoidPhrases,
        onUsage: (u) =>
          process.stdout.write(`[${umbrella.key}] ${u.label}: ${u.inputTokens} in / ${u.outputTokens} out tokens\n`),
      });
    } catch (err) {
      process.stderr.write(
        `[${umbrella.key}] ABORTED, nothing inserted: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      continue;
    }
    const { rows, rawCount, keptCount, droppedByValidator } = result;
    for (const d of droppedByValidator) {
      process.stdout.write(`[${umbrella.key}] dropped "${d.phrase}": ${d.reason}\n`);
    }
    if (dryRun) {
      for (const r of rows) {
        process.stdout.write(
          `  ${r.displayForm}  =  ${r.gloss}\n` +
            `    variants: ${r.variants?.join(' | ') || '-'}\n` +
            `    avoid:    ${r.avoid?.join(' | ') || '-'}\n` +
            `    e.g. ${r.exampleSentence}\n`,
        );
      }
    }
    let inserted = 0;
    if (apply && rows.length > 0) {
      const res = await db
        .insert(vocabTarget)
        .values(rows)
        .onConflictDoNothing({
          target: [vocabTarget.language, vocabTarget.umbrellaKey, vocabTarget.lemma],
        })
        .returning({ id: vocabTarget.id });
      inserted = res.length;
    }
    process.stdout.write(
      `[${umbrella.key}] proposed ${rawCount}, kept ${keptCount}, dropped by validator ${droppedByValidator.length}` +
        `${apply ? `, inserted ${inserted}` : ', not inserted (dry run)'}\n`,
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${String(err)}\n`);
    process.exit(1);
  });
}
