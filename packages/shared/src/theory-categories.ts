/**
 * Curriculum-anchored category taxonomy for the theory library.
 *
 * A theory topic's category is not stored on the topic; it is *resolved* from
 * the topic's `grammarPointKey` (the curriculum `GrammarPoint.key`) via
 * `resolveTheoryCategory`. This keeps the taxonomy decoupled from the generated
 * content and lets the library re-bucket topics by editing the map here.
 *
 * `cases` and `morphology` were added beyond the original Spanish prototype's
 * category set so the Turkish-heavy live curriculum (locative / accusative /
 * genitive / dative cases, agglutinative suffixes) groups into meaningful
 * buckets rather than collapsing into `other`.
 *
 * The subject ids from `verbs` through `reported` (2026-12-07) were split out of
 * `syntax`, which had become a catch-all holding 40–50% of every language's
 * topics — connectors, relative clauses, comparatives, prepositions, passives
 * and reported speech in one list. The public grammar index groups by subject
 * (learners look grammar up by subject, not by CEFR level), and a single
 * 50-topic bucket defeated that. `syntax` now means word order and sentence
 * structure only (clefts, nominalisers, the German Mittelfeld, particles).
 *
 * `KEY_TO_CATEGORY` covers the curriculum entries that are currently live —
 * the ES A1/A2/B1/B2 grammar points and the full TR A1/A2/B1 grammar set. It
 * is expected to grow as more curriculum entries land: DE was added with the
 * 2026-07-12 curriculum re-enable, and non-`grammar` kinds
 * (`vocab`, `dictation`, `free-writing`) are intentionally omitted so they
 * fall through to `other`.
 */

/**
 * Stable category ids. Order here is intentional and mirrors the canonical
 * display order in `THEORY_CATEGORIES`, with `'other'` always last.
 */
export type TheoryCategoryId =
  | 'tenses'
  | 'moods'
  | 'verbs'
  | 'pairs'
  | 'pronouns'
  | 'articles'
  | 'cases'
  | 'prepositions'
  | 'questions'
  | 'comparison'
  | 'time'
  | 'connectors'
  | 'clauses'
  | 'reported'
  | 'syntax'
  | 'morphology'
  | 'orthography'
  | 'other';

export type TheoryCategory = Readonly<{
  id: TheoryCategoryId;
  label: string;
  order: number;
}>;

/** The bucket every unmapped or vocab-kind topic falls into. */
export const FALLBACK_CATEGORY_ID: TheoryCategoryId = 'other';

/**
 * Display metadata for every category, in canonical order. Labels are
 * lowercase to match the app's lowercase aesthetic. `order` is strictly
 * increasing and `'other'` sorts last.
 */
export const THEORY_CATEGORIES: readonly TheoryCategory[] = [
  { id: 'tenses', label: 'verb tenses', order: 1 },
  { id: 'moods', label: 'moods & conditionals', order: 2 },
  { id: 'verbs', label: 'verb constructions', order: 3 },
  { id: 'pairs', label: 'confusable pairs', order: 4 },
  { id: 'pronouns', label: 'pronouns', order: 5 },
  { id: 'articles', label: 'articles & gender', order: 6 },
  { id: 'cases', label: 'noun cases', order: 7 },
  { id: 'prepositions', label: 'prepositions & postpositions', order: 8 },
  { id: 'questions', label: 'questions & negation', order: 9 },
  { id: 'comparison', label: 'comparison & quantity', order: 10 },
  { id: 'time', label: 'time expressions', order: 11 },
  { id: 'connectors', label: 'linking words', order: 12 },
  { id: 'clauses', label: 'relative & subordinate clauses', order: 13 },
  { id: 'reported', label: 'reported speech & indirect questions', order: 14 },
  { id: 'syntax', label: 'sentence structure', order: 15 },
  { id: 'morphology', label: 'word morphology', order: 16 },
  { id: 'orthography', label: 'orthography', order: 17 },
  { id: 'other', label: 'other', order: 99 },
];

/** O(1) lookup table built once at module load from `THEORY_CATEGORIES`. */
const CATEGORY_BY_ID: ReadonlyMap<TheoryCategoryId, TheoryCategory> = new Map(
  THEORY_CATEGORIES.map((category) => [category.id, category]),
);

