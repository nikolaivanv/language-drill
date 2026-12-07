/**
 * Cross-check the rule-based Turkish conjugation engine (`conjugate` in
 * `@language-drill/shared`) against Wiktionary, for every published cell of every
 * verb on the public verb-page list (`TR_VERBS`). A report, not a gate: it always
 * exits 0 once the report is written. Göksel & Kerslake is the authority — a
 * disagreement is a lead to check there, not a verdict.
 *
 *   pnpm --filter @language-drill/db crosscheck:tr-conjugation \
 *     --kaikki /abs/kaikki.org-dictionary-Turkish.jsonl --out /abs/crosscheck-tr.json
 *
 * Input is the Turkish per-language extract from kaikki.org (wiktextract JSONL,
 * https://kaikki.org/dictionary/Turkish/). It is CC BY-SA: keep it, and the
 * report, out of the repo (`crosscheck-runs/` is gitignored for that reason).
 *
 * WHY POSITIONAL, NOT TAG-BASED. Every Turkish verb entry carries four `tr-conj`
 * tables (positive, negative, potential -(y)Abil, impotential -(y)AmA) of 235
 * rows each, always in the same order. The tags wiktextract attaches to those
 * rows are wrong: in the first person block of each tense they are shifted two
 * persons (giderim is tagged `third-person singular`, gidersin `first-person
 * plural`, the 2pl/3pl rows carry no person), and the copula sub-blocks lose
 * their copula tag (gidermişsin, giderdin and gidersen are all tagged just
 * `aorist second-person singular`). A tag-driven mapper would compare against
 * the wrong cells, so cells are located by (table, row) instead, and every
 * table is anchored on its row 209 (the infinitive) before it is trusted.
 * Wiktionary has no question forms, so question cells always count as missing.
 */
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  TR_SECTIONS,
  TR_UNSETTLED_CELLS,
  TR_VERBS,
  conjugate,
  isPublishedCell,
  type TrPerson,
  type TrPolarity,
  type TrSectionId,
  type TrVerbEntry,
} from '@language-drill/shared';
import { collectRawFlags } from './parse-args-common';

export interface CellKey {
  section: TrSectionId;
  person: TrPerson;
  polarity: TrPolarity;
  question: boolean;
}

export interface KaikkiForm {
  form: string;
  tags?: string[];
  source?: string;
}

export interface KaikkiEntry {
  word: string;
  pos?: string;
  forms?: KaikkiForm[];
}

const PERSONS: readonly TrPerson[] = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'];

/** Rows per `tr-conj` table, and the row holding the table's infinitive. */
const TABLE_ROWS = 235;
const INFINITIVE_ROW = 209;

/**
 * Six-person blocks inside the positive / negative tables (tables 0 and 1):
 * first row of the block → section. Offsets from the real `gitmek` entry:
 * aorist 0 (giderim), aorist+conditional copula 18 (gidersem), -Iyor 24,
 * -Iyor+past copula 36 (gidiyordum), -mIş 48, future 72, -mAlI 120, -DI 144.
 */
const PERSON_BLOCKS: ReadonlyArray<[number, TrSectionId]> = [
  [0, 'aorist'],
  [18, 'real-conditional'],
  [24, 'present-continuous'],
  [36, 'past-continuous'],
  [48, 'reported-past'],
  [72, 'future'],
  [120, 'necessity'],
  [144, 'past'],
];

/** Single rows in tables 0 / 1: optative 1sg/1pl (gideyim, gidelim) and imperative 2sg/2pl (git, gidin). */
const SINGLE_ROWS: ReadonlyArray<[number, TrSectionId, TrPerson]> = [
  [180, 'optative', '1sg'],
  [183, 'optative', '1pl'],
  [199, 'imperative', '2sg'],
  [202, 'imperative', '2pl'],
];

/**
 * The page cell a kaikki `tr-conj` row holds, or null when no page section shows
 * it. `table`: 0 positive, 1 negative, 2 potential (gidebilirim), 3 impotential
 * (gidemem); the ability section is the aorist block of tables 2 and 3.
 */
