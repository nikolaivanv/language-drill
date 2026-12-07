import { describe, expect, it } from 'vitest';
import type { TrVerbEntry } from '@language-drill/shared';
import {
  crossCheck,
  extractKaikkiTables,
  kaikkiCellAt,
  parseCrosscheckArgs,
  type KaikkiEntry,
} from './crosscheck-tr-conjugation';

// Positions below are the row offsets observed in the real kaikki `gitmek` entry
// (Oct 2026 extract): table 0 row 0 = giderim, row 24 = gidiyorum, row 36 =
// gidiyordum, row 144 = gittim, row 202 = gidin; table 1 row 199 = gitme; table 3
// row 0 = gidemem. The tags on those rows are wrong (giderim is tagged
// third-person singular), which is why the mapper is positional.
describe('kaikkiCellAt', () => {
  it('maps the first aorist row of the positive table to aorist 1sg', () => {
    expect(kaikkiCellAt(0, 0)).toEqual({ section: 'aorist', person: '1sg', polarity: 'pos', question: false });
  });

  it('maps negative-table rows to negative cells', () => {
    expect(kaikkiCellAt(1, 24 + 5)).toEqual({
      section: 'present-continuous',
      person: '3pl',
      polarity: 'neg',
      question: false,
    });
    expect(kaikkiCellAt(1, 199)).toEqual({ section: 'imperative', person: '2sg', polarity: 'neg', question: false });
  });

  it('maps the potential / impotential aorist rows to the ability section', () => {
    expect(kaikkiCellAt(2, 3)).toEqual({ section: 'ability', person: '1pl', polarity: 'pos', question: false });
    expect(kaikkiCellAt(3, 0)).toEqual({ section: 'ability', person: '1sg', polarity: 'neg', question: false });
  });

  it('maps the remaining sections', () => {
    expect(kaikkiCellAt(0, 36 + 1)?.section).toBe('past-continuous');
    expect(kaikkiCellAt(0, 18 + 2)).toEqual({ section: 'real-conditional', person: '3sg', polarity: 'pos', question: false });
    expect(kaikkiCellAt(0, 48)?.section).toBe('reported-past');
    expect(kaikkiCellAt(0, 72)?.section).toBe('future');
    expect(kaikkiCellAt(0, 120)?.section).toBe('necessity');
    expect(kaikkiCellAt(0, 144)?.section).toBe('past');
    expect(kaikkiCellAt(0, 180)).toEqual({ section: 'optative', person: '1sg', polarity: 'pos', question: false });
    expect(kaikkiCellAt(0, 183)).toEqual({ section: 'optative', person: '1pl', polarity: 'pos', question: false });
    expect(kaikkiCellAt(0, 202)).toEqual({ section: 'imperative', person: '2pl', polarity: 'pos', question: false });
  });

  it('returns null for rows no page section shows', () => {
    expect(kaikkiCellAt(0, 6)).toBeNull(); // aorist + inferential copula (gidermişim)
    expect(kaikkiCellAt(0, 181)).toBeNull(); // optative 2sg (gidesin)
    expect(kaikkiCellAt(0, 198)).toBeNull(); // imperative 1sg ("-")
    expect(kaikkiCellAt(0, 209)).toBeNull(); // infinitive
    expect(kaikkiCellAt(2, 24)).toBeNull(); // potential -iyor (gidebiliyorum)
    expect(kaikkiCellAt(4, 0)).toBeNull(); // a fifth table (bilmek's -ebilmek set)
  });
});

/** A synthetic entry in the kaikki shape: 4 tables of 235 `conjugation` rows. */
function syntheticEntry(word: string, cells: Record<string, string> = {}): KaikkiEntry {
  const forms: KaikkiEntry['forms'] = [{ form: 'x', tags: ['present', 'singular', 'third-person'] }];
  const inf = [word, word.replace(/(m[ae]k)$/, 'me$1'), word.replace(/m[ae]k$/, 'ebilmek'), word.replace(/(m[ae]k)$/, 'eme$1')];
  for (let t = 0; t < 4; t++) {
    forms.push({ form: t === 1 ? 'negative' : 'no-table-tags', tags: ['table-tags'], source: 'conjugation' });
    forms.push({ form: 'tr-conj', tags: ['inflection-template'], source: 'conjugation' });
    for (let r = 0; r < 235; r++) {
      const form = r === 209 ? inf[t] : (cells[`${t}:${r}`] ?? `t${t}r${r}`);
      forms.push({ form, tags: ['aorist'], source: 'conjugation' });
    }
  }
  forms.push({ form: 'alt', tags: ['alternative'] });
  return { word, pos: 'verb', forms };
}