/**
 * Resolve a category's display metadata by id. Falls back to the `'other'`
 * entry if an unknown id is somehow passed (defensive — the union type should
 * prevent this at compile time).
 */
export function getTheoryCategory(id: TheoryCategoryId): TheoryCategory {
  return CATEGORY_BY_ID.get(id) ?? CATEGORY_BY_ID.get(FALLBACK_CATEGORY_ID)!;
}

/**
 * Maps a curriculum `grammarPointKey` to its theory category. Only the
 * currently-uncommented grammar entries are listed; vocab-kind keys are
 * intentionally omitted so they fall through to `FALLBACK_CATEGORY_ID`.
 */
const KEY_TO_CATEGORY: Readonly<Record<string, TheoryCategoryId>> = {
  // --- Spanish (A1) ---
  'es-a1-noun-gender': 'articles',
  'es-a1-noun-plural': 'morphology',
  'es-a1-gender-agreement': 'articles',
  'es-a1-articles': 'articles',
  'es-a1-demonstratives': 'pronouns',
  'es-a1-possessives-atonic': 'pronouns',
  'es-a1-subject-pronouns': 'pronouns',
  'es-a1-interrogatives': 'questions',
  'es-a1-present-indicative-regular': 'tenses',
  'es-a1-present-irregular-core': 'tenses',
  'es-a1-ser-estar-basic': 'pairs',
  'es-a1-hay-estar': 'pairs',
  'es-a1-gustar-basic': 'verbs',
  'es-a1-querer-poder-infinitive': 'verbs',
  'es-a1-numbers-ordinals': 'morphology',
  'es-a1-quantifiers-muy-mucho': 'pairs',
  'es-a1-negation-tampoco': 'questions',
  'es-a1-relative-que-basic': 'clauses',
  'es-a1-noun-modifiers-de': 'prepositions',
  'es-a1-coordination-basic': 'connectors',
  'es-a1-porque-para': 'connectors',
  'es-a1-prepositions-a-en': 'pairs',
  'es-a1-present-yo-go': 'tenses',
  'es-a1-locative-prepositions': 'prepositions',
  'es-a1-telling-time': 'time',

  // --- Spanish (A2) ---
  'es-a2-present-irregular-stem-changes': 'tenses',
  'es-a2-preterite-regular': 'tenses',
  'es-a2-preterite-irregular': 'tenses',
  'es-a2-imperfect': 'tenses',
  'es-a2-preterito-perfecto': 'tenses',
  'es-a2-imperative-affirmative': 'moods',
  'es-a2-estar-gerundio': 'tenses',
  'es-a2-ir-a-future': 'tenses',
  'es-a2-periphrases-obligation-aspect': 'verbs',
  'es-a2-direct-object-pronouns': 'pronouns',
  'es-a2-indirect-object-pronouns-se': 'pronouns',
  'es-a2-tonic-pronouns-prepositions': 'pronouns',
  'es-a2-personal-a': 'prepositions',
  'es-a2-reflexive-verbs': 'pronouns',
  'es-a2-gustar-type-verbs': 'verbs',
  'es-a2-articles-use': 'articles',
  'es-a2-possessives-tonic': 'pronouns',
  'es-a2-todo-otro-quantifiers': 'comparison',
  'es-a2-temporal-clauses': 'clauses',
  'es-a2-si-present-conditional': 'moods',
  'es-a2-exclamatives-impersonals': 'syntax',
  'es-a2-connectors': 'connectors',
  'es-a2-indefinites-double-negation': 'questions',
  'es-a2-por-para': 'pairs',
  'es-a2-mente-adverbs': 'morphology',
  'es-a2-adjective-apocopation': 'morphology',
  'es-a2-comparatives-superlatives': 'comparison',
  'es-a2-preterite-strong-stems': 'tenses',
  'es-a2-preterite-stem-spelling': 'tenses',
  'es-a2-preterite-yo-spelling': 'tenses',
  'es-a2-saber-poder-ability': 'pairs',
  'es-a2-hace-ago': 'time',
  'es-a2-cada-mismo': 'comparison',
  'es-a2-diacritic-pairs': 'orthography',

  // --- Spanish (B1/B2 grammar) ---
  'es-b1-present-subjunctive': 'moods',
  'es-b1-conditional': 'moods',
  'es-b1-llevar-time-expressions': 'time',
  'es-b1-relative-clauses': 'clauses',
  'es-b1-passive-se': 'verbs',
  'es-b2-past-subjunctive': 'moods',
  'es-b2-compound-tenses': 'tenses',
  'es-b2-conditional-perfect': 'moods',
  'es-b2-complex-conditionals': 'moods',
  'es-b2-remote-conditionals': 'moods',
  'es-b2-nuanced-ser-estar': 'pairs',

  // --- Spanish (B1 additions) ---
  'es-b1-futuro-simple': 'tenses',
  'es-b1-pluperfect': 'tenses',
  'es-b1-past-narration': 'tenses',
  'es-b1-imperative-negative-pronouns': 'moods',
  'es-b1-subjunctive-adverbial': 'moods',
  'es-b1-reported-speech': 'reported',
  'es-b1-deber-obligation-probability': 'pairs',
  'es-b1-aspectual-periphrases': 'verbs',
  'es-b1-verb-preposition-regime': 'prepositions',
  'es-b1-discourse-connectors': 'connectors',
  'es-b1-superlatives-comparisons': 'comparison',
  'es-b1-que-vs-cual': 'pairs',
  'es-b1-ser-estar-uses': 'pairs',
  'es-b1-indirect-questions': 'reported',
  'es-b1-nominalizers': 'syntax',
  'es-b1-impersonal-plural': 'verbs',
  'es-b1-reciprocal-se': 'pronouns',
  'es-b1-preterite-imperfect-meaning': 'tenses',
  'es-b1-collective-agreement': 'syntax',
  'es-b1-adjective-de-infinitive': 'verbs',
  'es-b1-influence-verbs-infinitive': 'verbs',
  'es-b1-ser-location-events': 'pairs',

  // --- Spanish (B2 additions) ---
  'es-b2-relative-clauses-advanced': 'clauses',
  'es-b2-subjunctive-compound': 'moods',
  'es-b2-subjunctive-negated-opinion': 'moods',
  'es-b2-subjunctive-temporal-concessive': 'moods',
  'es-b2-conditional-connectors': 'moods',
  'es-b2-passive-voice': 'verbs',
  'es-b2-verbs-of-change': 'verbs',
  'es-b2-se-middle-accidental': 'pronouns',
  'es-b2-clitic-advanced': 'pronouns',
  'es-b2-gerund-participle-constructions': 'clauses',
  'es-b2-consecutives-intensity': 'connectors',
  'es-b2-sino-adversatives': 'pairs',
  'es-b2-causal-connectors': 'connectors',
  'es-b2-lo-nominalizer': 'syntax',
  'es-b2-comparatives-advanced': 'comparison',
  'es-b2-quantifiers-advanced': 'comparison',
  'es-b2-cleft-sentences': 'syntax',
  'es-b2-appreciative-suffixes': 'morphology',
  'es-b2-conditional-conjecture': 'moods',
  'es-b2-reported-speech-backshift': 'reported',
  'es-b2-cuyo': 'clauses',
  'es-b2-nosotros-imperative': 'moods',
  'es-b2-aspectual-se': 'pronouns',
  'es-b2-gradual-gerund': 'verbs',
  'es-b2-perception-verbs': 'verbs',
  'es-b2-correlative-comparison': 'comparison',
  'es-b2-adjective-position': 'syntax',

  // --- German A1 ---
  'de-a1-present-regular': 'tenses',
  'de-a1-present-irregular': 'tenses',
  'de-a1-noun-gender': 'articles',
  'de-a1-plural-formation': 'morphology',
  'de-a1-articles-nominative': 'articles',
  'de-a1-accusative': 'cases',
  'de-a1-dative': 'cases',
  'de-a1-personal-pronouns': 'pronouns',
  'de-a1-possessive-articles': 'pronouns',
  'de-a1-questions': 'questions',
  'de-a1-v2-word-order': 'syntax',
  'de-a1-negation': 'questions',
  'de-a1-zero-article': 'articles',
  'de-a1-modal-verbs-present': 'verbs',
  'de-a1-imperative': 'moods',
  'de-a1-temporal-prepositions': 'cases',
  'de-a1-es-gibt': 'verbs',
  'de-a1-praeteritum-sein-haben': 'tenses',
  'de-a1-numbers-ordinals': 'morphology',
  // --- German A2 ---
  'de-a2-perfekt-with-haben': 'tenses',
  'de-a2-perfekt-with-sein': 'tenses',
  'de-a2-past-participle-formation': 'morphology',
  'de-a2-akkusativ-prepositions': 'cases',
  'de-a2-dativ-prepositions': 'cases',
  'de-a2-separable-prefix-verbs': 'morphology',
  'de-a2-two-way-prepositions-core': 'cases',
  'de-a2-adjective-declension-indefinite': 'morphology',
  'de-a2-adjective-declension-definite': 'morphology',
  'de-a2-adjective-declension-zero': 'morphology',
  'de-a2-weil-deshalb': 'connectors',
  'de-a2-dass-clauses': 'clauses',
  'de-a2-wenn-als': 'pairs',
  'de-a2-indirect-questions': 'reported',
  'de-a2-relative-clauses-nom-acc': 'clauses',
  'de-a2-reflexive-verbs': 'pronouns',
  'de-a2-praeteritum-modals': 'tenses',
  'de-a2-konjunktiv-ii-polite': 'moods',
  'de-a2-passive-present': 'verbs',
  'de-a2-verb-preposition-complements': 'prepositions',
  'de-a2-comparison': 'morphology',
  'de-a2-nicht-sondern': 'pairs',
  'de-a2-indefinite-pronouns-basic': 'pronouns',
  'de-a2-lassen': 'verbs',
  'de-a2-destination-prepositions': 'pairs',
  'de-a2-seit-present': 'tenses',
  'de-a2-wissen-kennen': 'pairs',
  'de-a2-demonstratives-welch': 'pronouns',
  'de-a2-dative-accusative-objects': 'syntax',
  'de-a2-measure-expressions': 'comparison',
  'de-a2-quantifiers-other': 'pronouns',
  // --- German B1 ---
  'de-b1-praeteritum': 'tenses',
  'de-b1-relative-pronouns': 'clauses',
  'de-b1-dass-clause-perfekt': 'clauses',
  'de-b1-two-way-prepositions': 'pairs',
  'de-b1-passive-werden': 'verbs',
  'de-b1-subordinate-conjunctions': 'clauses',
  'de-b1-plusquamperfekt-nachdem': 'tenses',
  'de-b1-futur-i': 'tenses',
  'de-b1-konjunktiv-ii-past': 'moods',
  'de-b1-zu-infinitive': 'clauses',
  'de-b1-um-zu-damit': 'clauses',
  'de-b1-statt-ohne-zu': 'clauses',
  'de-b1-two-part-conjunctions': 'connectors',
  'de-b1-genitive': 'cases',
  'de-b1-n-declension': 'morphology',
  'de-b1-adjectives-as-nouns': 'morphology',
  'de-b1-participles-as-adjectives': 'morphology',
  'de-b1-comparison-attributive': 'morphology',
  'de-b1-reason-consequence-connectors': 'connectors',
  'de-b1-es-expressions': 'syntax',
  'de-b1-modal-particles-basic': 'syntax',
  'de-b1-dative-reflexive-body': 'pronouns',
  'de-b1-hin-her': 'morphology',
  'de-b1-schon-noch-erst': 'pairs',
  'de-b1-progressive-equivalents': 'tenses',
  'de-b1-articles-use': 'articles',
  'de-b1-adjective-case-government': 'cases',
  // --- German B2 ---
  'de-b2-konjunktiv-ii': 'moods',
  'de-b2-genitive-prepositions': 'cases',
  'de-b2-konjunktiv-i': 'moods',
  'de-b2-extended-attributes': 'clauses',
  'de-b2-nominalization': 'syntax',
  'de-b2-zustandspassiv': 'pairs',
  'de-b2-passive-alternatives': 'verbs',
  'de-b2-subjective-modals': 'moods',
  'de-b2-modal-perfect-word-order': 'syntax',
  'de-b2-futur-ii': 'tenses',
  'de-b2-causal-connectors': 'connectors',
  'de-b2-temporal-connectors': 'connectors',
  'de-b2-conditional-connectors': 'connectors',
  'de-b2-concessive-connectors': 'connectors',
  'de-b2-consecutive-connectors': 'connectors',
  'de-b2-modal-connectors': 'connectors',
  'de-b2-adversative-connectors': 'connectors',
  'de-b2-dass-equivalents': 'clauses',
  'de-b2-relatives-advanced': 'clauses',
  'de-b2-noun-verb-collocations': 'verbs',
  'de-b2-fixed-prepositions': 'prepositions',
  'de-b2-indefinite-pronouns': 'pronouns',
  'de-b2-word-formation': 'morphology',
  'de-b2-mittelfeld-word-order': 'syntax',
  'de-b2-text-reference-words': 'connectors',
  'de-b2-modal-particles-advanced': 'syntax',
  'de-b2-verb-prefixes': 'morphology',
  // --- Turkish A1 ---
  'tr-a1-vowel-harmony': 'orthography',
  'tr-a1-stem-changes': 'orthography',
  'tr-a1-personal-suffixes': 'morphology',
  'tr-a1-plural-suffix': 'morphology',
  'tr-a1-locative': 'cases',
  'tr-a1-present-continuous': 'tenses',
  'tr-a1-negation': 'tenses',
  'tr-a1-dili-past': 'tenses',
  'tr-a1-future': 'tenses',
  'tr-a1-imperative': 'moods',
  'tr-a1-questions': 'questions',
  'tr-a1-degil': 'questions',
  'tr-a1-var-yok': 'verbs',
  'tr-a1-accusative-definite-object': 'cases',
  'tr-a1-ablative-dative': 'cases',
  'tr-a1-genitive-possessive': 'cases',
  'tr-a1-demonstratives': 'pronouns',
  'tr-a1-personal-pronouns': 'pronouns',
  'tr-a1-numbers-ordinals': 'morphology',
  'tr-a1-possessive-suffixes': 'morphology',
  'tr-a1-instrumental-ile': 'cases',
  'tr-a1-postpositions-once-sonra': 'prepositions',
  'tr-a1-dan-a-kadar': 'prepositions',
  'tr-a1-ki-relativizer': 'clauses',
  'tr-a1-gore-bence': 'prepositions',
  'tr-a1-beri-dir': 'time',
  'tr-a1-comparative-superlative': 'comparison',
  'tr-a1-clock-time-dates': 'time',

  // --- Turkish A2 ---
  'tr-a2-indefinite-compound': 'morphology',
  'tr-a2-suffix-order-buffers': 'morphology',
  'tr-a2-optative': 'moods',
  'tr-a2-indefinite-pronouns': 'pronouns',
  'tr-a2-consonant-doubling': 'orthography',
  'tr-a2-reflexive-reciprocal-pronouns': 'pronouns',
  'tr-a2-distributive': 'morphology',
  'tr-a2-mis-evidential': 'tenses',
  'tr-a2-aorist': 'tenses',
  'tr-a2-ability-necessity': 'moods',
  'tr-a2-converbs': 'clauses',
  'tr-a2-converb-temporal': 'clauses',
  'tr-a2-nominalization': 'clauses',
  'tr-a2-relative-an': 'clauses',
  'tr-a2-gibi-kadar': 'comparison',
  'tr-a2-correlative-conjunctions': 'connectors',
  'tr-a2-causal-connectors': 'connectors',
  'tr-a2-adversative-connectors': 'connectors',
  'tr-a2-possessive-case-stacking': 'morphology',
  'tr-a2-ca-suffix': 'morphology',
  'tr-a2-pekistirme': 'morphology',
  'tr-a2-purpose-icin-uzere': 'clauses',
  'tr-a2-reported-speech': 'reported',
  // A2 G&K reverse-audit additions (2026-07-10)
  'tr-a2-spatial-postpositions': 'prepositions',
  'tr-a2-past-copula': 'tenses',
  'tr-a2-clitics-da-bile': 'syntax',
  'tr-a2-with-without-li-siz': 'morphology',
  'tr-a2-enumerator-tane': 'comparison',
  'tr-a2-plural-extended-uses': 'morphology',

  // --- Turkish B1 ---
  'tr-b1-past-continuous-iyordu': 'tenses',
  'tr-b1-real-conditional': 'moods',
  'tr-b1-conditional-irrealis': 'moods',
  'tr-b1-obligation-periphrases': 'moods',
  // Verbal voice is derivational morphology on the stem (no dedicated "voice"
  // bucket), so causative/passive/reflexive/reciprocal group under morphology
  // rather than the finite-form "verb tenses" bucket.
  'tr-b1-causative-voice': 'morphology',
  'tr-b1-passive-voice': 'morphology',
  'tr-b1-reflexive-voice-kendi': 'morphology',
  'tr-b1-reciprocal-voice': 'morphology',
  'tr-b1-converb-while-yken': 'clauses',
  'tr-b1-since-converb': 'clauses',
  'tr-b1-participles-dik-acak': 'clauses',
  // B1 G&K reverse-audit additions (2026-07-10)
  'tr-b1-copula-ol': 'verbs',
  'tr-b1-olarak': 'prepositions',
  'tr-b1-abstract-postpositions': 'prepositions',
  'tr-b1-reason-digi-icin': 'clauses',
  'tr-b1-when-converbs': 'clauses',

  // --- Turkish B2 ---
  'tr-b2-participle-aorist': 'clauses',
  'tr-b2-participle-mis': 'clauses',
  'tr-b2-converb-until': 'clauses',
  'tr-b2-compound-past-hikaye': 'tenses',
  'tr-b2-compound-evidential-rivayet': 'tenses',
  'tr-b2-proportion-assoon': 'clauses',
  'tr-b2-duration-throughout': 'time',
  'tr-b2-reported-statements': 'reported',
  'tr-b2-reported-questions': 'reported',
  'tr-b2-reported-directives': 'reported',
  // Combined voice is derivational morphology on the stem (like the B1 voices).
  'tr-b2-double-voice': 'morphology',
  'tr-b2-concessive': 'connectors',
  'tr-b2-instead-of': 'clauses',
  'tr-b2-conditional-formal': 'moods',
  'tr-b2-aspectual-verbs': 'verbs',
  // Generalizing/assumption -DIr is epistemic modality; "as if" is a clause.
  'tr-b2-dir-generalizing': 'moods',
  'tr-b2-as-if-gibi': 'clauses',
};

