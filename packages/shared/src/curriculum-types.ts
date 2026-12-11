/**
 * Phase 4 break-the-cycle: the `GrammarPoint` and `CurriculumCefrLevel` types
 * live here in `@language-drill/shared` (rather than in `@language-drill/db`)
 * so `@language-drill/ai` can reference them without depending on `db`. The
 * curriculum DATA (`esCurriculum`, `getGrammarPoint`, etc.) still lives in
 * `db`, where it's read alongside the Drizzle schema.
 *
 * Pre-Phase-4 these types lived in `packages/db/src/curriculum/types.ts`;
 * that file now re-exports from this module for back-compat.
 */

import type { CefrLevel, ExerciseType } from './index';
import type { LearningLanguage } from './onboarding';
import type { CoverageSpec } from './coverage';
import type { VocabGroup } from './vocab-pos';
import type { PhraseTopicSlug } from './phrase-topics';

/**
 * The CEFR levels covered by the round-1 curriculum. C1/C2 are intentionally
 * out of scope per Requirement 1.4 — extend this when higher levels ship.
 */
export type CurriculumCefrLevel = Extract<CefrLevel, 'A1' | 'A2' | 'B1' | 'B2'>;

/**
 * One entry in the per-language curriculum: the typed contract every
 * `curriculum/{es,de,tr}.ts` module compiles against and the Phase 2 generator
 * imports as plain data.
 *
 * Frozen-shape `Readonly<...>` so consumers cannot mutate cross-module state at
 * runtime. The `kind` discriminator branches the generator's prompt strategy:
 *
 *   - `'grammar'` — a real grammar point. Phase 2 prompt builders inject
 *     `description`, `examplesPositive`, `examplesNegative`, and `commonErrors`
 *     verbatim into the system prompt.
 *   - `'vocab'`   — a frequency-band umbrella entry that covers vocab-recall
 *     cells for a given (language, level). Phase 1 needs these so every non-EN
 *     seed exercise can be tagged with a non-null `grammar_point_key`
 *     (Requirement 5.3). Phase 2's vocab path will eventually replace the
 *     umbrellas with finer-grained frequency-band rows; until then, the
 *     discriminator — *not* a string-suffix sniff against the `key` — is what
 *     downstream code branches on.
 *   - `'dictation'` — a synthetic per-(language, level) umbrella that owns the
 *     dictation generation cell. Carries no real grammar-point semantics; its
 *     description / examples feed the dictation generation prompt as theme +
 *     style guidance. Paired only with `ExerciseType.DICTATION` by
 *     `compatibleTypes()`. No `coverageSpec` (count-only).
 *   - `'free-writing'` — a curated `(language, level, topic)` umbrella that owns
 *     ONE free-writing generation cell. Carries no grammar-point semantics; its
 *     name/description/examples frame the topic for the generation prompt, and its
 *     `freeWriting.register` sets the target register. Paired only with
 *     `ExerciseType.FREE_WRITING` by `compatibleTypes()`. No `coverageSpec`.
 *   - `'paraphrase'` — a synthetic per-`(language, level)` umbrella that owns
 *     ONE contextual-paraphrase generation cell. Carries no grammar-point
 *     semantics; its name/description/examples frame the generation prompt,
 *     and `paraphrase.seeds` is the scenario-seed rotation pool driving
 *     per-ordinal diversity. No `coverageSpec`.
 */
/**
 * One sub-construction of a multi-construction grammar point (e.g. the hearsay
 * `dicen que…` vs. the adversity `me robaron la cartera` readings of the ES
 * impersonal plural). Drives per-ordinal rotation for CLOZE/TRANSLATION cells:
 * without it the generator collapses the whole pool onto the point's most
 * prototypical member (43/50 `Dicen` clozes, 49/50 `dicen que` translations).
 * See docs/superpowers/specs/2026-08-08-construction-variants-design.md.
 */
