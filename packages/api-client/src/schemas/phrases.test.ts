import { describe, expect, it } from 'vitest';
import { PhraseTopicsResponseSchema, PhraseTopicDetailSchema } from './phrases';
import { EvaluationResultSchema } from './exercise';

describe('phrases schemas', () => {
  it('parses a topics response', () => {
    const parsed = PhraseTopicsResponseSchema.parse({
      topics: [
        {
          key: 'es-b1-phrases-restaurant-cafe', name: 'Eating out', cefrLevel: 'B1',
          skeletonSlug: 'restaurant', scenarioKeys: ['order'],
          total: 20, available: 12, practiced: 5, strong: 2,
        },
        {
          key: 'es-b1-phrases-x', name: 'X', cefrLevel: 'B1',
          skeletonSlug: null, scenarioKeys: [], total: 1, available: 0, practiced: 0, strong: 0,
        },
      ],
    });
    expect(parsed.topics[0].strong).toBe(2);
    expect(parsed.topics[1].skeletonSlug).toBeNull();
  });

  it('parses a topic detail', () => {
    const parsed = PhraseTopicDetailSchema.parse({
      key: 'es-b1-phrases-restaurant-cafe', name: 'Eating out', description: 'd', cefrLevel: 'B1',
      scenarioKeys: [],
      phrases: [
        {
          id: 'a', displayForm: 'la cuenta, por favor', gloss: 'the bill, please',
          variants: ['la cuenta'], avoid: ['el billete'], exampleSentence: 'La cuenta, por favor.',
          state: 'practiced-strong',
        },
      ],
    });
    expect(parsed.phrases[0].state).toBe('practiced-strong');
  });

  it('rejects an invalid phrase state', () => {
    expect(() =>
      PhraseTopicDetailSchema.parse({
        key: 'k', name: 'n', description: 'd', cefrLevel: 'B1', scenarioKeys: [],
        phrases: [{ id: 'a', displayForm: 'a', gloss: 'a', variants: [], avoid: [], exampleSentence: 'a', state: 'bogus' }],
      }),
    ).toThrow();
  });
});

describe('EvaluationResultSchema phraseUse', () => {
  const base = {
    score: 1, grammarAccuracy: 1, vocabularyRange: 'A1', taskAchievement: 1,
    feedback: 'ok', errors: [], estimatedCefrEvidence: 'A1',
  };
  it('keeps phraseUse', () => {
    expect(EvaluationResultSchema.parse({ ...base, phraseUse: 'avoided' }).phraseUse).toBe('avoided');
  });
  it('parses without phraseUse', () => {
    expect(EvaluationResultSchema.parse(base).phraseUse).toBeUndefined();
  });
  it('rejects an unknown phraseUse', () => {
    expect(() => EvaluationResultSchema.parse({ ...base, phraseUse: 'maybe' })).toThrow();
  });
});
