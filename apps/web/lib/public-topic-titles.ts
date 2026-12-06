import type { PublicLanguage } from '@language-drill/shared';
import { LANGUAGE_LABEL } from './public-paths';

/**
 * The `<title>` of a public grammar topic page — what Google shows as the blue
 * link. NOT the article's H1, which stays the content's own title.
 *
 * Search Console (2026-12-06, 527 queries) showed how people actually search:
 *
 * - In English, with school-grammar terms and the language named:
 *   "spanish imperfect tense", "personal pronouns german", "definite and
 *   indefinite articles spanish". Never by CEFR level — the "(A2)" the title
 *   used to carry spent title width on something nobody types.
 * - With the target-language name where that IS the common name: "futuro
 *   simple", "präteritum sein und haben", "konjunktiv 2 vergangenheit",
 *   "adlaştırma".
 * - With the confusing word itself: "cuáles", "pero vs sino", "kennen vs
 *   wissen", "as if gibi".
 *
 * So the default is `{title} in {Language}`, and `SEARCH_TITLES` overrides the
 * topics whose content title does not use those words: an English term with
 * the native name beside it, real Turkish forms (`-den beri`) instead of the
 * curriculum's archiphoneme notation (`-DEn beri`, which no learner types),
 * and plain-English framing for constructions ("'As if' in Turkish").
 *
 * An override is the whole title (the language is already in it) — the root
 * template appends " · LangDrill". Keep overrides under ~60 characters, where
 * Google starts truncating. Keys are the URL slug; a slug that stops existing
 * just leaves a dead entry, never a broken page.
 */
