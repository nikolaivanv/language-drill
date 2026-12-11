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

/**
 * One curated phrase handed to the translation generator as a per-draft seed
 * (an approved `vocab_target` row of a phrases umbrella). Lives here, not in
 * `@language-drill/db`, so `@language-drill/ai` can type `GenerationSpec`
 * without importing db. `phrase` is the canonical lemma, `displayForm` the
 * learner-facing form with slots.
 */
export type PhraseTargetSeed = {
  targetId: string;
  phrase: string;
  displayForm: string;
  gloss: string;
  variants: string[];
  avoid: string[];
  /**
   * Which exercise of this phrase the draft is (0-based: approved exercises
   * already in the pool + this slot's position among the batch's slots for the
   * phrase). Picks a distinct per-call context directive, so the two
   * exercises of one phrase sit in different contexts — every draft is its own
   * Claude call, so a "vary across drafts" instruction would be inert. Set by
   * the seed picker; absent → occurrence 0.
   */
  occurrence?: number;
  /**
   * `sourceText` of this phrase's already-approved exercises in the cell
   * (capped), rendered as "write a different situation than". Absent/empty →
   * no such line.
   */
  existingSourceTexts?: string[];
};

/** Approved exercises a phrase needs before it counts as covered. */
export const PHRASE_EXERCISES_PER_TARGET = 2;
