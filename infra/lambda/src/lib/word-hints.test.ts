import { describe, it, expect, vi } from 'vitest';
import { resolveWordHints, maskPhraseSpan, evidenceWeightFromHints } from './word-hints';

const UNITS = [{ text: 'water', hintable: true, lemma: 'su' }];

describe('resolveWordHints', () => {
  it('returns cached units without generating, metering, or gating', async () => {
    const generate = vi.fn();
    const meter = vi.fn();
    const writeCache = vi.fn();
    const checkLimit = vi.fn();
    const res = await resolveWordHints({
      readCache: async () => UNITS,
      checkLimit, generate, writeCache, meter,
    });
    expect(res).toEqual({ units: UNITS, cached: true });
    expect(generate).not.toHaveBeenCalled();
    expect(meter).not.toHaveBeenCalled();
    expect(checkLimit).not.toHaveBeenCalled();
  });

  it('on miss: gates, generates, caches, meters', async () => {
    const order: string[] = [];
    const res = await resolveWordHints({
      readCache: async () => null,
      checkLimit: async () => { order.push('gate'); },
      generate: async () => { order.push('gen'); return UNITS; },
      writeCache: async () => { order.push('cache'); },
      meter: async () => { order.push('meter'); },
    });
    expect(res).toEqual({ units: UNITS, cached: false });
    expect(order).toEqual(['gate', 'gen', 'cache', 'meter']);
  });

  it('on empty generation: does NOT cache or meter (allows retry)', async () => {
    const writeCache = vi.fn();
    const meter = vi.fn();
    const res = await resolveWordHints({
      readCache: async () => null,
      checkLimit: async () => {},
      generate: async () => [],
      writeCache, meter,
    });
    expect(res).toEqual({ units: [], cached: false });
    expect(writeCache).not.toHaveBeenCalled();
    expect(meter).not.toHaveBeenCalled();
  });
});

describe('evidenceWeightFromHints', () => {
  it('no hints → 1.0', () => {
    expect(evidenceWeightFromHints(undefined)).toBe(1);
    expect(evidenceWeightFromHints({ wordsRevealed: 0, fullAnswerRevealed: false })).toBe(1);
  });
  it('per word −0.15, floored at 0.4', () => {
    expect(evidenceWeightFromHints({ wordsRevealed: 2, fullAnswerRevealed: false })).toBeCloseTo(0.7);
    expect(evidenceWeightFromHints({ wordsRevealed: 10, fullAnswerRevealed: false })).toBe(0.4);
  });
  it('full-answer reveal overrides to 0.1', () => {
    expect(evidenceWeightFromHints({ wordsRevealed: 1, fullAnswerRevealed: true })).toBe(0.1);
  });
});

describe('maskPhraseSpan', () => {
  const SRC = 'He played a lead role in the film';
  const SPAN = 'played a lead role';
  const U = [
    { text: 'He', hintable: true, lemma: 'o' },
    { text: ' played', hintable: true, lemma: 'oynamak' },
    { text: ' a', hintable: false },
    { text: ' lead', hintable: true, lemma: 'baş' },
    { text: ' role', hintable: true, lemma: 'rol' },
    { text: ' in the', hintable: false },
    { text: ' film', hintable: true, lemma: 'film' },
  ];

  it('masks units overlapping the span, keeps the rest', () => {
    const out = maskPhraseSpan(U, SRC, SPAN);
    expect(out.map((u) => u.hintable)).toEqual([true, false, false, false, false, false, true]);
    expect(out[1]).toEqual({ text: ' played', hintable: false });
  });

  it('falls back to word matching when units drifted from the source', () => {
    const drift = [
      { text: 'He', hintable: true, lemma: 'o' },
      { text: 'Played', hintable: true, lemma: 'oynamak' },
      { text: 'leading', hintable: true, lemma: 'x' },
      { text: 'Role', hintable: true, lemma: 'rol' },
      { text: 'film', hintable: true, lemma: 'film' },
    ];
    const out = maskPhraseSpan(drift, SRC, SPAN);
    expect(out.map((u) => u.hintable)).toEqual([true, false, true, false, true]);
  });

  it('is applied on cache hits and fresh generation without caching masked units', async () => {
    const phraseMask = { sourceText: SRC, englishSpan: SPAN };
    const hit = await resolveWordHints({
      readCache: async () => U, checkLimit: vi.fn(), generate: vi.fn(),
      writeCache: vi.fn(), meter: vi.fn(), phraseMask,
    });
    expect(hit.units[4].hintable).toBe(false);
    expect(hit.units[6].hintable).toBe(true);

    const writeCache = vi.fn();
    const fresh = await resolveWordHints({
      readCache: async () => null, checkLimit: async () => {}, generate: async () => U,
      writeCache, meter: async () => {}, phraseMask,
    });
    expect(fresh.units[3].hintable).toBe(false);
    expect(writeCache).toHaveBeenCalledWith(U);
  });
});