describe('extractKaikkiTables', () => {
  it('returns four tables of rows', () => {
    const tables = extractKaikkiTables(syntheticEntry('gelmek'));
    expect(tables).toHaveLength(4);
    expect(tables![0][0]).toBe('t0r0');
    expect(tables![3][209]).toBe('gelememek');
  });

  it('rejects an entry whose positive infinitive anchor does not match', () => {
    const e = syntheticEntry('gelmek');
    e.word = 'gitmek';
    expect(extractKaikkiTables(e)).toBeNull();
  });

  it('rejects an entry without conjugation tables', () => {
    expect(extractKaikkiTables({ word: 'gelmek', pos: 'verb', forms: [] })).toBeNull();
  });
});

const GEL: TrVerbEntry = {
  infinitive: 'gelmek',
  aorist: 'Ir',
  softens: false,
  slug: 'gelmek',
  gloss: 'to come',
  cefr: 'A1',
  pattern: 'regular',
  note: '',
};

describe('crossCheck', () => {
  it('counts matches, missing cells and disagreements', () => {
    const entry = syntheticEntry('gelmek', {
      '0:0': 'gelirim', // aorist 1sg — matches
      '0:1': 'gelersin', // aorist 2sg — disagrees with gelirsin
      '0:2': '-', // aorist 3sg — missing
    });
    const report = crossCheck([GEL], new Map([['gelmek', [entry]]]));
    expect(report.disagreements).toContainEqual({
      verb: 'gelmek',
      section: 'aorist',
      person: '2sg',
      polarity: 'pos',
      question: false,
      engine: 'gelirsin',
      wiktionary: ['gelersin'],
    });
    const aor1sg = report.disagreements.find((d) => d.section === 'aorist' && d.person === '1sg' && d.polarity === 'pos');
    expect(aor1sg).toBeUndefined();
    expect(report.counts.matched).toBeGreaterThanOrEqual(1);
    // Every question cell is missing (kaikki has none), plus the "-" cell.
    expect(report.counts.missingInWiktionary).toBeGreaterThan(0);
    expect(report.counts.compared).toBe(report.counts.matched + report.counts.disagreements);
    expect(report.counts.publishedCells).toBe(report.counts.compared + report.counts.missingInWiktionary);
  });

  it('matches when any entry for the word agrees', () => {
    const a = syntheticEntry('gelmek', { '0:0': 'gelerim' });
    const b = syntheticEntry('gelmek', { '0:0': 'gelirim' });
    const report = crossCheck([GEL], new Map([['gelmek', [a, b]]]));
    expect(report.disagreements.find((d) => d.section === 'aorist' && d.person === '1sg' && d.polarity === 'pos')).toBeUndefined();
  });

  it('reports verbs with no usable entry', () => {
    const report = crossCheck([GEL], new Map());
    expect(report.verbsWithoutEntry).toEqual(['gelmek']);
    expect(report.counts.compared).toBe(0);
  });
});

describe('parseCrosscheckArgs', () => {
  it('requires absolute --kaikki and --out', () => {
    expect(parseCrosscheckArgs(['--kaikki', '/a/b.jsonl', '--out', '/c/d.json'])).toEqual({
      kaikki: '/a/b.jsonl',
      out: '/c/d.json',
    });
    expect(() => parseCrosscheckArgs(['--kaikki', 'rel.jsonl', '--out', '/c/d.json'])).toThrow(/absolute/);
    expect(() => parseCrosscheckArgs(['--out', '/c/d.json'])).toThrow(/--kaikki/);
  });
});