export function kaikkiCellAt(table: number, row: number): CellKey | null {
  if (table === 2 || table === 3) {
    if (row < 0 || row >= 6) return null;
    return { section: 'ability', person: PERSONS[row], polarity: table === 2 ? 'pos' : 'neg', question: false };
  }
  if (table !== 0 && table !== 1) return null;
  const polarity: TrPolarity = table === 0 ? 'pos' : 'neg';
  for (const [start, section] of PERSON_BLOCKS) {
    if (row >= start && row < start + 6) {
      return { section, person: PERSONS[row - start], polarity, question: false };
    }
  }
  const single = SINGLE_ROWS.find(([r]) => r === row);
  return single ? { section: single[1], person: single[2], polarity, question: false } : null;
}

/**
 * The four `tr-conj` tables of an entry as arrays of row forms, or null when the
 * entry has no such tables or a table fails its infinitive anchor (the layout
 * is not the one `kaikkiCellAt` assumes). Extra tables (bilmek's second,
 * auxiliary -ebilmek set) are ignored.
 */
export function extractKaikkiTables(entry: KaikkiEntry): string[][] | null {
  const forms = entry.forms ?? [];
  const tables: string[][] = [];
  for (let i = 0; i < forms.length && tables.length < 4; i++) {
    if (!forms[i].tags?.includes('inflection-template') || forms[i].form !== 'tr-conj') continue;
    const rows: string[] = [];
    for (let j = i + 1; j < forms.length; j++) {
      const f = forms[j];
      if (f.source !== 'conjugation') break;
      if (f.tags?.includes('table-tags') || f.tags?.includes('inflection-template')) break;
      rows.push(f.form);
    }
    tables.push(rows);
  }
  if (tables.length < 4) return null;
  if (tables.some((t) => t.length < TABLE_ROWS)) return null;
  const inf = tables.map((t) => t[INFINITIVE_ROW]);
  const negInf = /m[ae]m[ae]k$/;
  if (inf[0] !== entry.word) return null;
  if (!negInf.test(inf[1]) || !/bilmek$/.test(inf[2]) || !negInf.test(inf[3])) return null;
  return tables;
}

const cellId = (c: CellKey): string => `${c.section}|${c.person}|${c.polarity}|${c.question ? 'q' : '-'}`;

/** Wiktionary forms per cell, unioned over every usable entry for the word. */
function wiktionaryCells(entries: readonly KaikkiEntry[]): Map<string, Set<string>> | null {
  const out = new Map<string, Set<string>>();
  let usable = false;
  for (const entry of entries) {
    const tables = extractKaikkiTables(entry);
    if (!tables) continue;
    usable = true;
    tables.forEach((rows, t) =>
      rows.forEach((raw, r) => {
        const cell = kaikkiCellAt(t, r);
        if (!cell) return;
        for (const form of raw.split(',').map((s) => s.trim())) {
          if (!form || form === '-') continue;
          const id = cellId(cell);
          if (!out.has(id)) out.set(id, new Set());
          out.get(id)!.add(form);
        }
      }),
    );
  }
  return usable ? out : null;
}

export interface Disagreement extends CellKey {
  verb: string;
  engine: string;
  wiktionary: string[];
}

export interface CrosscheckReport {
  counts: {
    verbs: number;
    publishedCells: number;
    compared: number;
    matched: number;
    missingInWiktionary: number;
    disagreements: number;
  };
  verbsWithoutEntry: string[];
  disagreements: Disagreement[];
  /** Withheld cells (`TR_UNSETTLED_CELLS`): what the engine builds vs. what Wiktionary lists. */
  withheld: Array<CellKey & { verb: string; engine: string; wiktionary: string[] }>;
}

