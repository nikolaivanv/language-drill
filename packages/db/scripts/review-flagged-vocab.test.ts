import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { Language } from '@language-drill/shared';
import { flaggedWhere, formatFlaggedRow, parseLanguage, parseUmbrella } from './review-flagged-vocab';

describe('review-flagged-vocab parseLanguage', () => {
  it('defaults to ES', () => {
    expect(parseLanguage([])).toBe(Language.ES);
  });
  it('parses a valid learning language', () => {
    expect(parseLanguage(['--language', 'tr'])).toBe(Language.TR);
  });
  it('rejects EN', () => {
    expect(() => parseLanguage(['--language', 'en'])).toThrow();
  });
});

describe('formatFlaggedRow', () => {
  it('renders a compact review line', () => {
    const line = formatFlaggedRow({
      umbrellaKey: 'es-a1-vocab-food-drink',
      displayForm: 'la manzana',
      lemma: 'manzana',
      pos: 'noun',
      gloss: 'apple',
      tier: 'core',
      freqRank: 800,
      exampleSentence: 'Como una manzana.',
    });
    expect(line).toContain('es-a1-vocab-food-drink');
    expect(line).toContain('la manzana {noun} (manzana)');
    expect(line).toContain('manzana');
    expect(line).toContain('apple');
    expect(line).toContain('core');
    expect(line).toContain('800');
    expect(line).toContain('Como una manzana.');
  });

  it('shows rank as n/a when null', () => {
    const line = formatFlaggedRow({
      umbrellaKey: 'es-a1-vocab-food-drink',
      displayForm: 'el zumo',
      lemma: 'zumo',
      pos: null,
      gloss: 'juice',
      tier: 'extended',
      freqRank: null,
      exampleSentence: 'Bebo zumo.',
    });
    expect(line).toContain('n/a');
    expect(line).toContain('el zumo {?}');
  });
});

describe('formatFlaggedRow — phrase rows', () => {
  const phrase = {
    umbrellaKey: 'es-b1-phrases-restaurant-cafe',
    displayForm: 'pedir la cuenta',
    lemma: 'pedir la cuenta',
    pos: 'phrase',
    gloss: 'to ask for the bill',
    tier: 'core',
    freqRank: null,
    exampleSentence: '¿Pedimos la cuenta?',
  };

  it('prints variants and avoid (they are copied into every generated exercise)', () => {
    const line = formatFlaggedRow({ ...phrase, variants: ['traer la cuenta'], avoid: ['pedir el bill', 'pedir la factura'] });
    expect(line).toContain('variants: traer la cuenta');
    expect(line).toContain('avoid: pedir el bill; pedir la factura');
  });

  it('marks empty lists as (none)', () => {
    const line = formatFlaggedRow({ ...phrase, variants: [], avoid: [] });
    expect(line).toContain('variants: (none)');
    expect(line).toContain('avoid: (none)');
  });

  it('leaves vocab rows unchanged', () => {
    const line = formatFlaggedRow({ ...phrase, pos: 'noun', variants: ['x'], avoid: ['y'] });
    expect(line).not.toContain('variants:');
  });
});

describe('parseUmbrella', () => {
  it('is undefined when absent', () => {
    expect(parseUmbrella([], Language.ES)).toBeUndefined();
  });
  it('accepts a curriculum key of the selected language', () => {
    expect(parseUmbrella(['--umbrella', 'es-b1-phrases-restaurant-cafe'], Language.ES)).toBe(
      'es-b1-phrases-restaurant-cafe',
    );
  });
  it('rejects a missing value, an unknown key, and a key of another language', () => {
    expect(() => parseUmbrella(['--umbrella'], Language.ES)).toThrow(/requires a key/);
    expect(() => parseUmbrella(['--umbrella', '--approve-all'], Language.ES)).toThrow(/requires a key/);
    expect(() => parseUmbrella(['--umbrella', 'es-b1-phrases-nope'], Language.ES)).toThrow(/not a curriculum key/);
    expect(() => parseUmbrella(['--umbrella', 'es-b1-phrases-restaurant-cafe'], Language.TR)).toThrow(/ES key/);
  });
});

describe('flaggedWhere (listing and --approve-all share it)', () => {
  it('scopes to the umbrella when given', () => {
    const { params } = new PgDialect().sqlToQuery(flaggedWhere(Language.ES, 'es-b1-phrases-restaurant-cafe'));
    expect(params).toEqual(['ES', 'flagged', 'es-b1-phrases-restaurant-cafe']);
  });
  it('covers the whole language without one', () => {
    const { sql, params } = new PgDialect().sqlToQuery(flaggedWhere(Language.ES));
    expect(params).toEqual(['ES', 'flagged']);
    expect(sql).not.toContain('umbrella_key');
  });
});
