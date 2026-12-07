import { describe, expect, it } from 'vitest';
import { conjugate } from './conjugate';
import { isPublishedCell } from './published';
import { TR_CONJUGATION_FIXTURE } from './fixture';
import { TR_SECTIONS } from './sections';
import type { TrPerson, TrPolarity, TrSectionId, TrVerbLexeme } from './types';

const lex = (inf: string): TrVerbLexeme => {
  const entry = TR_CONJUGATION_FIXTURE[inf];
  if (!entry) throw new Error(`no fixture lexeme for ${inf}`);
  return entry.lexeme;
};

const fixtureCells = Object.entries(TR_CONJUGATION_FIXTURE).flatMap(([inf, { cells }]) =>
  cells.map(([section, person, polarity, question, form]) => ({
    inf,
    section,
    person,
    polarity,
    question,
    form,
  })),
);

describe('conjugate — hand-written G&K fixture', () => {
  it('covers 13 verbs', () => {
    expect(Object.keys(TR_CONJUGATION_FIXTURE)).toHaveLength(13);
  });

  it.each(fixtureCells)(
    '$inf $section $person $polarity q=$question → $form',
    ({ inf, section, person, polarity, question, form }) => {
      expect(conjugate(lex(inf), section, person, polarity, question)).toBe(form);
    },
  );
});

describe('conjugate — pinned cases', () => {
  const pinned: Array<[string, TrSectionId, TrPerson, TrPolarity, boolean, string]> = [
    ['gitmek', 'past', '2sg', 'pos', true, 'gittin mi'],
    ['gitmek', 'present-continuous', '2sg', 'pos', true, 'gidiyor musun'],
    ['gitmek', 'present-continuous', '3pl', 'pos', true, 'gidiyorlar mı'],
    ['gitmek', 'past-continuous', '1sg', 'pos', true, 'gidiyor muydum'],
    ['gitmek', 'past-continuous', '3pl', 'pos', false, 'gidiyorlardı'],
    ['gitmek', 'future', '1sg', 'pos', false, 'gideceğim'],
    ['gelmek', 'aorist', '1sg', 'neg', false, 'gelmem'],
    ['gelmek', 'aorist', '1pl', 'neg', false, 'gelmeyiz'],
    ['gelmek', 'aorist', '2sg', 'neg', true, 'gelmez misin'],
    ['gitmek', 'aorist', '3sg', 'pos', false, 'gider'],
    ['konuşmak', 'aorist', '1sg', 'pos', false, 'konuşurum'],
    ['beklemek', 'present-continuous', '1sg', 'pos', false, 'bekliyorum'],
    ['yemek', 'present-continuous', '1sg', 'pos', false, 'yiyorum'],
    ['demek', 'future', '3sg', 'pos', false, 'diyecek'],
    ['gitmek', 'ability', '1sg', 'neg', false, 'gidemem'],
    ['gitmek', 'ability', '2sg', 'pos', true, 'gidebilir misin'],
    ['gitmek', 'necessity', '1sg', 'pos', true, 'gitmeli miyim'],
    ['gitmek', 'optative', '1pl', 'pos', true, 'gidelim mi'],
    ['gitmek', 'imperative', '2pl', 'neg', false, 'gitmeyin'],
    ['gitmek', 'real-conditional', '1sg', 'neg', false, 'gitmezsem'],
    ['gitmek', 'reported-past', '1sg', 'pos', true, 'gitmiş miyim'],
    ['yardım etmek', 'present-continuous', '2sg', 'neg', true, 'yardım etmiyor musun'],
  ];

  it.each(pinned)('%s %s %s %s q=%s → %s', (inf, section, person, polarity, question, form) => {
    expect(conjugate(lex(inf), section, person, polarity, question)).toBe(form);
  });
});