const SEARCH_TITLES: Record<PublicLanguage, Record<string, string>> = {
  ES: {
    // Tenses and moods
    'a1-present-indicative-regular': 'Spanish present tense: regular -ar, -er, -ir verbs',
    'a1-present-yo-go': 'Spanish irregular yo forms (-go, -zco verbs)',
    'a2-present-irregular-stem-changes': 'Spanish stem-changing verbs (e→ie, o→ue, e→i)',
    'a2-preterite-regular': 'Spanish preterite: regular verbs (pretérito indefinido)',
    'a2-preterite-irregular': 'Spanish preterite: irregular verbs',
    'a2-preterite-yo-spelling': 'Spanish preterite yo forms: -qué, -gué, -cé spelling',
    'a2-imperfect': 'Spanish imperfect tense (pretérito imperfecto)',
    'a2-preterito-perfecto': 'Pretérito perfecto: the Spanish present perfect',
    'a2-estar-gerundio': 'Spanish present progressive: estar + gerundio',
    'a2-ir-a-future': 'Ir a + infinitive: the near future in Spanish',
    'b1-futuro-simple': 'Futuro simple: the Spanish simple future tense',
    'b1-conditional': 'Spanish conditional tense (condicional simple)',
    'b1-pluperfect': 'Spanish pluperfect (pluscuamperfecto)',
    'b1-past-narration': 'Preterite vs. imperfect in Spanish: telling a story',
    'b1-preterite-imperfect-meaning': 'Spanish verbs that change meaning in the preterite',
    'b1-present-subjunctive': 'Spanish present subjunctive (presente de subjuntivo)',
    'b2-past-subjunctive': 'Spanish imperfect subjunctive (past subjunctive)',
    'b2-conditional-perfect': 'Spanish conditional perfect (condicional compuesto)',
    'b2-compound-tenses': 'Spanish compound tenses with haber',
    'a2-imperative-affirmative': 'Spanish affirmative commands (imperativo)',
    'b1-imperative-negative-pronouns': 'Spanish negative commands and pronoun placement',
    'a2-si-present-conditional': 'Spanish si clauses with the present tense',
    'b2-complex-conditionals': 'Spanish past unreal conditionals (si hubiera…)',
    // Articles, nouns, adjectives, pronouns
    'a1-articles': 'Spanish definite and indefinite articles',
    'a2-articles-use': 'When to use articles in Spanish (and when not to)',
    'a1-gender-agreement': 'Spanish noun-adjective agreement',
    'a1-numbers-ordinals': 'Spanish cardinal and ordinal numbers',
    'a1-subject-pronouns': 'Spanish subject pronouns',
    'a1-possessives-atonic': 'Spanish possessive adjectives (mi, tu, su)',
    'a2-possessives-tonic': 'Spanish stressed possessives (mío, tuyo, suyo)',
    'a2-direct-object-pronouns': 'Spanish direct object pronouns (lo, la, los, las)',
    'a2-indirect-object-pronouns-se': 'Spanish indirect object pronouns (le, les, se)',
    'a2-reflexive-verbs': 'Spanish reflexive verbs',
    'a2-mente-adverbs': 'Spanish adverbs ending in -mente',
    'a1-gustar-basic': 'Gustar and verbs like gustar in Spanish',
    // Two points, two searches: comparing two things vs. ranking/extremes.
    'a2-comparatives-superlatives': 'Spanish comparatives: más que, tan como, mejor, peor',
    'b1-superlatives-comparisons': 'Spanish superlatives: el más… de and -ísimo',
    // Questions, linking words, clauses
    'a1-interrogatives': 'Spanish question words (qué, quién, dónde…)',
    'a1-negation-tampoco': 'Spanish negation: no, también and tampoco',
    'a2-indefinites-double-negation': 'Spanish double negatives (nada, nadie, nunca)',
    'a1-coordination-basic': 'Spanish conjunctions: y, o, pero, ni',
    'a2-connectors': 'Spanish connectors: por eso, entonces, e/u',
    'b2-causal-connectors': 'Ya que, puesto que, debido a que in Spanish',
    'b2-consecutives-intensity': 'Tan…que, tanto…que and result clauses in Spanish',
    'a2-temporal-clauses': 'Spanish time clauses: cuando, antes de, después de',
    'b1-reported-speech': 'Spanish reported speech (estilo indirecto)',
    'b1-passive-se': 'Passive and impersonal se in Spanish',
    'a2-hace-ago': 'How to say "ago" in Spanish: hace + time',
    'b1-llevar-time-expressions': 'Llevar and hace… que for duration in Spanish',
    'a2-exclamatives-impersonals': '¡Qué…! exclamations and weather phrases in Spanish',
    'b1-aspectual-periphrases': 'Spanish verb periphrases: dejar de, ponerse a, seguir',
    'b2-gerund-participle-constructions': 'Spanish gerund and participle clauses',
    'b2-quantifiers-advanced': 'Advanced Spanish quantifiers: cualquier(a), partitives',
    'b2-clitic-advanced': 'Advanced Spanish clitics: neuter lo and leísmo',
    'b2-cleft-sentences': 'Spanish cleft sentences with ser',
  },
  DE: {
    // Tenses and moods
    'a1-present-regular': 'German present tense: regular verbs',
    'a1-present-irregular': 'German present tense: sein, haben and stem-changing verbs',
    'a1-praeteritum-sein-haben': 'Präteritum of sein and haben in German (war, hatte)',
    'b1-praeteritum': 'German Präteritum (simple past): full conjugation',
    'a2-past-participle-formation': 'German past participle (Partizip II)',
    'a2-perfekt-with-haben': 'German Perfekt with haben',
    'a2-perfekt-with-sein': 'German Perfekt with sein: which verbs take sein',
    'b1-plusquamperfekt-nachdem': 'German Plusquamperfekt (past perfect) with nachdem',
    'b1-futur-i': 'German future tense (Futur I)',
    'b2-futur-ii': 'German future perfect (Futur II)',
    'a2-konjunktiv-ii-polite': 'German Konjunktiv II: polite requests (würde, hätte)',
    'b1-konjunktiv-ii-past': 'Konjunktiv II Vergangenheit: the German past subjunctive',
    'b2-konjunktiv-ii': 'German Konjunktiv II: all its uses',
    'b2-konjunktiv-i': 'Konjunktiv I in German: reported speech',
    'a1-imperative': 'German imperative (Sie, du, ihr)',
    'a1-modal-verbs-present': 'German modal verbs in the present tense',
    'a2-praeteritum-modals': 'German modal verbs in the Präteritum (konnte, musste)',
    'a2-passive-present': 'German passive voice (Vorgangspassiv): present tense',
    'b2-zustandspassiv': 'Zustandspassiv: the German sein-passive',
    'a2-separable-prefix-verbs': 'German separable verbs (trennbare Verben)',
    'a2-reflexive-verbs': 'German reflexive verbs',
    // Cases, articles, nouns, adjectives, pronouns
    'a1-articles-nominative': 'German articles: der, die, das, ein, kein',
    'a1-noun-gender': 'German noun gender: der, die or das?',
    'a1-plural-formation': 'German noun plurals',
    'a1-accusative': 'German accusative case (Akkusativ)',
    'a1-dative': 'German dative case (Dativ): forms and uses',
    'b1-genitive': 'German genitive case (Genitiv)',
    'b1-n-declension': 'German n-declension (weak masculine nouns)',
    'a2-adjective-declension-definite': 'German adjective endings after der, die, das',
    'a2-adjective-declension-indefinite': 'German adjective endings after ein, kein, mein',
    'a2-adjective-declension-zero': 'German adjective endings without an article',
    'a2-comparison': 'German comparative and superlative',
    'a1-personal-pronouns': 'German personal pronouns (Personalpronomen)',
    'a1-possessive-articles': 'German possessive articles (mein, dein, sein…)',
    'a1-numbers-ordinals': 'German numbers, ordinals and dates',
    // Prepositions
    'a2-akkusativ-prepositions': 'German accusative prepositions (durch, für, gegen…)',
    'a2-dativ-prepositions': 'German dative prepositions (aus, bei, mit, nach…)',
    'a2-two-way-prepositions-core': 'German two-way prepositions (Wechselpräpositionen)',
    'b1-two-way-prepositions': 'stellen/stehen, legen/liegen, hängen in German',
    'a2-destination-prepositions': 'Saying "to" in German: nach, zu, in, an, auf',
    'a1-temporal-prepositions': 'German time prepositions (am, um, im…)',
    // Word order, questions, linking words, clauses
    'a1-v2-word-order': 'German word order: the verb in second position',
    'a1-negation': 'German negation: nicht vs. kein',
    'a2-weil-deshalb': 'weil, denn, deshalb: giving reasons in German',
    'b1-reason-consequence-connectors': 'deshalb, deswegen, daher, darum in German',
    'b1-zu-infinitive': 'German infinitive with zu',
    'a2-wissen-kennen': 'wissen vs. kennen in German',
    'a2-wenn-als': 'wenn vs. als in German',
    'a2-nicht-sondern': 'aber vs. sondern in German',
  },
  TR: {
    // Tenses and moods
    'a1-present-continuous': 'Turkish present continuous tense: -iyor',
    'a1-dili-past': 'Turkish past tense: -dı / -di (görülen geçmiş zaman)',
    'a1-future': 'Turkish future tense: -ecek / -acak',
    'a2-aorist': 'Turkish aorist (geniş zaman): -ir / -ar',
    'a2-mis-evidential': 'Turkish -mış past (evidential, duyulan geçmiş zaman)',
    'b1-past-continuous-iyordu': 'Turkish past continuous: -iyordu',
    'a1-imperative': 'Turkish imperative (emir kipi)',
    'a2-optative': 'Turkish optative: -eyim / -elim (istek kipi)',
    'a2-ability-necessity': 'Ability and necessity in Turkish: -ebil, -meli',
    'b1-obligation-periphrases': 'Must and have to in Turkish: zorunda, gerek, lazım',
    'b1-real-conditional': 'Turkish conditional: -se / -sa (if clauses)',
    'b1-conditional-irrealis': 'Turkish unreal conditionals and wishes: -saydı',
    'b2-dir-generalizing': 'Turkish -dir for assumptions and general truths',
    // Sounds, suffixes, cases
    'a1-vowel-harmony': 'Turkish vowel harmony (ünlü uyumu)',
    'a1-stem-changes': 'Turkish consonant softening and vowel drop',
    'a2-suffix-order-buffers': 'Turkish suffix order and buffer letters (y, n, s)',
    'a1-plural-suffix': 'Turkish plural suffix: -ler / -lar',
    'a1-personal-suffixes': 'Turkish personal suffixes: "to be" endings (-im, -sin)',
    'a1-possessive-suffixes': 'Turkish possessive suffixes (iyelik ekleri)',
    'a1-genitive-possessive': 'Turkish genitive-possessive construction (isim tamlaması)',
    'a1-locative': 'Turkish locative case: -de / -da',
    'a1-ablative-dative': 'Turkish dative -e/-a and ablative -den/-dan',
    'a1-accusative-definite-object': 'Turkish accusative case: -ı, -i, -u, -ü',
    'a1-instrumental-ile': 'ile in Turkish: "with" and "and" (-le / -la)',
    'a2-with-without-li-siz': 'Turkish suffixes -lı and -sız ("with" and "without")',
    'b1-passive-voice': 'Turkish passive voice: -il / -in',
    'b1-causative-voice': 'Turkish causative suffixes: -dir, -t, -ir, -ar',
    'a1-comparative-superlative': 'Turkish comparative and superlative: daha, en',
    'a2-distributive': 'Turkish distributive numbers: birer, ikişer',
    'a2-enumerator-tane': 'tane: counting things in Turkish',
    'a2-pekistirme': 'Turkish intensifying reduplication (pekiştirme)',
    // Questions and negation
    'a1-questions': 'Turkish questions: mi / mı and question words',
    'a1-negation': 'Turkish verb negation: -me / -ma',
    'a1-degil': 'değil: negating nouns and adjectives in Turkish',
    'a1-var-yok': 'var and yok in Turkish: "there is" and "have"',
    // Postpositions and time
    'a1-postpositions-once-sonra': '"Before" and "after" in Turkish: -den önce, -den sonra',
    'a1-dan-a-kadar': '"From … until" in Turkish: -den … -e kadar',
    'a1-beri-dir': '"Since" and "for" in Turkish: -den beri, -dir',
    'a1-gore-bence': '"According to" in Turkish: -e göre, bence',
    'a1-clock-time-dates': 'Telling the time and dates in Turkish',
    'a2-gibi-kadar': 'gibi and kadar in Turkish: "like" and "as … as"',
    // Clauses and linking words
    'a2-nominalization': 'Turkish verbal nouns: -me, -mek, -iş (adlaştırma)',
    'a2-relative-an': 'Turkish relative clauses with -an / -en',
    'b1-participles-dik-acak': 'Turkish relative clauses with -dik / -ecek',
    'a1-ki-relativizer': 'Turkish -ki and -deki',
    'a2-converb-temporal': '"Before" and "after doing" in Turkish: -meden, -dikten',
    'b1-converb-while-yken': '"While" in Turkish: -ken',
    'b1-when-converbs': '"When" in Turkish: -ince and -diğinde',
    'b1-since-converb': '"Since" in Turkish: -eli and -diğinden beri',
    'b1-reason-digi-icin': '"Because" in Turkish: -diği için',
    'a2-purpose-icin-uzere': '"In order to" in Turkish: -mek için, -mek üzere',
    'b2-as-if-gibi': '"As if" in Turkish: sanki … -miş gibi',
    'b2-proportion-assoon': '"The more…" and "as soon as" in Turkish: -dikçe, -ir…-mez',
    'a2-clitics-da-bile': 'de/da ("too") and bile ("even") in Turkish',
    'a2-reported-speech': 'Turkish reported speech with diye',
    'b2-reported-statements': 'Turkish indirect speech: -diğini söylemek',
  },
};

/**
 * The page `<title>` for a topic (before the root template's " · LangDrill").
 * `title` is the content's own title, used as `{title} in {Language}` when the
 * slug has no override.
 */
export function topicSearchTitle(lang: PublicLanguage, slug: string, title: string): string {
  return SEARCH_TITLES[lang][slug] ?? `${title} in ${LANGUAGE_LABEL[lang]}`;
}

/** Exposed for tests: every curated override. */
export const TOPIC_SEARCH_TITLE_OVERRIDES: Readonly<
  Record<PublicLanguage, Readonly<Record<string, string>>>
> = SEARCH_TITLES;