/**
 * A short, stable hash of the whole taxonomy — the category list AND every
 * key→category binding. It changes exactly when a topic's category could.
 *
 * Why it exists: the public grammar pages read each topic's category from the
 * API's topic list, and the web app keeps that list in Vercel's Data Cache for
 * a day. That cache survives deployments (rendered pages do not), so after a
 * taxonomy change the fresh pages would keep grouping by the OLD categories
 * until the entry expired. The web app puts this value in the list URL, so a
 * changed taxonomy is a different cache key and the first request after the
 * deploy fetches fresh data — no manual purge, nothing to remember. The API
 * ignores the parameter.
 */
export const THEORY_TAXONOMY_FINGERPRINT: string = fnv1a32(
  JSON.stringify([THEORY_CATEGORIES, Object.entries(KEY_TO_CATEGORY).sort()]),
);

/** FNV-1a, 32-bit, as 8 hex chars. A cache key, not a security boundary. */
function fnv1a32(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Resolve the theory category for a topic from its curriculum
 * `grammarPointKey`. Returns `FALLBACK_CATEGORY_ID` (`'other'`) for `null`,
 * `undefined`, or any key not present in `KEY_TO_CATEGORY`.
 */
export function resolveTheoryCategory(
  grammarPointKey: string | null | undefined,
): TheoryCategoryId {
  if (grammarPointKey == null) return FALLBACK_CATEGORY_ID;
  return KEY_TO_CATEGORY[grammarPointKey] ?? FALLBACK_CATEGORY_ID;
}
