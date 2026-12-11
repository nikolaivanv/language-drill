/**
 * Fixed topic skeleton for the Phrases practice area. Each (language, level,
 * topic) cell becomes one `kind: 'phrases'` curriculum umbrella.
 */
export const PHRASE_TOPIC_SKELETON = [
  { slug: 'restaurant-cafe', nameEn: 'Eating out', levels: ['A2', 'B1', 'B2'] },
  { slug: 'travel-transport', nameEn: 'Getting around', levels: ['A2', 'B1', 'B2'] },
  { slug: 'shopping-returns', nameEn: 'Shopping and returns', levels: ['A2', 'B1'] },
  { slug: 'health-doctor', nameEn: 'Health and the doctor', levels: ['A2', 'B1', 'B2'] },
  { slug: 'home-renting', nameEn: 'Home and renting', levels: ['A2', 'B1', 'B2'] },
  { slug: 'social-plans', nameEn: 'Making plans and invitations', levels: ['A2', 'B1'] },
  { slug: 'work-career', nameEn: 'Work', levels: ['B1', 'B2'] },
  { slug: 'films-media', nameEn: 'Films, books and media', levels: ['B1', 'B2'] },
  { slug: 'storytelling', nameEn: 'Telling a story', levels: ['B1', 'B2'] },
  { slug: 'opinions-discussion', nameEn: 'Giving opinions', levels: ['B1', 'B2'] },
  { slug: 'problems-complaints', nameEn: 'Problems and complaints', levels: ['B1', 'B2'] },
] as const;

export type PhraseTopicSlug = (typeof PHRASE_TOPIC_SKELETON)[number]['slug'];

/** Curriculum key for a phrases umbrella, e.g. `es-b1-phrases-restaurant-cafe`. */
export function phraseTopicKey(language: string, level: string, slug: PhraseTopicSlug): string {
  return `${language.toLowerCase()}-${level.toLowerCase()}-phrases-${slug}`;
}
