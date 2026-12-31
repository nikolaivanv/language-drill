import {
  PHRASE_TOPIC_SKELETON,
  phraseTopicKey,
  type CefrLevel,
  type Language,
  type PhraseTopicSlug,
} from '@language-drill/shared';

import type { GrammarPoint } from './types';

type PhraseTopicSpec = Pick<
  GrammarPoint,
  'description' | 'examplesPositive' | 'examplesNegative' | 'commonErrors'
> & { slug: PhraseTopicSlug; level: CefrLevel; scenarioKeys?: readonly string[] };

/** Builds a language's `kind: 'phrases'` umbrellas, one per (skeleton slug × level). */
export function phraseTopics(
  language: Language,
  specs: readonly PhraseTopicSpec[],
): GrammarPoint[] {
  return specs.map(({ slug, level, scenarioKeys, ...content }) => {
    const nameEn = PHRASE_TOPIC_SKELETON.find((t) => t.slug === slug)?.nameEn ?? slug;
    return {
      key: phraseTopicKey(language, level, slug),
      kind: 'phrases',
      name: `${nameEn} (${level})`,
      cefrLevel: level,
      language,
      ...content,
      phrases: { skeletonSlug: slug, ...(scenarioKeys ? { scenarioKeys } : {}) },
    } as GrammarPoint;
  });
}