/** Compare every published cell of `verbs` with the Wiktionary entries keyed by infinitive. */
export function crossCheck(
  verbs: readonly TrVerbEntry[],
  entriesByWord: ReadonlyMap<string, readonly KaikkiEntry[]>,
): CrosscheckReport {
  const report: CrosscheckReport = {
    counts: { verbs: verbs.length, publishedCells: 0, compared: 0, matched: 0, missingInWiktionary: 0, disagreements: 0 },
    verbsWithoutEntry: [],
    disagreements: [],
    withheld: [],
  };
  for (const verb of verbs) {
    const wik = wiktionaryCells(entriesByWord.get(verb.infinitive) ?? []);
    if (!wik) report.verbsWithoutEntry.push(verb.infinitive);
    for (const spec of TR_SECTIONS) {
      for (const person of spec.persons) {
        for (const polarity of ['pos', 'neg'] as const) {
          for (const question of spec.hasQuestion ? [false, true] : [false]) {
            const cell: CellKey = { section: spec.id, person, polarity, question };
            const engine = conjugate(verb, spec.id, person, polarity, question);
            const forms = [...(wik?.get(cellId(cell)) ?? [])];
            if (!isPublishedCell(verb, spec.id, person, polarity, question)) {
              const unsettled = TR_UNSETTLED_CELLS.some(
                (u) => u.special === verb.special && u.section === spec.id && u.person === person &&
                  u.polarity === polarity && u.question === question,
              );
              if (unsettled) report.withheld.push({ verb: verb.infinitive, ...cell, engine, wiktionary: forms });
              continue;
            }
            report.counts.publishedCells++;
            if (forms.length === 0) {
              report.counts.missingInWiktionary++;
              continue;
            }
            report.counts.compared++;
            if (forms.includes(engine)) {
              report.counts.matched++;
            } else {
              report.counts.disagreements++;
              report.disagreements.push({ verb: verb.infinitive, ...cell, engine, wiktionary: forms });
            }
          }
        }
      }
    }
  }
  return report;
}

export interface CrosscheckArgs {
  kaikki: string;
  out: string;
}

export function parseCrosscheckArgs(argv: readonly string[]): CrosscheckArgs {
  const flags = collectRawFlags(argv);
  const get = (name: string): string => {
    const v = flags.get(name);
    if (!v) throw new Error(`--${name} <absolute path> is required`);
    if (!path.isAbsolute(v)) throw new Error(`--${name} must be an absolute path, got '${v}'`);
    return v;
  };
  for (const name of flags.keys()) {
    if (name !== 'kaikki' && name !== 'out') throw new Error(`unknown flag --${name}`);
  }
  return { kaikki: get('kaikki'), out: get('out') };
}

/** Stream the JSONL and keep only verb entries whose word is on the list. */
async function loadEntries(file: string, words: ReadonlySet<string>): Promise<Map<string, KaikkiEntry[]>> {
  const out = new Map<string, KaikkiEntry[]>();
  const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    // Cheap prefilter before JSON.parse: the 450 MB extract is mostly other words.
    if (!line.includes('"pos": "verb"') && !line.includes('"pos":"verb"')) continue;
    let entry: KaikkiEntry;
    try {
      entry = JSON.parse(line) as KaikkiEntry;
    } catch {
      continue;
    }
    if (entry.pos !== 'verb' || typeof entry.word !== 'string' || !words.has(entry.word)) continue;
    if (!out.has(entry.word)) out.set(entry.word, []);
    out.get(entry.word)!.push(entry);
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseCrosscheckArgs(process.argv.slice(2));
  const entries = await loadEntries(args.kaikki, new Set(TR_VERBS.map((v) => v.infinitive)));
  const report = crossCheck(TR_VERBS, entries);
  mkdirSync(path.dirname(args.out), { recursive: true });
  writeFileSync(
    args.out,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), kaikki: args.kaikki, ...report }, null, 2)}\n`,
  );
  const c = report.counts;
  console.log(
    `${c.verbs} verbs, ${c.publishedCells} published cells: ${c.compared} compared ` +
      `(${c.matched} matched, ${c.disagreements} disagree), ${c.missingInWiktionary} missing in Wiktionary`,
  );
  if (report.verbsWithoutEntry.length) console.log(`no usable entry: ${report.verbsWithoutEntry.join(', ')}`);
  console.log(`report: ${args.out}`);
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