export type ConstructionVariant = Readonly<{
  /** kebab-case, stable — persisted as `content_json.seedWord` and used as the
   *  coverage key, so renaming one resets that variant's measured coverage. */
  id: string;
  /** Strict prompt text naming the sub-construction, with an exemplar. Injected
   *  verbatim into the per-draft user prompt. */
  directive: string;
  /** Relative weight, default 1. The prototype keeps a plurality without
   *  owning the pool: share 3 against three share-1 variants targets 50%. */
  share?: number;
  /**
   * Exercise types this variant may be requested on. Omitted (the default) =
   * every variant-seeded type. Mirrors `CoverageSpec.appliesTo`.
   *
   * Exists because a variant can be unrealizable in one type while being clean
   * in another. A cloze blank can only be auto-approved when exactly one form
   * fits it; a sub-construction whose target form has a FREE, equally-correct
   * alternant in the same slot therefore fails `ambiguous` on every draft no
   * matter how the sentence is written. Measured on prod 2026-08-25:
   * `es-b2-complex-conditionals` / `past-counterfactual-hubiera-result` took
   * 29 cloze drafts for 2 approvals (the other 27 flagged `ambiguous`, each
   * naming `habría + participle` as the unforceable competitor) while the SAME
   * variant approved 27/27 as a translation, where the English source cues it.
   *
   * Scoping such a variant out of cloze is not a coverage retreat: the cloze
   * cell keeps drilling the variants a blank CAN elicit, its target shrinks to
   * match (`resolveCellTargetFor`), and the audit stops reporting the excluded
   * variant as declared-but-unrealized there.
   *
   * Every consumer must read the list through `variantsForType`
   * (`construction-variant-seed.ts`) rather than `constructionVariants`
   * directly — there is exactly one copy of this rule on purpose.
   */
  appliesTo?: readonly ExerciseType[];
}>;

