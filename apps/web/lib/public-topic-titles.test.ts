import { describe, it, expect } from 'vitest';
import { resolveTheoryCategory, type PublicLanguage } from '@language-drill/shared';
import { topicSearchTitle, TOPIC_SEARCH_TITLE_OVERRIDES } from './public-topic-titles';
import { LANGUAGE_LABEL } from './public-paths';

const overrides = (Object.entries(TOPIC_SEARCH_TITLE_OVERRIDES) as [
  PublicLanguage,
  Readonly<Record<string, string>>,
][]).flatMap(([lang, byslug]) =>
  Object.entries(byslug).map(([slug, title]) => ({ lang, slug, title })),
);

describe('topicSearchTitle', () => {
  it('falls back to "<title> in <Language>" with no level', () => {
    expect(topicSearchTitle('DE', 'b2-mittelfeld-word-order', 'Mittelfeld word order')).toBe(
      'Mittelfeld word order in German',
    );
  });

  it('uses the curated override for its slug', () => {
    expect(topicSearchTitle('ES', 'a2-imperfect', 'The Imperfect Tense')).toBe(
      'Spanish imperfect tense (pretérito imperfecto)',
    );
  });

  it('does not leak an override across languages', () => {
    // `a1-imperative` exists in DE and TR with different overrides.
    expect(topicSearchTitle('DE', 'a1-imperative', 'x')).toMatch(/German/);
    expect(topicSearchTitle('TR', 'a1-imperative', 'x')).toMatch(/Turkish/);
  });
});

describe('TOPIC_SEARCH_TITLE_OVERRIDES', () => {
  it('has overrides to check', () => {
    expect(overrides.length).toBeGreaterThan(100);
  });

  // A typo'd slug fails silently at runtime (the fallback title renders), so
  // pin every key to a real grammar point: the public slug is the key minus
  // its language prefix, and only an unknown key resolves to `other` (no live
  // key is mapped there).
  it.each(overrides)('$lang/$slug names a real grammar point', ({ lang, slug }) => {
    expect(resolveTheoryCategory(`${lang.toLowerCase()}-${slug}`)).not.toBe('other');
  });

  // Searchers type the language ("imperfect tense spanish"); the root template
  // adds " · LangDrill" (12 chars) and Google truncates around 60–70.
  it.each(overrides)('$lang/$slug names the language and stays short', ({ lang, title }) => {
    expect(title).toContain(LANGUAGE_LABEL[lang]);
    expect(title.length).toBeLessThanOrEqual(58);
    expect(title).not.toMatch(/\b[ABC][12]\b/);
  });
});
