/**
 * `pnpm review:flagged-vocab` — review + promote authored vocab targets.
 * Default: list rows with status='flagged' for the selected language
 * (`--language`, default ES), grouped by umbrella. Phrase rows (pos='phrase')
 * also print their `variants` and `avoid` lists — both are copied into every
 * exercise generated for the phrase, so they must be reviewed before approval.
 * `--umbrella <key>`: scope the listing AND `--approve-all` to one umbrella
 * (validated against the curriculum and `--language`).
 * `--approve-all`: promote every flagged row for that language — vocab AND
 * phrases together — unless `--umbrella` narrows it. Prefer `--umbrella`.
 * `--approve <id>`: promote a single row (language filter not applied).
 * Read-only by default; this CLI never edits a row's content — edits go
 * through reviewed SQL (see docs/runbooks/phrases-rollout.md).
 * Required env: DATABASE_URL.
 * Usage: pnpm --filter @language-drill/db review:flagged-vocab \
 *          [--language ES] [--umbrella <key>] [--approve-all | --approve <id>]
 */

import { fileURLToPath } from 'node:url';
import { and, eq, type SQL } from 'drizzle-orm';
import { Language, type LearningLanguage } from '@language-drill/shared';

import { createDb } from '../src/client';
import { getGrammarPoint } from '../src/curriculum';
import { requireEnv } from '../src/lib/env';
import { vocabTarget } from '../src/schema/vocab';

const DEFAULT_LANGUAGE: LearningLanguage = Language.ES;

export function parseLanguage(argv: readonly string[]): LearningLanguage {
  const i = argv.indexOf('--language');
  const raw = i !== -1 && argv[i + 1] ? argv[i + 1] : undefined;
  if (raw === undefined) return DEFAULT_LANGUAGE;
  const upper = raw.toUpperCase();
  const valid = (Object.values(Language) as string[]).filter((l) => l !== Language.EN);
  if (!valid.includes(upper)) {
    throw new Error(`--language must be one of ${valid.join(', ')} (got "${raw}")`);
  }
  return upper as LearningLanguage;
}

/**
 * `--umbrella <key>`: undefined when absent. The key must name a curriculum
 * point of the selected language — a typo must not silently list (or approve)
 * nothing, and a key of another language must not pass.
 */
export function parseUmbrella(
  argv: readonly string[],
  language: LearningLanguage,
): string | undefined {
  const i = argv.indexOf('--umbrella');
  if (i === -1) return undefined;
  const raw = argv[i + 1];
  if (!raw || raw.startsWith('--')) throw new Error('--umbrella requires a key');
  const point = getGrammarPoint(raw);
  if (!point) throw new Error(`--umbrella "${raw}" is not a curriculum key`);
  if (point.language !== language) {
    throw new Error(`--umbrella "${raw}" is a ${point.language} key, not ${language}`);
  }
  return raw;
}

/** Flagged rows of a language, optionally narrowed to one umbrella. */
export function flaggedWhere(language: LearningLanguage, umbrellaKey?: string): SQL {
  return and(
    eq(vocabTarget.language, language),
    eq(vocabTarget.status, 'flagged'),
    ...(umbrellaKey ? [eq(vocabTarget.umbrellaKey, umbrellaKey)] : []),
  ) as SQL;
}

export type FlaggedRowView = {
  umbrellaKey: string;
  displayForm: string;
  lemma: string;
  pos: string | null;
  gloss: string;
  tier: string;
  freqRank: number | null;
  exampleSentence: string;
  variants?: readonly string[] | null;
  avoid?: readonly string[] | null;
};

export function formatFlaggedRow(row: FlaggedRowView): string {
  const rank = row.freqRank === null ? 'n/a' : String(row.freqRank);
  const line = `${row.umbrellaKey} | ${row.displayForm} {${row.pos ?? '?'}} (${row.lemma}) — ${row.gloss} [${row.tier}, ${rank}] :: ${row.exampleSentence}`;
  if (row.pos !== 'phrase') return line;
  const list = (xs: readonly string[] | null | undefined) =>
    xs && xs.length > 0 ? xs.join('; ') : '(none)';
  return `${line} || variants: ${list(row.variants)} || avoid: ${list(row.avoid)}`;
}

async function main(): Promise<void> {
  const db = createDb(requireEnv('DATABASE_URL'));
  const argv = process.argv.slice(2);
  const language = parseLanguage(argv);
  const umbrella = parseUmbrella(argv, language);
  const scope = umbrella ? `${language} ${umbrella}` : `${language} (ALL umbrellas, vocab and phrases)`;

  if (argv.includes('--approve-all')) {
    const res = await db
      .update(vocabTarget)
      .set({ status: 'approved' })
      .where(flaggedWhere(language, umbrella))
      .returning({ id: vocabTarget.id });
    process.stdout.write(`Approved ${res.length} ${scope} row(s).\n`);
    return;
  }

  const approveIdx = argv.indexOf('--approve');
  if (approveIdx !== -1 && argv[approveIdx + 1]) {
    const id = argv[approveIdx + 1];
    const res = await db
      .update(vocabTarget)
      .set({ status: 'approved' })
      .where(eq(vocabTarget.id, id))
      .returning({ id: vocabTarget.id });
    process.stdout.write(`Approved ${res.length} row(s).\n`);
    return;
  }

  const rows = await db
    .select({
      id: vocabTarget.id,
      umbrellaKey: vocabTarget.umbrellaKey,
      displayForm: vocabTarget.displayForm,
      lemma: vocabTarget.lemma,
      pos: vocabTarget.pos,
      gloss: vocabTarget.gloss,
      tier: vocabTarget.tier,
      freqRank: vocabTarget.freqRank,
      exampleSentence: vocabTarget.exampleSentence,
      variants: vocabTarget.variants,
      avoid: vocabTarget.avoid,
    })
    .from(vocabTarget)
    .where(flaggedWhere(language, umbrella))
    .orderBy(vocabTarget.umbrellaKey, vocabTarget.freqRank);

  process.stdout.write(`${rows.length} flagged ${scope} vocab target(s):\n`);
  for (const r of rows) {
    process.stdout.write(`  [${r.id}] ${formatFlaggedRow(r)}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${String(err)}\n`);
    process.exit(1);
  });
}