export type GrammarPoint = Readonly<{
  /** Stable identifier; format: `<lang>-<level>-<slug>`, e.g. `'es-b1-present-subjunctive'`. */
  key: string;
  kind: 'grammar' | 'vocab' | 'dictation' | 'free-writing' | 'paraphrase' | 'phrases';
  name: string;
  /** ≤ 300 chars; English; injected verbatim into Phase 2 prompts. */
  description: string;
  cefrLevel: CurriculumCefrLevel;
  language: LearningLanguage;
  /** ≥ 2 items; canonical correct production examples. */
  examplesPositive: readonly string[];
  /** ≥ 1 item; incorrect production marked with leading `*`. */
  examplesNegative: readonly string[];
  /** ≥ 1 item; common L2 errors learners make on this point. */
  commonErrors: readonly string[];
  /** Same-language curriculum keys this point depends on. Empty array permitted. */
  prerequisiteKeys?: readonly string[];
  /**
   * Optional per-cell distinct-exercise ceiling. Overrides the
   * `(exerciseType, cefrLevel)` default in the scheduler's target resolver
   * (`resolveCellTarget`). Set this for narrow points whose realistic supply
   * of distinct exercises is well below the global default — so the scheduler
   * stops topping up at a reachable number instead of grinding unreachable
   * targets into dedup waste.
   */
  targetOverride?: number;
  /**
   * Optional opt-in that suppresses the `cloze` cell for this point in
   * `enumerateCurriculumCells` (the point still gets its `translation` cell).
   * Set this for clause-linking / bipartite constructions where cloze is
   * structurally unsuited: the blank's answer is leaked by the other half of
   * the construction, or near-synonym alternants both fit the blank (e.g.
   * `koşa koşa`/`koşarak`, `gezmek`/`gezme`). Data-driven and
   * language-agnostic — only valid on `kind: 'grammar'` entries (a `vocab`
   * umbrella has no cloze cell to suppress; enforced by curriculum invariant).
   * Absent/`false` ⇒ today's behavior (grammar → `cloze` + `translation`).
   */
  clozeUnsuitable?: boolean;
  /**
   * Optional opt-in that ADDS a `sentence_construction` cell for this grammar
   * point in `enumerateCurriculumCells`. Absent/`false` ⇒ no sentence-
   * construction cell (today's behaviour). Set this for points where free
   * production of the structure is pedagogically apt. Only valid on
   * `kind: 'grammar'` entries (enforced by the curriculum invariant).
   */
  sentenceConstructionSuitable?: boolean;
  /**
   * Optional opt-in that ADDS a `conjugation` cell for this grammar point in
   * `enumerateCurriculumCells`. Absent/`false` ⇒ no conjugation cell (today's
   * behaviour). Set this for morphology-heavy points whose forms are worth
   * drilling in isolation (irregular paradigms, agglutinative suffix stacks).
   * Pair with a `coverageSpec` person axis so the drill varies person/number.
   * Only valid on `kind: 'grammar'` entries (enforced by the curriculum
   * invariant in `assertCurriculumInvariants`).
   */
  conjugationSuitable?: boolean;
  /**
   * Word class the CONJUGATION cell's seed picker draws from. Defaults to
   * `'verb'` (verb-morphology points: tense/mood/voice). Set `'noun'` on
   * NOMINAL-inflection points whose "conjugation" cell declines a noun rather
   * than conjugating a verb (possessive, case, possessive+case stacking): they
   * draw from the noun band and get the "noun to inflect" directive, so each
   * ordinal varies the lexical head and the pool no longer collapses onto a
   * handful of unseeded nouns. Set `'predicate-nominal'` on the COPULAR
   * personal-suffix point: it makes a copular sentence ("X is a <word>"), so a
   * generic object noun from the band yields a semantically odd predicate
   * ("you are a cat / a wave"). It instead draws from the curated
   * `conjugationSeedWords` pool (professions/roles/nationalities/adjectives) and
   * gets a "predicate to use" directive. `'none'` disables seeding entirely
   * (legacy escape hatch — currently unused). Only meaningful with
   * `conjugationSuitable`.
   */
  conjugationSeedKind?: 'verb' | 'noun' | 'predicate-nominal' | 'none';
  /**
   * Curated seed pool for a CONJUGATION cell, replacing the DB band. Two uses,
   * both enforced by a curriculum invariant:
   *   - `conjugationSeedKind: 'predicate-nominal'` — professions, roles,
   *     nationalities, and predicate adjectives that form natural copular
   *     sentences ("Ben doktorum", "Sen yorgunsun"), instead of the generic noun
   *     band whose concrete object nouns make nonsensical predicates. REQUIRED
   *     (non-empty) for this kind.
   *   - verb-morphology points (kind undefined or `'verb'`) with a small, closed
   *     target-verb set (e.g. es-a1-present-yo-go) — a curated VERB list that
   *     replaces the frequency band so the generator can't pick off-target verbs
   *     (a 3sg "hace" doesn't exercise the irregular yo-form). Keyed on
   *     `(lemma, person)` like the DB verb path. Size it to comfortably exceed
   *     the largest single-person floor or the cell exhausts early.
   * Forbidden on 'noun'/'none' (dead config). Each ordinal varies the seed (the
   * lexical diversity axis); the grammatical person stays driven by
   * `coverageSpec`/`coverageTargets`.
   */
  conjugationSeedWords?: readonly string[];
  /**
   * Marks a point whose target forms are semantically self-revealing: any
   * natural elicitation must convey the target's meaning (numbers, ordinals),
   * so the validator's default reading of "the context conveys the answer"
   * rejects every draft (es-a1-numbers-ordinals cloze approved 1/20 on
   * 2026-07-07). 'digit-form' sanctions presenting the target as digits or
   * numerals ("3.º", "200", "123") while the learner produces the written
   * form — the actually-tested skill (agreement/apocope/harmony) is not
   * revealed by digits. Generation injects a strict per-draft directive;
   * validation appends a scoring note exempting the digit cue from
   * contextSpoilsAnswer. See
   * docs/findings/2026-07-07-self-revealing-target-elicitation.md.
   *
   * 'base-word-cue' is the same disease for DERIVED forms (appreciative
   * suffixes: es-b2-appreciative-suffixes cloze approved 4/41 on 2026-07-08,
   * 23 context-spoils-answer rejects): the target cannot be elicited without
   * identifying its base word. The sanctioned elicitation is a parenthetical
   * BASE-word cue ("(silla)" for answer "sillita") — the tested skill
   * (choosing the suffix from the context's nuance and forming it with the
   * right allomorph/gender) is not revealed by the base word. The derived
   * form itself must never appear in the visible text.
   */
  selfRevealingElicitation?: 'digit-form' | 'base-word-cue';
  /**
   * Curated rotation pool of target written forms for a self-revealing point
   * (e.g. 'tercero', 'doscientas', 'üçüncü', 'yüz yirmi üç'). Drives per-draft
   * seed rotation exactly like conjugationSeedWords drives predicate-nominal
   * conjugation cells — the identity-diversity axis that stops the pool
   * collapsing onto one exemplar ("üçüncü kat" ×18/20 approved translations).
   * Size it to comfortably exceed the cell target (the pool is bounded; once
   * the live pool covers it, pickSeeds returns nulls and the cell stops).
   * REQUIRED non-empty iff selfRevealingElicitation is set (invariant 9h).
   */
  elicitationSeedValues?: readonly string[];
  /**
   * Curated sub-construction rotation for a multi-construction point. Present
   * ⇒ CLOZE and TRANSLATION cells for this point seed from the variant pool
   * instead of the frequency band, and each draft carries a strict directive
   * naming its variant. Mutually exclusive with `selfRevealingElicitation`
   * (both claim the single seed slot). ≥2 entries, unique kebab-case ids —
   * enforced by curriculum invariant 9j. Only valid on `kind: 'grammar'`.
   */
  constructionVariants?: readonly ConstructionVariant[];
  /**
   * The blank on this point's clozes swallows a verb whose LEXEME is never the
   * target — the point drills a form (mood, clitic placement, agreement). Set
   * it and every cloze on the point MUST hand the learner the verb as a
   * parenthetical infinitive; a stem without one is flagged deterministically
   * by `applyDeterministicChecks`, with no LLM judgment involved.
   *
   * Added 2026-09-22 after `generate@2026-09-21` left the call to the judge
   * ("does the stem entail the verb?") and it failed at the margin: a prod row
   * kept `auto-approved` at 0.90 on "Tienes una mancha en la mejilla. ___ con
   * la mano sucia, usa una servilleta." / `No te la toques`, where the judge
   * read the instrument phrase as an anchor though `no te la limpies` fits
   * equally. Only set this where the lexeme is categorically not the target —
   * NOT on lexical-choice points (ser/estar, verbs of change), where picking
   * the verb IS the exercise.
   */
  requiresLexemeHint?: boolean;
  /**
   * Declarative coverage spec (Pool Coverage Controller, Phase 2) — which
   * categorical axes a diverse approved set should vary along, and an absolute
   * min approved-count floor per value. Replaces the old `personRotation` flag:
   * a person axis here is exactly the old `personRotation: true`. Drives
   * (a) which axes get tagged (`coverageAxesFor`), (b) the cell's generation
   * target (`resolveCellTarget` raises it to cover the floor sums), and (c) the
   * scheduler's per-draft coverage targeting. Authored by `propose:coverage-spec`
   * and human-reviewed. Only valid on the relevant `kind`/exercise types
   * (enforced by curriculum invariants): `wordClass` on vocab points;
   * `person`/`polarity`/`sentenceType` on grammar points.
   */
  coverageSpec?: CoverageSpec;
  /**
   * Word-class group marker (vocab expansion, 2026-10-17). Present only on
   * `kind: 'vocab'` umbrellas whose words are chosen by class (core verbs,
   * connectors …) instead of by theme; enforced by curriculum invariant 9m.
   * Absent → a themed topic, authored under the word-class mix.
   */
  vocabGroup?: VocabGroup;
  /**
   * Free-writing topic config (Phase 2). REQUIRED in practice on every
   * `kind: 'free-writing'` umbrella and meaningless on any other kind: it carries
   * the author-declared register the generated prompt must target. The word band
   * + suggested minutes are NOT stored here — they are derived from the cell's
   * CEFR level via `FREE_WRITING_LENGTH_BY_CEFR` in
   * `packages/ai/src/free-writing-generation-prompts.ts`. Enforced by a curriculum
   * invariant (Task 7): present iff `kind === 'free-writing'`.
   */
  freeWriting?: { register: 'informal' | 'neutral' | 'formal' };
  /**
   * Contextual-paraphrase umbrella config. REQUIRED iff kind === 'paraphrase'.
   * `seeds` is the per-ordinal scenario-seed rotation pool (the diversity
   * backbone) — analogous to conjugationSeedWords / elicitationSeedValues.
   * Size it comfortably above the cell target so per-ordinal rotation does not
   * exhaust. Enforced by a curriculum invariant.
   */
  paraphrase?: { seeds: readonly string[] };
  /**
   * Phrases umbrella config. Present iff kind === 'phrases'. `skeletonSlug`
   * names the topic in `PHRASE_TOPIC_SKELETON`; `scenarioKeys` optionally
   * narrows the scenarios the generator rotates through.
   */
  phrases?: { skeletonSlug: PhraseTopicSlug; scenarioKeys?: readonly string[] };
}>;
