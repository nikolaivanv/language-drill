import { describe, it, expect } from 'vitest';
import { CurriculumEntrySchema, CurriculumMapResponseSchema } from './curriculum';

const point = (over = {}) => ({
  key: 'tr-a1-vowel-harmony', name: 'Vowel harmony', cefrLevel: 'A1', order: 1,
  state: 'solid', errorProne: false, mastery: 0.9, confidence: 0.8, evidenceCount: 5,
  lastPracticedAt: '2026-06-10T00:00:00.000Z', recentErrorCount: 0,
  prereqKeys: [], prereqNames: [], prereqUnmet: false,
  compatibleTypes: [], hasTheory: false, errorSample: null, ...over,
});

describe('CurriculumMapResponseSchema', () => {
  it('parses a valid payload', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 1, total: 1, readyToAdvance: true, isPreview: false, points: [point()] }],
    });
    expect(r.success).toBe(true);
  });
  it('accepts null mastery/lastPracticedAt for not-started points', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 0, total: 1, readyToAdvance: false, isPreview: false,
        points: [point({ state: 'not-started', mastery: null, confidence: null, evidenceCount: 0, lastPracticedAt: null })] }],
    });
    expect(r.success).toBe(true);
  });
  it('rejects an unknown state', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 0, total: 1, readyToAdvance: false, isPreview: false, points: [point({ state: 'mastered' })] }],
    });
    expect(r.success).toBe(false);
  });
  it('parses a point with compatibleTypes, hasTheory, and errorSample', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 1, total: 1, readyToAdvance: true, isPreview: false,
        points: [point({ compatibleTypes: ['cloze', 'translation'], hasTheory: true, errorSample: { wrongText: 'x', correction: 'y' } })] }],
    });
    expect(r.success).toBe(true);
  });
  it('parses a point with null errorSample', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 0, total: 1, readyToAdvance: false, isPreview: false,
        points: [point({ compatibleTypes: [], hasTheory: false, errorSample: null })] }],
    });
    expect(r.success).toBe(true);
  });
  it('rejects an errorSample missing correction field', () => {
    const r = CurriculumMapResponseSchema.safeParse({
      language: 'TR', activeLevel: 'A1',
      levels: [{ level: 'A1', solidCount: 0, total: 1, readyToAdvance: false, isPreview: false,
        points: [point({ errorSample: { wrongText: 'x' } })] }],
    });
    expect(r.success).toBe(false);
  });
});

describe('CurriculumEntrySchema kind', () => {
  it('parses a phrases entry', () => {
    const r = CurriculumEntrySchema.safeParse({
      key: 'es-b1-phrases-restaurant-cafe', kind: 'phrases', name: 'Eating out', description: 'd',
      cefrLevel: 'B1', language: 'ES', examplesPositive: [], examplesNegative: [], commonErrors: [],
      prerequisiteKeys: [], targetOverride: null, clozeUnsuitable: false,
      sentenceConstructionSuitable: false, conjugationSuitable: false, coverageSpec: null,
      freeWritingRegister: null, exerciseTypes: ['translation'], constructionVariantIds: [],
    });
    expect(r.success).toBe(true);
  });
});
