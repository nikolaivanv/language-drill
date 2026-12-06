import { describe, it, expect } from 'vitest';
import type { PublicTopicSummary } from '@language-drill/api-client';
import {
  groupTopicsBySubject,
  sameSubjectTopics,
  subjectIdFor,
  subjectLabel,
} from './public-grammar-subjects';

const topic = (over: Partial<PublicTopicSummary>): PublicTopicSummary => ({
  id: 'a2-preterite',
  title: 'Preterite',
  cefr: 'A2',
  subtitle: 'Finished events.',
  category: 'tenses',
  order: 3,
  hasConjugationDrill: false,
  ...over,
});

describe('groupTopicsBySubject', () => {
  it('orders subjects by the shared taxonomy and drops empty ones', () => {
    const groups = groupTopicsBySubject([
      topic({ id: 'x', category: 'connectors' }),
      topic({ id: 'y', category: 'tenses' }),
      topic({ id: 'z', category: 'pronouns' }),
    ]);
    expect(groups.map((g) => g.id)).toEqual(['tenses', 'pronouns', 'connectors']);
    expect(groups[0].label).toBe('Verb tenses');
  });

  it('sorts within a subject easiest level first, then curriculum order', () => {
    const groups = groupTopicsBySubject([
      topic({ id: 'b1-futuro', cefr: 'B1', order: 1 }),
      topic({ id: 'a2-late', cefr: 'A2', order: 9 }),
      topic({ id: 'a2-early', cefr: 'A2', order: 2 }),
      topic({ id: 'a1-present', cefr: 'A1', order: 50 }),
    ]);
    expect(groups[0].topics.map((t) => t.id)).toEqual([
      'a1-present', 'a2-early', 'a2-late', 'b1-futuro',
    ]);
  });

  it('puts a null order last within a level and breaks ties by title', () => {
    const groups = groupTopicsBySubject([
      topic({ id: 'z', order: null, title: 'Zebra' }),
      topic({ id: 'a', order: null, title: 'Apple' }),
      topic({ id: 'm', order: 5, title: 'Middle' }),
    ]);
    expect(groups[0].topics.map((t) => t.id)).toEqual(['m', 'a', 'z']);
  });

  // The wire types `category` as a plain string: an id this build does not
  // know must still land somewhere reachable, not vanish from the hub.
  it("files an unknown category under 'other' instead of dropping it", () => {
    const groups = groupTopicsBySubject([topic({ category: 'not-a-category' })]);
    expect(groups.map((g) => g.id)).toEqual(['other']);
  });
});

describe('sameSubjectTopics', () => {
  it('keeps only the subject, in subject order', () => {
    const topics = [
      topic({ id: 'b1', cefr: 'B1', category: 'tenses' }),
      topic({ id: 'pron', category: 'pronouns' }),
      topic({ id: 'a1', cefr: 'A1', category: 'tenses' }),
    ];
    expect(sameSubjectTopics(topics, 'tenses').map((t) => t.id)).toEqual(['a1', 'b1']);
  });
});

describe('subject ids and labels', () => {
  it('sentence-cases the taxonomy label for public headings', () => {
    expect(subjectLabel('reported')).toBe('Reported speech & indirect questions');
  });

  it('passes known ids through and maps unknown ones to other', () => {
    expect(subjectIdFor('clauses')).toBe('clauses');
    expect(subjectIdFor('syntaxx')).toBe('other');
  });
});