describe('conjugate — cells a section does not show', () => {
  const git = lex('gitmek');

  it('rejects persons outside the section', () => {
    expect(() => conjugate(git, 'imperative', '1sg', 'pos', false)).toThrow(RangeError);
    expect(() => conjugate(git, 'imperative', '3sg', 'neg', false)).toThrow(RangeError);
    expect(() => conjugate(git, 'optative', '3sg', 'pos', false)).toThrow(RangeError);
    expect(() => conjugate(git, 'optative', '2sg', 'pos', true)).toThrow(RangeError);
  });

  it('rejects questions where the section has none', () => {
    expect(() => conjugate(git, 'imperative', '2sg', 'pos', true)).toThrow(RangeError);
    expect(() => conjugate(git, 'imperative', '2pl', 'neg', true)).toThrow(RangeError);
    expect(() => conjugate(git, 'real-conditional', '1sg', 'pos', true)).toThrow(RangeError);
    expect(() => conjugate(git, 'real-conditional', '3pl', 'neg', true)).toThrow(RangeError);
  });

  it('fixture never contains a cell the section hides', () => {
    for (const { section, person, question } of fixtureCells) {
      const spec = TR_SECTIONS.find((s) => s.id === section)!;
      expect(spec.persons).toContain(person);
      if (question) expect(spec.hasQuestion).toBe(true);
    }
  });
});

describe('TR_SECTIONS', () => {
  it('lists the eleven sections in page order', () => {
    expect(TR_SECTIONS.map((s) => s.id)).toEqual([
      'present-continuous',
      'past',
      'future',
      'imperative',
      'aorist',
      'reported-past',
      'optative',
      'ability',
      'necessity',
      'past-continuous',
      'real-conditional',
    ]);
  });

  it('derives every topic slug from its grammar point key', () => {
    for (const s of TR_SECTIONS) expect(s.topicSlug).toBe(s.grammarPointKey.replace(/^tr-/, ''));
  });

  it('matches the spec cell table', () => {
    const by = Object.fromEntries(TR_SECTIONS.map((s) => [s.id, s]));
    expect(by.imperative).toMatchObject({ persons: ['2sg', '2pl'], hasQuestion: false });
    expect(by.optative).toMatchObject({ persons: ['1sg', '1pl'], hasQuestion: true });
    expect(by['real-conditional']).toMatchObject({ hasQuestion: false });
    expect(by['real-conditional']!.persons).toHaveLength(6);
    expect(by.ability!.grammarPointKey).toBe('tr-a2-ability-necessity');
    expect(by.necessity!.grammarPointKey).toBe('tr-a2-ability-necessity');
    for (const id of ['ability', 'necessity', 'present-continuous', 'past', 'future', 'aorist', 'reported-past', 'past-continuous']) {
      expect(by[id]).toMatchObject({ persons: ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'], hasQuestion: true });
    }
  });
});

describe('isPublishedCell', () => {
  it('hides the unsettled de-/ye- 2pl positive imperative', () => {
    expect(isPublishedCell(lex('yemek'), 'imperative', '2pl', 'pos', false)).toBe(false);
    expect(isPublishedCell(lex('demek'), 'imperative', '2pl', 'pos', false)).toBe(false);
  });

  it('publishes the settled neighbours', () => {
    expect(isPublishedCell(lex('yemek'), 'imperative', '2pl', 'neg', false)).toBe(true);
    expect(isPublishedCell(lex('yemek'), 'imperative', '2sg', 'pos', false)).toBe(true);
    expect(isPublishedCell(lex('gitmek'), 'imperative', '2pl', 'pos', false)).toBe(true);
  });

  it('rejects cells the section does not show', () => {
    expect(isPublishedCell(lex('gitmek'), 'imperative', '1sg', 'pos', false)).toBe(false);
    expect(isPublishedCell(lex('gitmek'), 'real-conditional', '1sg', 'pos', true)).toBe(false);
  });

  it('publishes every fixture cell (the fixture omits exactly the unsettled cells)', () => {
    for (const { inf, section, person, polarity, question } of fixtureCells) {
      expect(isPublishedCell(lex(inf), section, person, polarity, question)).toBe(true);
    }
  });
});
