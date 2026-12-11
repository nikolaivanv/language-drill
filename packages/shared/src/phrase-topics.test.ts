import { describe, it, expect } from 'vitest';
import { PHRASE_TOPIC_SKELETON, phraseTopicKey } from './phrase-topics';

describe('phrase topic skeleton', () => {
  it('builds a lowercase topic key', () => {
    expect(phraseTopicKey('es', 'B1', 'restaurant-cafe')).toBe('es-b1-phrases-restaurant-cafe');
  });
  it('has unique kebab-case slugs', () => {
    const slugs = PHRASE_TOPIC_SKELETON.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
  it('only uses A2/B1/B2 levels', () => {
    for (const t of PHRASE_TOPIC_SKELETON) {
      expect(t.levels.length).toBeGreaterThan(0);
      for (const l of t.levels) expect(['A2', 'B1', 'B2']).toContain(l);
    }
  });
});
