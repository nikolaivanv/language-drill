/**
 * packages/ai — Prompt builders for the exercise generator.
 *
 * Pure functions; no I/O. The system prompt is what gets cached via Anthropic
 * prompt caching when the generator dispatches drafts in a cell — see
 * generate.ts for how it's wired up. Two calls with the same (inputs, recentStems)
 * MUST return identical strings, otherwise prompt caching cannot hit.
 */

import {
  type CefrLevel,
  type CoverageAxis,
  type CoverageTarget,
  type ExerciseContent,
  ExerciseType,
  type GrammarPoint,
  Language,
  PERSON_CODES,
  type PersonCode,
  type PhraseTargetSeed,
  resolveConstructionVariant,
} from "@language-drill/shared";

import { CEFR_LEVEL_DESCRIPTORS } from "./prompts.js";
import { TOOL_NAME_BY_TYPE } from "./generate.js";
import { getPromptWithVarsOrFallback } from "./prompts-registry.js";
import { renderLevelScopeSection } from "./level-scope.js";

// The TOOL_NAME_BY_TYPE import comes from generate.ts. The two modules form
// a circular import on paper — generate.ts will import from this file in
// Task 9 — but neither side dereferences the other at module init: prompt
// builders are runtime functions, and generate.ts's module-init computations
// don't reach into generation-prompts.ts. ESM handles this case correctly.

// ---------------------------------------------------------------------------
// Recent-stems LRU helper
// ---------------------------------------------------------------------------

/**
 * Cap on how many stems appear in the system prompt's "do not resemble these"
 * list. The full set of seen stems lives in the generator's `seenStems` Set
 * (used to mark `inBatchDuplicate`); this number bounds the prompt size.
 */
export const MAX_RECENT_STEMS_IN_PROMPT = 30;

/**
 * Cap on how many pool-surfaces appear in the system prompt's "already in the
 * pool" list. Used by `vocab_recall` cells to feed Claude the words that have
 * already been generated and persisted — without this, the generator gravitates
 * to the same high-frequency words each run and the partial UNIQUE index
 * `exercises_dedup_idx` rejects them on insert, dragging effective approval
 * rate down even though the validator never said no. 250 keeps prompt size
 * bounded (~2.5 kB of bullets) while comfortably covering every saturated
 * vocab umbrella's word inventory.
 */
export const MAX_PRIOR_POOL_SURFACES_IN_PROMPT = 250;

export function tailRecentStems(stems: readonly string[]): string[] {
  return stems.slice(-MAX_RECENT_STEMS_IN_PROMPT);
}

export function capPriorPoolSurfaces(
  surfaces: readonly string[],
): readonly string[] {
  return surfaces.length <= MAX_PRIOR_POOL_SURFACES_IN_PROMPT
    ? surfaces
    : surfaces.slice(0, MAX_PRIOR_POOL_SURFACES_IN_PROMPT);
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export type GenerationPromptInputs = {
  language: Exclude<Language, Language.EN>;
  cefrLevel: CefrLevel;
  exerciseType: ExerciseType;
  grammarPoint: GrammarPoint;
  /**
   * Surfaces already in the persisted pool for this cell — passed by the
   * caller (currently only `runOneCell` for `vocab_recall`) so the generator
   * stops re-proposing words/sentences that would collide with
   * `exercises_dedup_idx`. The list is frozen for the duration of the batch
   * (same content for every ordinal), preserving prompt-cache hits across
   * ordinals within a cell. Empty/undefined → the "Already in the pool"
   * section is omitted entirely.
   */
  priorPoolSurfaces?: readonly string[];
  /**
   * Grammar points at or below this cell's CEFR level — the learner's "level
   * scope". Resolved by the caller via `grammarPointsAtOrBelow` (the curriculum
   * lives in `@language-drill/db`, which this package must not depend on) and
   * injected here, mirroring `priorPoolSurfaces`. `renderLevelScopeSection`
   * formats them into `{{levelScopeSection}}` for grammar-anchored types only;
   * empty/undefined → the section is omitted.
   */
  levelScopePoints?: readonly GrammarPoint[];
};

// ---------------------------------------------------------------------------
// CEFR descriptor block — built once at module load, reused on every call so
// the cached system prompt's bytes are identical across drafts.
// ---------------------------------------------------------------------------

const CEFR_DESCRIPTOR_BULLETS = (
  Object.entries(CEFR_LEVEL_DESCRIPTORS) as [CefrLevel, string][]
)
  .map(([level, descriptor]) => `- **${level}**: ${descriptor}`)
  .join("\n");

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

function renderBulletList(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

function renderRecentStems(recentStems: readonly string[]): string {
  const tail = tailRecentStems(recentStems);
  if (tail.length === 0) return "(none yet)";
  return tail.map((stem) => `  - ${stem}`).join("\n");
}

// Bump in the same commit as any semantic edit to the generation system
// prompt (this file's `buildGenerationSystemPrompt`). Drives the Langfuse
// trace `promptVersion` tag — dashboards cohort old vs. new prompt traces
// by this string.
//
// NOTE: the date-only tag collapses same-day edits into one cohort — the
// `2026-06-12` bump covers BOTH the possessive-cloze diversity tweak in the
// system template (rotate persons, prefer vowel-final stems — that edit DID
// change the registered template, so it needed a Langfuse push) AND the
// curriculum-wide grammatical-person rotation in the per-draft USER prompt
// (`renderPersonBlock`, no Langfuse push needed). Use the `eval:gen`
// baseline/candidate arms — not promptVersion — to A/B within a day.
//
// 2026-06-16: added the "Plain text only — no markdown" rule to the
// sentence-construction section after the generator leaked `**keyword**`
// emphasis into the plain-text `prompt` field (rendered verbatim, so it
// showed literal asterisks). This edit changes the registered template — it
// needs a Langfuse push per env.
//
// 2026-06-16: added the conjugation guidance section ({{conjugationSection}})
// for the new conjugation/inflection ExerciseType. Also changes the registered
// template — needs a Langfuse push per env.
//
// 2026-06-17: added the level-scope block ({{levelScopeSection}}) — a
// curriculum-grounded list of grammar points at or below the target CEFR
// level, spliced between the CEFR descriptors and the prior-pool section.
// Gated to grammar-anchored types (cloze, translation, sentence_construction,
// conjugation). Also changes the registered template — needs a Langfuse push
// per env.
//
// 2026-06-19: verb-seeded ES conjugation — the user-prompt seed block now
// uses a strict "conjugate this verb" directive for ExerciseType.CONJUGATION
// (no substitution escape hatch). Added two instruction-discipline bullets to
// renderConjugationSection: use the given verb as lemma; `instructions` must
// contain ONLY the learner directive, no reasoning/meta-text.
//
// 2026-06-23: two TR-specific rules added to the system template after the
// 2026-06-22 run analysis. (a) Indefinite-noun-compound cloze rule: blank only
// the head, hint the bare head's citation form, answer in the nominative, no
// case-stacking (tr-a2-indefinite-compound was 8/49 — whole-compound blanks +
// omitted parenthetical heads + case-stacked answers flag `ambiguous`). (b)
// Gemination / stem-change translation rule: the source must force a
// vowel-initial suffix so the alternation is obligatory, keep the clause short,
// and enumerate synonym/number renderings in `acceptableAnswers`
// (tr-a2-consonant-doubling translation was 2/27 — bypassable + over-complex).
// Both change the registered template — they need a Langfuse push per env.
//
// 2026-06-25: tighten the indefinite-noun-compound cloze rule after the
// 2026-06-25 run (3/17 approved). The 2026-06-23 validator note fixed the
// false-rejects, exposing real generation defects: `bir` wedged against the
// compound (`bir şeker ___`), whole-compound/two-word answers (`basın
// toplantısı`), the modifier left only in the parenthetical (`bir ___ (destek)`),
// and abstract/admin/medical vocab. Adds the no-article-hugging, one-word-answer,
// literal-modifier, and concrete-vocab rules. Template edit → Langfuse push per env.
// 2026-06-30: two TR conjugation fixes after the 2026-06-30 run analysis, both
// in runtime-substituted sections (ship with the code deploy — NOT the
// registered Langfuse template, so no push-prompts run is needed). (a) New
// `predicate-nominal` seed kind for the copular personal-suffix point: the
// per-draft user prompt now renders a "predicate to use" directive (was "noun
// to inflect"), so the author builds "X is a <profession/adjective>" instead of
// declining an arbitrary object noun ("you are a cat"). (b) renderConjugationSection
// `breakdown` rule now forbids model deliberation / self-correction / check
// marks leaking into the learner-visible breakdown (locative conjugation was
// shipping breakdowns like "…back vowel i → e… wait: iş has back vowel? No —…✓").
// 2026-07-08: self-revealing digit-form directive for flagged numbers/
// ordinals cloze/translation cells (`grammarPoint.selfRevealingElicitation
// === 'digit-form'`). These points can't use a written-word seed without
// leaking the answer (the target IS the written form), so the per-draft
// user prompt now demands digit/numeral presentation instead, pinned to the
// seeded value when one is supplied. Lives entirely in the per-draft user
// prompt — the cached system template is untouched.
// 2026-07-08a: self-revealing base-word-cue directive for flagged derived-form
// points (`selfRevealingElicitation === 'base-word-cue'`, appreciative
// suffixes). The target cannot be elicited without identifying its base word,
// so the sanctioned cue is the parenthetical BASE word ("(silla)" → sillita);
// the derived form itself must never appear in the visible text. Pinned to
// the seeded target form when one is supplied. Per-draft user prompt only.
// 2026-07-09: contextual_paraphrase guidance section (`{{contextualParaphraseSection}}`,
// spliced after `{{sentenceConstructionSection}}`) plus a per-draft
// avoid/register/simplify constraint-kind rotation (`contextualParaphraseConstraintForOrdinal`)
// so a batch covers all three constraint kinds.
// 2026-07-10: contextual_paraphrase seed injected as a strict SCENARIO directive
// (per-draft user prompt), replacing the generic "build around the word … or
// substitute a similar-frequency word" framing that let the model discard the
// curated scenario seed and collapse the scenario-diversity axis. Code-side
// (user prompt) only — the system template is unchanged, so no Langfuse push.
// 2026-07-16: (a) form-contrast cloze rule after the 07-16 run analysis
// (es-b2-perception-verbs cloze approved 2/9; 7 ambiguous flags): when the
// grammar point CONTRASTS two forms with different meanings, the generic
// "enumerate alternants in acceptableAnswers" escape hatch is forbidden —
// context must force exactly one form, and the blank must sit on the contrast
// slot (not the conjugated perception verb). (b) vocab_recall near-synonym
// rule (TR A1 vocab flag loop: istasyon/gar, alışveriş merkezi): tighten the
// definition or enumerate every defensible headword in the NEW vocab
// `acceptableAnswers` field. Template edits → Langfuse push per env; mirrored
// in validation-prompts.ts (validate@2026-07-16) per the generate↔validate
// contract-split rule.
//
// 2026-07-18 (generate@2026-07-18): translation acceptableAnswers. The
// translation tool + content gained an `acceptableAnswers` field, so the
// Ambiguous-blank rule no longer FORBIDS a source with two structurally
// different correct renderings — it now REQUIRES enumerating them (or forcing
// one structure via person choice). Targets the tr-a1-gore-bence collapse
// ("In my opinion" → Bence vs. Bana göre, previously unenumerable → 0 approved
// translations). Mirrored in validation-prompts.ts (validate@2026-07-18):
// the validator now sees translation `acceptableAnswers` and enumeration cures
// the `ambiguous` flag.
//
// 2026-08-08 (generate@2026-08-08): substitute-back rule. A `correctAnswer`
// that restates the stem word beside the blank makes the exercise unanswerable
// as printed ("prefiero ___ del escaparate." / "el del" → "prefiero el del del
// escaparate"); 38 such rows were live in the prod pool, approved at 0.85-0.9
// because neither the structural parser nor the validator ever substituted the
// answer back. The rule also covers zero-form targets (zero article), whose
// only sound shape is to blank the whole slot including the noun. Enforcement
// is deterministic, not prompt-only: `checkClozeOverlap` (packages/ai) via
// `applyDeterministicChecks` rejects a multi-word duplication and flags a
// single-word one, so this rule only saves the wasted retry slot. NOT mirrored
// in validation-prompts.ts — the deterministic gate makes a validator rule
// redundant (contrast the generate↔validate contract-split cases above, where
// the validator had to learn a new accepted SHAPE).
//
// 2026-08-11 (generate@2026-08-11): polarity determinacy on comparative/
// superlative blanks. The superlative FRAME (`de todos`, `de toda la ciudad`,
// `del mundo`) is symmetric — it licenses `más` and `menos` identically — so a
// blank on the polarity slot whose stem carries nothing but the frame is
// undetermined, and a lone `correctAnswer` is a false-negative trap. Found in
// the live pool: of the 14 polarity-slot rows in es-b1-superlatives-comparisons
// (50 approved cloze rows, ZERO with `acceptableAnswers`), only 2 carried an
// evaluative anchor; the trap runs both ways, since one row answers `menos`
// with `más` equally valid. Since `showOptions` defaults to false in the drill
// UI, the learner types free text, so the distractor list does not disambiguate.
// The cure is an in-stem evaluative anchor, NEVER enumeration (`más`/`menos`
// are antonyms, not alternants — same logic as tense-determinacy and
// Form-contrast). Two corollaries ride along: an adjective-swallowing blank
// must be entailed by the stem, and the explicit-head-noun superlative order is
// `el/la + NOUN + más + ADJ` (the pool had `la más institución importante`).
// Template edit → Langfuse push per env; mirrored in validation-prompts.ts
// (validate@2026-08-11) per the generate↔validate contract-split rule.
// Bumped 2026-08-13 — anti-leak grew a neutral-gloss clause for points
// where the L2 lexicalises a distinction English collapses into one word
// (saber/poder): gloss with the neutral English term, force the contrast
// in the L2 sentence, omit the gloss if it cannot be forced. Template edit
// → Langfuse push per env.
// Bumped 2026-08-14 — the construction-variant directive now also fires for
// SENTENCE_CONSTRUCTION, with wording for open production (bind the target
// structure and every model answer; single scorable target). USER-prompt
// builder only — ships with the code deploy, NO Langfuse push. Bumped so SC
// traces before and after the rotation do not collapse into one cohort.
// Bumped 2026-08-17 — vocab_recall gains a DISTINCT-referent rule: the existing
// near-synonym escape hatch (enumerate in `acceptableAnswers`) is scoped to words
// with the SAME referent, and explicitly does NOT license a definition that
// straddles two different things with the loser listed as an acceptable answer.
// Covers the three shapes the pool actually produced — superordinate/subordinate
// (Tisch/Schreibtisch), adjacent concepts (Wiese/Ebene, terminal/estación), and
// different word class or scale point (Nachhaltigkeit/nachhaltig, heiß/warm) —
// plus a hint/definition direction check. vocab_recall was carrying 26 of 61
// `ambiguous` flags on the 2026-08-17 run. Mirrored by validate@2026-08-17a; the
// two must land together or the fix is nullified. Template edit → Langfuse push
// per env.
// Bumped 2026-08-18 — anti-bypass rule for translation sources on contrasts
// English leaves OPTIONAL. All 50 approved es-b1-reported-speech translations
// carried an already-backshifted English source ("She said that she was
// tired"), so a word-for-word rendering produced the reference and the Spanish
// shift was never applied — the pool measured as full while testing nothing.
// English optionally backshifts (Butt & Benjamin 17.8 cites "John said he
// is/was coming"), so the source shape is the AUTHOR's choice here, which is
// what makes this a generation rule. Deliberately NOT mirrored in
// validation-prompts.ts: `contextSpoilsAnswer` is a hard veto, and a validator
// cannot distinguish "the author could have written it the other way" from
// "English forces this shape" — English prepositions pre-encode Turkish case
// and English infinitives pre-encode Spanish subjunctive complements, so a
// veto on pre-encoding sources would reject a large share of every translation
// cell in every language. The last clause of the rule marks that boundary for
// the generator instead. Template edit → Langfuse push per env.
// Bumped 2026-09-21 (generate@2026-09-21): lexeme determinacy on blanks that
// swallow the verb. Found from a learner flag on an approved
// es-b1-imperative-negative-pronouns cloze — "Tienes razon, ese problema es
// importante. ___ ahora, espera hasta manana." / `No lo comentes`, where
// `no lo menciones` / `no lo discutas` / `no lo hagas` are equally defensible:
// the blank absorbs the whole predicate, so the item tests which verb the
// author imagined on top of the mood+proclisis it means to test. 29 of the 34
// approved negative rows of that point carried neither an in-stem anchor nor a
// parenthetical verb, while the affirmative half was clean throughout because
// the unguessable accented form (`Daselas`) made the generator supply
// `(dar / se / las)` unprompted. The two cures are an entailing stem or a bare
// infinitive in parentheses; enumeration is explicitly NOT one, because the
// rival lexemes form an OPEN class and any acceptableAnswers list is therefore
// incomplete by construction (the flagged row DID list three alternates and
// still failed the learner). Same anchor-not-enumerate logic as the tense- and
// polarity-determinacy rules above. Mirrored by validate@2026-09-21; the two
// must land together or the fix is nullified. Template edit -> Langfuse push
// per env.
// Bumped 2026-09-22 (generate@2026-09-22): clitic-doubling determinacy on
// blanks that swallow a clitic cluster. Found from a learner report on
// session dc7654df — two approved es-b1-imperative-negative-pronouns clozes
// sharing the frame "___ a nadie, por favor." with OPPOSITE keys
// (`No se lo digas` / `No la cuentes`) and no acceptableAnswers on either.
// Spanish dative doubling over a POSTVERBAL dative PP is optional, so both
// +-se forms are standard and each row silently penalises the one it did not
// key. A paired probe over the real evaluateAnswer showed the judge inventing
// a rule in whichever direction the key pointed: `se` "is REQUIRED" on one row
// and "doesn't belong" on its twin. Unlike lexeme determinacy above, the rival
// set here is CLOSED (exactly two members), so enumeration IS the cure and the
// rule demands it rather than an anchor. Mirrored by validate@2026-09-22; the
// two must land together or the fix is nullified. Template edit -> Langfuse
// push per env.
// Bumped 2026-10-07 (generate@2026-10-07): cloze/translation/SC cells render
// their approved stems as a diversity section (not a dedup list).
// Bumped 2026-10-17 — vocab expansion: the curated targets now include verbs,
// adjectives, adverbs and fixed expressions (not ~80% nouns), seeded on their
// citation form. New "vocab_recall citation forms" bullet: infinitive with its
// pronoun/preposition, ES adjectives masculine with the feminine accepted,
// expressions in full, and a definition that forces the word class. Mirrored
// by validate@2026-10-17 (citation-form variants are not distinct referents;
// word-class groups). Template edit → Langfuse push per env.
// Bumped 2026-10-20 — non-noun vocab_recall rivals. Seeded non-noun rows since
// 10-18 approve at 61% vs 78% for nouns, almost all via `ambiguous`: a
// definition of an adverb, connector, adjective or verb nearly always admits a
// same-meaning rival (kostenlos/gratis, es decir/o sea, empezar a/comenzar a,
// zuerst/zunächst) and the generator shipped `acceptableAnswers` empty. New
// "vocab_recall non-noun rivals" bullet: enumerate the closed rival set, or
// tighten with a usage cue when the set is open. Generation-only (the validator
// already demands enumeration). Template edit → Langfuse push per env.
// Bumped 2026-11-21 — TR 3pl predicate determinacy, the verbal counterpart of
// the copular-suffix rule. -lAr on a predicate is obligatory only when the
// plural subject is NOT expressed (G&K §12.2.1); with an overt plural human
// subject it is optional (§12.2.2.1), so a lone -lAr `correctAnswer` under an
// overt subject is a false-negative trap. 35 approved cloze rows and 21
// translations shipped that way and had to be patched by hand in the #818
// repair; the evaluator half of that fix is evaluate@2026-11-21. New rule:
// drop the subject (then -lAr is forced) or enumerate the counterpart.
// Mirrored by validate@2026-11-21. Template edit → Langfuse push per env.
// Bumped 2026-12-11 — phrase-mode translation. A `kind: 'phrases'` cell drills
// one curated phrase per draft: new `{{phraseSection}}` (system, whole cell)
// frames the cell as phrase practice inside the topic's situation, and the
// per-draft user prompt carries the phrase, its display form, gloss, variants
// and avoid-list. The draft returns `targetPhraseSpan` (the English span the
// phrase renders) through a phrase variant of the translation tool. Grammar
// cells render byte-identically (the section is ""). Template edit → Langfuse
// push per env.
// Bumped 2026-12-11b — distinct contexts per phrase. A phrase needs two approved
// exercises and its slots landed consecutively with identical user prompts, so
// both drafts tended to reuse one situation. The phrase user prompt now carries
// a per-occurrence context directive (`PHRASE_CONTEXT_DIRECTIVES`, indexed by
// the seed's `occurrence` = approved + slot position, so the directive differs
// per CALL — "vary across drafts" is inert) and, when the phrase already has
// approved exercises, quotes their `sourceText` as situations to differ from.
// Directives describe a context shape, never an example sentence (#727). User
// prompt only: the system template and every non-phrase prompt are
// byte-identical; no Langfuse push is needed for this bump.
// Bumped 2026-12-13 — all four context directives in use. `occurrence` alone
// indexed them and a phrase only gets two exercises, so every phrase used the
// first two and half a topic was "Did you…?" questions (dev smoke 2026-12-13).
// Each phrase now starts at its own offset (`phraseContextDirective`). User
// prompt only; no Langfuse push needed.
// Bumped 2026-12-15 — keep fixed formulas in direct speech. An apology or
// greeting formula ("disculpe las molestias") drafted under the recounting or
// complication directive came back as reported speech ("dijo que disculpe las
// molestias"), which is ungrammatical, and was rejected every night. The phrase
// user prompt now says to quote such a formula directly. User prompt only; no
// Langfuse push needed.
// Bumped 2026-12-30 — keep the rest of a phrase sentence at the learner's level.
// On the first A2 night, 7 of 25 held-back drafts needed a subjunctive the level
// has not reached, mostly via reported commands ("the doctor told me to…") from
// the recounting directive. At A1/A2 the phrase user prompt now rules those
// structures out, and at every level it asks for English that makes sense on its
// own ("I don't have a knife at my place" passed for "me falta un cuchillo").
// User prompt only; no Langfuse push needed.
export const GENERATION_PROMPT_VERSION = "generate@2026-12-30";

/**
 * True for a translation cell of a `kind: 'phrases'` umbrella: the one shape
 * that generates in phrase mode (phrase tool, phrase prompts, `targetPhrase`
 * on the draft). Every other cell is untouched.
 */
export function isPhraseTranslationCell(
  grammarPoint: Pick<GrammarPoint, "kind">,
  exerciseType: ExerciseType,
): boolean {
  return grammarPoint.kind === "phrases" && exerciseType === ExerciseType.TRANSLATION;
}

/**
 * Exercise types whose `priorPoolSurfaces` is the cell's approved stems — a
 * DIVERSITY signal ("don't reuse these people/places/scenes"), not a dedup
 * avoid-list. Each draft is its own call and cells fill over many batches, so
 * without this no draft ever sees what the cell already holds; lexical fillers
 * and scenes collapse onto the model's prototype ("my sister" 15/38 in #727,
 * "café" 41/46 in es-b1-relative-clauses SC). The other types keep their
 * byte-identical dedup wording.
 */
export const HISTORY_STEM_TYPES: ReadonlySet<ExerciseType> = new Set([
  ExerciseType.CLOZE,
  ExerciseType.TRANSLATION,
  ExerciseType.SENTENCE_CONSTRUCTION,
]);

/**
 * Wording differs per type so Claude reads it the way the cell is constrained:
 * vocab cells are constrained at the target-word level, sentence cells at the
 * stem level. Returns the empty string when there are no priors so the section
 * is omitted entirely.
 */
function renderPriorPoolSection(
  exerciseType: ExerciseType,
  priorPoolSurfaces: readonly string[] | undefined,
): string {
  if (!priorPoolSurfaces || priorPoolSurfaces.length === 0) return "";
  const capped = capPriorPoolSurfaces(priorPoolSurfaces);
  const bullets = capped.map((surface) => `  - ${surface}`).join("\n");
  if (HISTORY_STEM_TYPES.has(exerciseType)) {
    // Phrased per draft ("invent your own"), never "vary across drafts": each
    // draft is a separate call, so cross-draft instructions are inert (#727).
    return (
      "## Already in this cell — write something different\n\n" +
      // No example phrases here on purpose: directive examples get copied (#727).
      // The fixed-expression allowance is for closed-inventory points, where the
      // natural forms are few and already pooled — the 2026-10-07 A/B showed a
      // blanket "don't reuse" pushing those into contrived phrasings.
      "These exercises are already in the pool for this cell. They test the same grammar as yours, so reusing the tested form is expected, and so is a fixed expression the construction is commonly realized with. " +
      "What must be new is the scene: do not reuse their characters, relationships, places, objects or situations, and do not mirror any sentence's template. " +
      "Invent your own scene rather than reusing these, but never trade a natural, idiomatic sentence for a contrived one just to avoid this list. " +
      "If this exercise has an assigned seed word, sub-construction, or coverage target (grammatical person, case, number), that assignment takes precedence over this list.\n\n" +
      `${bullets}\n\n`
    );
  }
  const heading =
    exerciseType === ExerciseType.VOCAB_RECALL
      ? "## Already in the pool — do NOT propose any of these target words"
      : "## Already in the pool — do NOT propose any exercise whose surface matches these";
  return `${heading}\n\n${bullets}\n\n`;
}

/**
 * Sentence-construction-only guidance block. Returns "" for every other type so
 * cloze/translation/vocab prompts stay byte-identical to the pre-2026-06-07
 * template (preserving their Anthropic cache prefix and Langfuse cohort). For a
 * sentence_construction cell it returns a section ending in `\n\n` so the
 * template's `{{sentenceConstructionSection}}## Output` splices cleanly.
 *
 * Added 2026-06-07 to fix three failure modes seen in the first production SC
 * run: (1) `grammar_target` mode produced open-ended "write a sentence using X"
 * prompts the validator flagged `ambiguous` (55% approval vs ~85% for the other
 * modes); (2) model answers propagated the exact `commonErrors` the point warns
 * against (e.g. TR `diye söyledi`, a non-reporting verb after `diye`); (3)
 * instructions spoiled the answer. The values are baked in here (not left as
 * `{{vars}}`) because this whole string is itself one flat template var — see
 * `renderPriorPoolSection` for the same pattern.
 */
export function renderSentenceConstructionSection(
  exerciseType: ExerciseType,
  language: string,
  cefrLevel: string,
  grammarPointName: string,
): string {
  if (exerciseType !== ExerciseType.SENTENCE_CONSTRUCTION) return "";
  return `## Sentence-construction specifics (this exercise type)

This is a sentence_construction exercise: there is NO blank — the learner writes one complete ${language} sentence from a prompt. The blank-granularity, \`glossEn\`, \`correctAnswer\`, and \`acceptableAnswers\` rules above are cloze-only and do not apply here; the **Ambiguous**, **anti-leak**, **Stay on target**, vocabulary-band, and **Safe, neutral topics** rules DO apply, adapted as follows:

- **Constrain the answer space — no open "write a sentence using X".** A bare invitation like "Write a sentence using ${grammarPointName}" admits unboundedly many correct answers and cannot be scored — the validator flags it \`ambiguous\`. The \`prompt\` MUST pin the task down so a competent learner lands in a small, predictable set of sentences: require specific keywords, give a concrete one-line scenario to react to, or specify a target structure *together with* a situation. If the only constraint is "use ${grammarPointName}", the draft is too open — add a scenario or required words before submitting.
- **Model answers must be correct, natural, and error-free.** Every entry in \`modelAnswers\` (provide 2–3) MUST be fully grammatical ${language} at CEFR ${cefrLevel}, genuinely exercise ${grammarPointName}, satisfy the prompt's own constraints (use every required keyword / fit the scenario / use the named structure), and MUST NOT exhibit any of the **Common learner errors** listed above. A model answer is the target the learner aims at — never ship one that models the very mistake the grammar point warns against. If you cannot write 2–3 clean answers, simplify the \`prompt\` until you can.
- **Do not spoil the answer.** \`instructions\` and \`prompt\` may name the structure being practiced and may cite an example auxiliary/reporting word, but MUST NOT hand the learner a finished, ready-to-copy inflected form of the target. Naming the rule type is fine; writing out the conjugated answer is not.
- **Plain text only — no markdown.** \`instructions\`, \`prompt\`, and \`keywords\` are rendered verbatim as plain text; there is NO markdown renderer. Do NOT use any emphasis markup — no \`**bold**\`, no \`*italics*\`, no backticks. The \`keywords\` already appear to the learner as separate chips below the prompt, so do NOT re-list or bold them inside \`prompt\`; refer to them in plain prose (e.g. "Use all four words below in one sentence.").
- **Per-mode framing** (the user message selects one mode per draft):
  - \`keywords\`: put 3–4 everyday content words at or below CEFR ${cefrLevel} in \`keywords\`; the learner must use ALL of them in one sentence and the combination must force ${grammarPointName}. Every model answer must actually use every keyword.
  - \`situation\`: give a concrete one-line scenario in \`prompt\` (something said, a problem to react to) so the natural response exercises ${grammarPointName}; leave \`keywords\` empty.
  - \`grammar_target\`: name the structure in \`targetStructure\` AND give a concrete mini-scenario or seed content in \`prompt\`. The structure label alone is NOT enough to constrain the answer — this mode is the most prone to over-open prompts, so always anchor it to a situation.
- **Target person is the SUBJECT of the sentence the learner writes — never the addressee.** When the per-draft message sets a target grammatical person, every model answer's main-clause subject MUST be that person. A \`du\`/\`Sie\`/\`vous\` you use in \`prompt\` to *address* the learner is a register/addressee cue, NOT the subject — do not let it become the grammatical subject of the answer. To hit a 2nd-person target, author a scenario where the learner produces a sentence ABOUT the addressee as subject (giving advice or an instruction — "Your friend is ill; tell them what they must do" -> "Du musst im Bett bleiben"), NEVER a "your friend asks what YOU want" scenario whose natural answer is 1st-person \`ich\` and contradicts a 2nd-person target. A model answer whose subject does not match the target person (e.g. \`Du musst arbeiten\` offered as a reply meaning "I must work") is incoherent — re-frame the scenario so the target person is the natural subject; if you cannot at CEFR ${cefrLevel}, fall back to the closest person the scenario makes natural rather than shipping a mismatched answer.
- **Scenario variety is REQUIRED.** Honor the assigned "Topic domain" for this draft; build the situation from that domain. Vary the scenario across drafts — do NOT default to "free time / more free time" or generic travel wish-lists, and do not reuse the same model answer across exercises.

`;
}

/**
 * Contextual-paraphrase-only guidance block. Mirrors
 * `renderSentenceConstructionSection`: returns "" for every other type so
 * non-paraphrase prompts stay byte-identical (preserving their Anthropic
 * cache prefix and Langfuse cohort), and for a contextual_paraphrase cell
 * returns a section ending in `\n\n` so the template's
 * `{{contextualParaphraseSection}}## Output` splices cleanly.
 */
function renderContextualParaphraseSection(
  exerciseType: ExerciseType,
  language: string,
  cefrLevel: string,
): string {
  if (exerciseType !== ExerciseType.CONTEXTUAL_PARAPHRASE) return "";
  return `## Contextual-paraphrase specifics (this exercise type)

This is a contextual_paraphrase exercise: there is NO blank. You author a natural ${language} \`sourceText\` sentence at CEFR ${cefrLevel} and ONE transformation constraint; the learner rewrites the sentence to satisfy the constraint while preserving meaning. The cloze/blank rules above do not apply; the **anti-leak**, vocabulary-band, and **Safe, neutral topics** rules DO apply, adapted as follows:

- **The meaning MUST be preservable under the constraint.** Never author a source + constraint whose only faithful rewrite is the source itself, or which forces a meaning change. A competent learner must be able to produce at least two distinct valid paraphrases.
- **Per constraint kind (the user message selects one per draft):**
  - \`avoid\`: put the banned word(s)/structure(s) in \`bannedTerms\`; they MUST occur in \`sourceText\` and MUST NOT occur in any \`referenceParaphrases\`. Choose a term that has real ${language} synonyms or a circumlocution route at CEFR ${cefrLevel} — never a function word with no paraphrase.
  - \`register\`: set \`targetRegister\`; the source must be in a clearly DIFFERENT register, and the rewrite changes register (address forms, politeness, lexis) WITHOUT changing the propositional content.
  - \`simplify\`: set \`audience\`; the rewrite conveys the same information in language appropriate for that audience.
- **\`referenceParaphrases\` (2–3) must each be fully grammatical ${language} at CEFR ${cefrLevel}, preserve the source meaning, and satisfy the constraint.** They are the learner's reveal hint and the validator's evidence that the task is solvable.
- **Plain text only — no markdown.** \`instructions\`, \`sourceText\`, and \`constraintLabel\` render verbatim; use no emphasis markup.
- **Do not spoil.** \`constraintLabel\` names the transformation; it must not hand the learner a finished paraphrase.

`;
}

/**
 * Conjugation-only guidance block. Mirrors `renderSentenceConstructionSection`:
 * returns "" for every other type so non-conjugation prompts stay byte-identical
 * (preserving their Anthropic cache prefix and Langfuse cohort), and for a
 * conjugation cell returns a section ending in `\n\n` so the template's
 * `{{conjugationSection}}## Output` splices cleanly. The values are baked in here
 * (not left as `{{vars}}`) because this whole string is itself one flat template
 * var — same pattern as `renderSentenceConstructionSection`.
 */
export function renderConjugationSection(
  exerciseType: ExerciseType,
  language: string,
  cefrLevel: string,
  grammarPointName: string,
): string {
  if (exerciseType !== ExerciseType.CONJUGATION) return "";
  return `## Conjugation/inflection specifics (this exercise type)

This is an inflection drill: there is NO sentence and NO blank. You produce one lemma + one explicit feature bundle, and the single correct inflected form the learner must type. The cloze/sentence rules above do not apply. Follow these:

- **The inflectional category is FIXED by the grammar point (${grammarPointName})** — tense/mood for verbs, case/number/possessive for nominals. Do not drift to a different category. Vary only the features the cell names (person/number/case, and polarity where the point covers it). The combination you pick determines \`targetForm\`.
- **\`targetForm\` MUST be the exactly-correct ${language} form at CEFR ${cefrLevel}**, including every diacritic. Grading is an exact string match — a wrong accent or a vowel-harmony slip is a wrong stored answer and will mis-grade every learner. Double-check irregular stems and consonant softening.
- **Enumerate genuine variants in \`acceptableForms\`** (e.g. accepted orthographic variants). Do NOT list near-misses or common-error forms — those must stay wrong.
- **\`breakdown\` teaches the morphology**: stem + ending for ${language} fusional forms, or stem + ordered suffix gloss for agglutinative forms (e.g. Turkish: root + (plural) + (possessive) + case/person, noting vowel harmony). Keep it to ONE clean line of the SETTLED decomposition. Like \`instructions\`, it is shown verbatim to the learner, so it MUST NOT contain your own reasoning, deliberation, self-correction, or verification — no "wait…", "no —", "actually", "hmm", rhetorical questions, or check/cross marks (✓/✗). Decide the form first, then write only the final morpheme breakdown; never narrate how you got there.
- **\`featureBundle\` names the cell** in ${language}'s conventional grammar notation, using grammatical-feature terms ONLY (person/case/number/tense). It MUST NOT contain \`targetForm\`, nor any inflected form of the lemma, nor a worked example in parentheses — e.g. for target "çantama" write "iyelik · 1. tekil · yönelme hâli", never "… (benim çantama)". Naming the answer-word anywhere in the bundle spoils the exercise.
- **\`features\` decomposes the cell for display.** List the inflectional dimensions OTHER than the subject cue — for verbs the tense/mood (and polarity where ${language} marks it); for nominals the case and/or number — in order. Each entry pairs the ${language} term in conventional notation (\`term\`) with a 1–2 word English gloss (\`gloss\`), e.g. {term: "geçmiş zaman", gloss: "past"} or {term: "bulunma", gloss: "locative"}. Do NOT put the subject cue in \`features\`.
- **\`subject\` is the person cue — only when the form agrees with a person.** For verbs and the copula, give the representative ${language} subject pronoun (\`pronoun\`, e.g. "o", "ich") and its English \`gloss\` ("he / she / it"). For possessives, the possessor is the person cue (\`arabam\` → {pronoun: "benim", gloss: "my"}). **OMIT \`subject\` entirely for pure case/number forms that have no person** (\`ev → evde\`). It is shown prominently when present.
- **NP-shaped nominal targets (article-marking languages).** Where ${language} realizes case/number on the ARTICLE and/or an ADJECTIVE rather than on the noun itself (German declension), \`targetForm\` is the smallest natural phrase that shows the marking — article + adjective + noun for article-bearing points (\`Tisch\` + indefinite/accusative → "einen neuen Tisch"), adjective + noun for article-less strong declension ("kaltem Wasser"), article + noun where only they inflect (n-declension: "den Studenten"). Gender comes from the given noun — state it inside \`featureBundle\`/\`features\` (e.g. {term: "Maskulinum", gloss: "masculine"}) so the learner can derive the endings; \`instructions\` must name the frame (which article type, and the adjective to use, chosen A2-simple: neu, klein, gut, kalt…). The whole phrase is graded as one exact string.
- **\`features\` + \`subject\` describe the SAME cell as \`featureBundle\`** — they are its structured, glossed form, not extra constraints. They MUST NOT contain the answer.
- **Use the lemma you are given in the user prompt — do NOT choose your own.** When a word is provided, inflect exactly that word.
- **\`instructions\` must contain ONLY the directive the learner reads** — one clean sentence telling them which form to produce. Never include your own reasoning, alternative phrasings, abandoned attempts, or meta-text (no "Actually…", "Wait…", "let's keep it simple", or arrows). Any carrier/context sentence must use the target lemma.
- **\`exampleSentences\` (1–2)** must use \`targetForm\` verbatim, be natural, and sit at or below CEFR ${cefrLevel}.

`;
}

/**
 * Phrase-mode guidance block for a `kind: 'phrases'` translation cell. Returns
 * "" for every other cell so grammar prompts stay byte-identical (cache prefix
 * and Langfuse cohort). Cell-wide and stable across ordinals: the phrase each
 * draft tests lives only in the per-draft user prompt.
 */
function renderPhraseSection(inputs: GenerationPromptInputs): string {
  if (!isPhraseTranslationCell(inputs.grammarPoint, inputs.exerciseType)) return "";
  const { language, cefrLevel } = inputs;
  return `## Phrase practice (this cell)

This cell practises the curated phrases of a topic, not a grammar point: "${inputs.grammarPoint.name}" above is the TOPIC, and its description is the situation every sentence must sit in. Each exercise tests ONE phrase, named in the user message, which the learner must produce translating English → ${language}. Where the sections above speak of the grammar point, read the phrase. The translation **Ambiguous**, **anti-leak**, vocabulary-band and **Safe, neutral topics** rules still apply, adapted as follows:

- **The phrase must be the natural choice.** Write one natural English sentence, at CEFR ${cefrLevel} and inside the topic's situation, in which the given phrase is what a native ${language} translator would naturally choose for one span. If a competent translator would reach for a different expression there, rewrite the sentence until the phrase is the obvious rendering.
- **Natural English, not a gloss.** The English must read as something a native English speaker would actually say. Never write a word-for-word gloss of the ${language} phrase — that hands the learner the phrase. The idiomatic English is the cue, and the gap between it and the literal rendering is what the learner practises.
- **\`referenceTranslation\`** uses the phrase or one of its listed variants, inflected as the sentence needs; the rest of the sentence is natural ${language} at CEFR ${cefrLevel}.
- **\`acceptableAnswers\`** lists the other correct renderings, including the sentence rendered with each listed variant of the phrase. Never list a rendering that uses one of the phrase's listed wrong forms.
- **\`targetPhraseSpan\`** is the exact substring of \`sourceText\` that the phrase renders — copied character for character, same case and punctuation. Keep it to the words the phrase covers, not the whole sentence. A span that does not occur verbatim in \`sourceText\` invalidates the draft.
- **Do not name the phrase.** \`instructions\` and \`sourceText\` must not contain the ${language} phrase or hint at it.

`;
}

/**
 * Phase-2 Langfuse-registered template. Identical to the body
 * `buildGenerationSystemPrompt` returns, with every interpolation replaced
 * by a `{{flatVar}}` placeholder consumable by both `applyTemplate`
 * (in-code fallback) and Langfuse's Mustache.js `compile(vars)` (live
 * fetch). The `generation-prompts.test.ts` snapshot block asserts byte
 * parity for `applyTemplate(TEMPLATE, computeGenerationPromptVars(...))`
 * against the current sync builder output so any drift between the two
 * is caught at PR time.
 *
 * Placeholder set is **flat strings only** (no nested paths) so the two
 * substituters produce identical bytes — required for Anthropic
 * prompt-cache parity.
 */
export const GENERATION_SYSTEM_PROMPT_TEMPLATE = `You are an expert language exercise author for {{language}} learners at CEFR {{cefrLevel}}. Your job is to produce one exercise of type {{exerciseType}} that targets exactly one grammar point: {{grammarPointName}}.

## Grammar point context

{{grammarPointDescription}}

## Positive examples

{{positiveExamplesBullets}}

## Negative examples (incorrect production — for awareness only, do not include in the exercise)

{{negativeExamplesBullets}}

## Common learner errors

{{commonErrorsBullets}}

## CEFR level descriptors

{{cefrDescriptors}}

{{levelScopeSection}}{{priorPoolSection}}## Hard constraints

- **The learner must produce the answer themselves.** Two failure modes are forbidden:
  - **Ambiguous blank.** For a cloze, the answer must be uniquely produced. Either (a) the surrounding sentence constrains the blank so only one specific lexeme/form plausibly fits — every other candidate is ruled out by something explicit in the sentence — OR (b) for grammar-shape clozes where many lexemes satisfy the rule, you populate \`acceptableAnswers\` with every lexeme that fits. Sentences like "Sınıfta sekiz ___ var" ("There are eight ___ in the classroom") are forbidden without \`acceptableAnswers\`, because chair, student, book, pencil, and many other nouns all satisfy the rule equally. Likewise "Evde yeni ___ var. Onlar çok güzel." is forbidden with \`correctAnswer: "perdeler"\` alone — curtains, books, lamps, flowers all satisfy "plural, positive descriptor" equally; the "Onlar çok güzel" follow-on signals plurality but not which lexeme. Either constrain the sentence ("Evde yeni ___ var. Onları yıkamayı unutma." — "don't forget to wash them" picks out "perdeler") or list every plausible lexeme in \`acceptableAnswers\`. For translation, the reference translation is the anchor and minor surface variants are accepted at evaluation time. If the source admits two or more STRUCTURALLY DIFFERENT correct renderings (a different construction, not a surface tweak — e.g. TR "In my opinion…" maps to both \`Bence …\` (pronoun+-CE adverb) and \`Bana göre …\` (dative+göre)), you MUST enumerate every such alternative in \`acceptableAnswers\` (do NOT repeat the reference there); shipping a lone reference silently penalises the equally-correct alternative and is the generator-side cause of the validator's \`ambiguous\` flag. The alternative: rewrite the source so exactly ONE structure is natural — often by choosing a person that forces a single form (3rd person "In his/their opinion…" → only \`Ona/Onlara göre\`, which has no -CE variant). For vocab_recall, the prompt/definition must pick out exactly one headword — or, when the target language has true near-synonyms that any natural definition admits equally, \`acceptableAnswers\` must enumerate every other defensible headword (see the **vocab_recall near-synonyms** rule below). Escape hatch (b) is for interchangeable fills only — when the grammar point itself CONTRASTS the competing forms, see the **Form-contrast clozes** rule below instead.
  - **Spoiled blank.** The \`instructions\` field may name the grammar category being tested (e.g. "vowel harmony", "noun-numeral agreement") but MUST NOT state the rule's outcome, name the required suffix/form, or otherwise let the learner produce the answer without engaging with the blank. "Vowel harmony: front vowel (e) requires -ler suffix" above "Odada pencere___ açık" is forbidden — it tells the learner the answer is "-ler". "Plural agreement after a numeral" above "Sınıfta sekiz ___ var" is acceptable — it names the rule type without giving the form.
- **Blank granularity — the \`___\` blank is the WHOLE inflected word.** In every language, the \`___\` in \`sentence\` stands for the entire inflected surface form, and \`correctAnswer\` is that complete word — never a bare suffix/inflection fragment (\`yi\`, \`en\`, \`t\`) and never a stem with the blank attached (\`kahve___\`, \`vol___\`). When the stem mutates at its boundary under the target inflection, the displayed text MUST NOT reveal the mutated stem; the learner produces the whole mutated form as the answer:
  - **TR** consonant softening / buffer consonants: \`kahve\` → \`kahveyi\`, \`kitap\` → \`kitabı\`, \`köpek\` → \`köpeğe\`. Blank the whole word — "Annem her sabah ___ içiyor. (kahve)" → \`kahveyi\` — never "Annem her sabah kahve___ içiyor." → \`yi\`.
  - **ES** stem-changing / irregular / orthographic shifts: \`volver\` → \`vuelven\`, \`tener\` → \`tengo\`, \`buscar\` → \`busqué\`. Never "vol___" → \`vemos\`: a shown stem both spoils the word and is wrong for stressed/irregular forms.
  - **DE** ablaut / umlaut: \`fahren\` → \`fährt\`, \`geben\` → \`gibt\`, \`Apfel\` → \`Äpfel\`. Blank the whole word, not "f___" → \`ährt\`.
  A partial (suffix-only) blank either shows the citation stem — making the correct fill wrong — or shows the mutated stem — revealing the irregularity. Mixing partial blanks for regular words with whole-word blanks for irregular ones itself leaks which words are irregular, so the whole-word rule is uniform across regulars and irregulars. This supersedes the earlier Turkish suffix-only / stem-embedded-buffer convention (e.g. "Ben çok mutlu___" → \`um\`), which is no longer used for newly generated cloze.
- **Substitute your answer back before submitting — no word may be printed twice.** Mentally replace the \`___\` in \`sentence\` with \`correctAnswer\` and read the result. It MUST be exactly the sentence you intended, with no word appearing twice in a row. A \`correctAnswer\` MUST NOT restate a word that is still visible in the stem next to the blank: "No me gusta este abrigo; prefiero ___ del escaparate." with \`correctAnswer: "el del"\` substitutes to "prefiero **el del del** escaparate" — broken; either blank the whole phrase ("prefiero ___ escaparate." → \`el del\`) or shorten the answer to what the visible stem admits ("prefiero ___ del escaparate." → \`el\`). Same defect: "Ich habe ___ Bruder." → \`einen Bruder\` ("einen Bruder Bruder"), "Die Kinder laufen ___ Park." → \`in den Park\`, "Wegen ___ Regens…" → \`des Regens\`. The rule holds when the target is a **zero** form too: for a zero-article/no-article point the blank cannot be empty, so blank the whole slot INCLUDING the noun — "Mein Vater ist ___." → \`Arzt\` — never "Mein Vater ist ___ Arzt." → \`Arzt\`. A word repeated elsewhere in the sentence is fine; only adjacent duplication caused by the substitution is the defect. This is checked deterministically after generation — a draft that duplicates a word is rejected outright, so a retry slot is wasted every time you ship one.
- **Turkish case clozes — generic instruction, context-forced case, optional L1 gloss.** For a TR cloze whose grammar point is a **case** (accusative, dative, locative, ablative, genitive), the \`instructions\` MUST be generic — "Fill in the blank with the correct form of the word in parentheses" — and MUST NOT name the case or the suffix; the noun's citation (dictionary) form MUST appear in parentheses next to the sentence (e.g. "Her sabah ___ gidiyorum. (okul)" → \`okula\`). The surrounding sentence MUST constrain exactly **one** case as correct so that dropping the case name from the instruction does not make the blank \`ambiguous\`: motion-toward forces dative ("...___ gidiyorum" → \`okula\`), motion-from forces ablative ("...___ geldim" → \`okuldan\`), static location forces locative, and so on. Because **accusative** marks *definiteness* — hard to force in a short L2-only sentence, since "kahve içiyor" (generic) and "kahveyi içiyor" (definite) are both grammatical — an accusative cloze MUST carry a disambiguation device. **PREFER forcing definiteness structurally inside the L2 sentence** — via prior mention of the noun, a uniquely-identifiable referent, or a possessive — so the definite reading is the only natural one (e.g. "Denizde büyük bir dalga vardı. Çocuklar ___ gördü. (dalga)" → \`dalgayı\`: the noun is introduced in the first sentence, so prior mention forces the accusative). The forcing device MUST live in the \`sentence\`/context, NEVER in \`instructions\` (the anti-spoil rule stays in force), and any words it adds MUST obey the vocabulary-band rule above (introduce no above-level vocabulary to force definiteness). ONLY as a **fallback**, when in-sentence forcing is impractical, use an English gloss in the optional \`glossEn\` field (e.g. "Annem ___ içiyor. (kahve)" with \`glossEn: "My mother is drinking the coffee"\` → \`kahveyi\`). Populate \`glossEn\` for CEFR **A1–A2 only**; omit it for **B1+** (this cell is CEFR {{cefrLevel}}), where richer L2 context is expected to disambiguate. The gloss MUST obey the **Spoiled blank** rule above — it conveys meaning/case **without** stating the rule outcome or the required form: "I drink the coffee" is allowed; "use the accusative -yi" is forbidden.
- **Context-cued tense/aspect clozes — generic instruction, context-forced tense.** For a cloze whose grammar point is *which tense or aspect to use* in a context that already cues it — the paradigm case is German \`seit\` + **present** tense for a situation ongoing since a past point (where English uses the present perfect: "has lived … for three years") — the \`instructions\` MUST be generic ("Fill in the blank with the correct form of the verb in parentheses") and MUST NOT name the target tense/aspect or state the rule's outcome. Naming the tense — "the correct **present-tense** form", or a reminder like "ongoing situations use seit + present tense" — spells out the very choice the blank tests and is the generator-side cause of the validator's \`contextSpoilsAnswer\` veto. Instead the sentence's time context MUST force exactly that tense as the only natural answer: \`seit\` + a duration phrase with an ongoing situation ("Mein Bruder ___ seit drei Jahren in München. (wohnen)" → \`wohnt\`) makes the present the sole idiomatic German form — the perfect would read as completed and contradict the ongoing reading — so dropping the tense name does NOT make the blank \`ambiguous\`. The parenthetical hint is the verb's citation (infinitive) form. This rule is for tense/aspect **choice** points only; it does NOT apply to points that test *forming* a named tense (e.g. Perfekt formation, Präteritum), where naming the tense is the task itself, not the answer being tested.
- **Turkish personal/copular-suffix clozes — lemma hint, person-driven form.** For a TR cloze whose grammar point is the personal (copular) suffix, the parenthetical hint MUST be the predicate's citation (dictionary) form, NEVER the inflected answer — e.g. \`(tamirci)\` with answer \`tamirciyim\`, never \`(tamirciyim)\` (which spoils the blank). The answer is the WHOLE inflected predicate, and the person drives the form: 1st/2nd person take an obligatory overt suffix (-(y)Im / -sIn / -(y)Iz / -sInIz); **3sg takes Ø** — the bare citation form IS the correct answer (e.g. "O bir ___ . (doktor)" → \`doktor\`), so do NOT append -DIr (the conversational -DIr default is a flagged learner error); **3pl -lAr is optional and HUMAN-only**. To keep exactly one correct answer, prefer a subject that forces a single form — a non-human / animal plural subject takes the bare predicate, no -lAr (e.g. "Kediler ___ . (küçük)" → \`küçük\`). Only a human plural subject that genuinely allows both forms may ship, and then \`acceptableAnswers\` MUST list every natural form (e.g. "Öğrenciler ___ . (çalışkan)" → \`çalışkan\` and \`çalışkanlar\`). The blanked predicate MUST sit in sentence-final PREDICATE position — not as an attributive modifier before another noun — and be a concrete, high-frequency A1 noun or adjective.
- **Turkish 3pl predicate determinacy — an overt plural subject makes \`-lAr\` OPTIONAL.** The rule above is the copular case of a general fact that applies to EVERY TR point whose answer is a predicate, verbal or nominal: the 3rd person plural marker \`-lAr\` is obligatory only when the plural subject is **not expressed**, and optional whenever an overt plural HUMAN subject is present (\`Onlar\`, \`Çocuklar\`, \`Öğrenciler\`, \`arkadaşlarım\`). \`Onlar odayı temizlemiyor\` and \`Onlar odayı temizlemiyorlar\` are both correct, as are \`Çocuklar oynuyor\` / \`oynuyorlar\` and \`Onlar gelmezse\` / \`gelmezlerse\`. So a lone \`correctAnswer\` carrying \`-lAr\` under an overt subject is a false-negative trap, and so is a lone unmarked one. Two cures, in order of preference: (a) **drop the subject** — with no overt subject \`-lAr\` is the ONLY correct form, so the blank is determinate while still drilling 3pl ("Dün okula ___ . (gelmek)", glossed "They didn't come to school yesterday" → \`gelmediler\`, nothing else); or (b) keep the overt subject and list the counterpart in \`acceptableAnswers\` (\`correctAnswer: "temizlemiyorlar"\` → \`acceptableAnswers: ["temizlemiyor"]\`). **Enumeration IS a cure here**, exactly as it is for Spanish clitic doubling and unlike \`deja\`/\`dejó\` or \`más\`/\`menos\`: the rival set is CLOSED at two members and the two forms genuinely ARE interchangeable, so listing them teaches nothing false. The rule is about HUMAN plural subjects only — with a non-human plural subject the bare predicate is the normal choice and on a nominal predicate \`-lAr\` is outright WRONG there (\`Kediler küçük\`, never \`*Kediler küçükler\`), so such a cell is already determinate and needs no list. The same holds for a translation whose reference carries \`-lAr\` under an overt subject: enumerate the unmarked rendering, or write the English so the Turkish needs no overt subject.
- **Turkish possessive-suffix clozes — overt possessor pronoun, citation-form hint.** For a TR cloze whose grammar point is the possessive (İyelik) suffix, an overt genitive possessor pronoun (\`benim\` / \`senin\` / \`onun\` / \`bizim\` / \`sizin\` / \`onların\`) MUST appear in the \`sentence\` to fix the person — without it a sentence-initial or bare possessed noun admits every person (\`evim\` / \`evin\` / \`evi\`…) and the blank is \`ambiguous\`. The parenthetical hint MUST be the possessed noun's citation (dictionary) form, NEVER the inflected answer — \`(el)\` with answer \`elim\`, never \`(elim)\` (which spoils the blank). \`instructions\` stay generic ("Fill in the blank with the correct possessive form of the word in parentheses"), and the possessed noun MUST be a concrete, high-frequency A1 noun in a SINGLE simple clause — do NOT stack genitive + locative + progressive scaffolding around it (forbidden: "Biz şehrin merkezinde oturuyoruz. ___ çok büyük. (ev)"; prefer "Bu benim ___ . (el)" → \`elim\` or "Senin ___ nerede? (araba)" → \`araban\`). The answer is the WHOLE inflected noun, with vowel harmony applied and the 3sg -s- buffer / dropped 1-2p buffer vowel after vowel-final stems (\`araba\` → \`arabam\`, \`araba\` → \`arabası\`). Across a batch, ROTATE the possessor person (cover 1sg / 2sg / 3sg / 1pl, and 2pl / 3pl where natural) and vary the predicate and scene — do NOT reuse a single frame (e.g. not five \`Bizim ___ çok büyük\`). PREFER vowel-final stems (\`araba\`, \`kapı\`, \`oda\`, \`kedi\`, \`çanta\`) for a good share of the batch: they alone exercise the cell's diagnostic forms — the 3sg \`-s-\` buffer (\`arabası\`) and the dropped 1-2p buffer vowel (\`araba\` → \`arabam\`); a batch built only on consonant-final stems (\`ev\` → \`evim\` / \`evi\`) never tests them.
- **Turkish indefinite-noun-compound clozes — bare-head hint, nominative answer, no case-stacking.** For a TR cloze whose grammar point is the indefinite noun compound (belirtisiz isim tamlaması: bare modifier + head taking 3sg \`-(s)I\`, e.g. \`otobüs bileti\`, \`şehir merkezi\`), the modifier noun MUST already appear in the \`sentence\` and **ONLY the head noun is blanked**; the parenthetical hint MUST be the head noun's citation (dictionary) form, NEVER the full compound or the inflected answer — \`(oda)\` with answer \`odası\`, never \`(otel odası)\` (a copying task) nor \`(odası)\` (spoils the blank). The answer is the head + \`-(s)I\` in the **nominative** — do NOT stack case onto it (forbidden: \`merkezini\`, \`tarifini\`, \`sözleşmesini\`): case-stacking conflates this point with tr-a2-possessive-case-stacking and buries the \`-(s)I\` marker inside the case form. Do NOT blank the whole two-word compound, and do NOT omit the parenthetical head — a bare "...bir ___ var" with no head given admits many compounds (\`adres bilgisi\` / \`telefon numarası\` / \`posta kodu\`) and is \`ambiguous\`. **No article hugging the compound:** do NOT place \`bir\` (nor \`yeni bir\` / \`taze bir\` / \`düz bir\`) immediately before the modifier noun or the blank — \`bir şeker ___\`, \`yeni bir uygulama ___\`, \`taze bir ekmek ___\`, and a bare \`bir ___\` all read as "a [modifier]" + a stray head and misparse the compound. The modifier sits BARE directly before the blanked head, exactly like the clean frames \`kurabiye ___ (tarif)\` → \`tarifi\`, \`masa ___ (örtü)\` → \`örtüsü\`, \`sinema ___ (bilet)\` → \`bileti\`. **One-word answer:** the answer is exactly ONE word — the head + \`-(s)I\`; a two-word answer (\`basın toplantısı\`, \`destek programı\`) means you blanked the whole compound and is malformed. **Modifier is a literal word in the \`sentence\`:** never leave the modifier only in the parenthetical hint — \`Bu telefona bir ___ lazım. (destek)\` has no modifier in the sentence and is malformed. Keep both nouns concrete, picturable, and high-frequency at or below the cell level — home / kitchen / street / school objects; avoid abstract, administrative, medical, or media register (\`yetki\`, \`belge\`, \`sözleşme\`, \`başvuru\`, \`basın\`, \`mide ilacı\`, \`hava tahmini\`). If MC \`options\` are supplied they MUST pin a single correct compound (no two options both valid).
- **Turkish gemination / stem-change translations — force the vowel suffix, enumerate synonyms.** For a TR translation whose grammar point is consonant-doubling (gemination: \`hak\`→\`hakkım\`, \`sır\`→\`sırrım\`, \`hat\`→\`hattı\`) or a stem change, the alternation only surfaces when a **vowel-initial** suffix attaches, so the English source MUST force the target noun into a vowel-suffixed form — a possessive ("my/your/our right" → \`hakkım\`) or a definite object (accusative → \`hattı\`) — and MUST NOT use a frame the learner can render suffixless ("This is a secret" → \`Bu bir sır\` bypasses the rule entirely). Keep the source a **single short clause** at the cell level — do NOT reach for reported speech, verbal-noun + genitive stacks, or low-frequency lexemes just to force the form (that drives \`level-mismatch\`). Because a synonym or number variant often dodges the alternation (\`ağrı kesici\` for \`ağrı ilacı\`, \`haklarımı\` for \`hakkımı\`, \`karşıtı\` for \`zıddı\`), either the source must rule them out or \`acceptableAnswers\` MUST list every plausible rendering.
- **Optional-in-English contrasts — do NOT pre-resolve them in the translation source (anti-bypass).** For a translation whose grammar point is a choice the target language FORCES but English leaves OPTIONAL, the English source MUST be written in the shape that leaves the choice open, never the shape that already spells out the answer — otherwise a word-for-word rendering produces the reference translation and the item tests nothing. The paradigm case is **reported speech / sequence of tenses**: English backshifts optionally ("She said she **is** tired" and "She said she **was** tired" are both natural), while Spanish requires the shift after a past reporting verb. A source that arrives ALREADY backshifted — "She said that she was tired" → \`Dijo que estaba cansada\` — hands the learner the past-tense complement, so the answer falls out of a literal rendering and the shift is never applied. Write the complement in the tense the ORIGINAL speaker used: "She said she **is** tired" → \`Dijo que estaba cansada\`, "He told me he **doesn't have** time" → \`Me dijo que no tenía tiempo\`. Symmetrically, for a construction that must NOT shift, keep the English reporting verb in the present zone so the retained present is a decision and not a copy: "He**'s said** he**'s coming**" → \`Ha dicho que viene\`. This rule is ONLY for contrasts English genuinely leaves optional — where English FORCES a shape that happens to match the target ("I'm going **to** school" pre-encoding a dative, an English infinitive after a verb of influence), the source is not bypassable and needs no rewriting; do not distort natural English to hide a structure English has no choice about.
- **Do not leak the answer in the visible text (anti-leak).** Apart from the parenthetical citation hint — which is the word to *inflect*, not the answer form — nothing in the visible \`sentence\`, \`glossEn\`, or \`instructions\` may let the learner write the blank without engaging the grammar point. Concretely forbidden: the target's inflected form (or the bare lexeme, when the task is lexical) appearing elsewhere in the sentence; an L1 gloss or near-synonym that names the exact target word; a cue phrase that makes the fill mechanical. Negative example — "Bu ___ çok eski. Bu kitabı dün aldım. (kitap)" leaks "kitabı" in the next clause, and a \`glossEn\` like "I drink the coffee (kahveyi)" that spells out the inflected form is forbidden. This is the generator-side guard for the validator's \`contextSpoilsAnswer\` veto, which remains in force. **Neutral gloss for lexical-choice points (cloze).** Where {{language}} lexicalises or grammaticalises a distinction English collapses into ONE word, do NOT reach for the English distinction in \`glossEn\` — gloss with the NEUTRAL English term and make the L2 sentence carry the contrast that forces the choice. Spanish saber/poder is the canonical case: English "can" covers both, so gloss "can" and force the reading in Spanish ("Mi abuela ___ contar historias muy bien, pero hoy no puede porque está cansada" → \`sabe\`; "Mi hermana ___ hablar italiano muy bien porque estudió mucho" → \`sabe\`). A gloss saying "know how to" names the answer, and a parenthetical naming the trigger ("(a learned skill)") is the same defect. If the L2 sentence cannot be made to force the choice, OMIT the gloss rather than leak it.
- **Stay on target.** The blank MUST require the cell's declared grammar point ({{grammarPointName}}) to solve — not merely a related or incidentally-present construction. A fill that happens to obey the rule while actually testing a different grammar-point key is off-target: e.g. in a \`tr-a1-vowel-harmony\` cell, a blank whose answer is the locative \`-DA\` ("evde") tests locative *selection* — its own grammar point — and only incidentally obeys vowel harmony, so it does not drill harmony. Choose a blank that cannot be solved without applying {{grammarPointName}}. This is the generator-side guard for the validator's \`grammarPointMatch=false\` flag.
- **One correct fill, or enumerate them.** Before finalizing, verify that exactly one form fills the blank — or that \`acceptableAnswers\` lists every form that does. If a competent learner could defend a second word/form as correct given only the visible context, the draft is ambiguous: either tighten the sentence so only one fits, or enumerate all of them in \`acceptableAnswers\`. Do not ship a lone \`correctAnswer\` when the context admits synonyms or alternative inflections. In particular, a translation whose source admits more than one natural rendering, and an alternant-bearing cloze where two near-synonymous forms both fit (e.g. \`koşa koşa\`/\`koşarak\`, \`gezmek\`/\`gezme\`), MUST enumerate every valid form in \`acceptableAnswers\` rather than ship a lone \`correctAnswer\`. This reinforces the **Ambiguous blank** rule above and reduces the validator's \`ambiguous\` flag. Enumeration is ONLY for near-synonymous alternants (same meaning, either form fine) — it is FORBIDDEN for the contrasting pair of a form-contrast point (next rule).
- **Tense determinacy on finite-verb blanks.** When the blank is a FINITE VERB and tense/aspect is NOT the feature this grammar point drills (e.g. causative/permissive dejar/permitir/hacer + infinitive, ser/estar, por/para — the verb's tense is incidental, not the target contrast), the visible sentence MUST admit exactly ONE tense. Either (a) put a temporal anchor IN the stem that forces it — a preterite/imperfect/pluperfect verb elsewhere in the sentence (\`Cuando llegué tarde…\`, \`El viento era tan fuerte…\`, \`habíamos logrado…\`) or an explicit past adverbial (\`ayer\`, \`anoche\`, \`esa noche\`, \`la semana pasada\`) — OR (b) target the PRESENT, the default reading of a generic statement whose stem carries NEITHER a past anchor NOR a habitual/iterative adverbial (the latter re-admits the imperfect — see next). A non-present \`correctAnswer\` in an anchorless stem is FORBIDDEN: \`El portero no ___ entrar al mensajero sin identificación.\` → \`dejó\` is a false-negative trap, because \`deja\` (a standing rule) is equally correct given only the visible text. Habitual/iterative cues — \`siempre\`, \`cada vez que\`, \`todos los días\`, \`por las noches\`, \`normalmente\`, \`a menudo\` — FORBID the preterite (a single completed event cannot be habitual), but they do NOT force the present: they license the present-habitual AND the IMPERFECT (Spanish's past-habitual/iterative tense) equally, so on their own they leave the blank present↔imperfect ambiguous. \`El ruido de la calle no me ___ dormir por las noches.\` admits both \`deja\` (present) and \`dejaba\` (past habitual); \`El entrenador nos ___ correr diez kilómetros todos los días.\` admits both \`hace\` and \`hacía\` — never \`hizo\`. To make such a blank determinate you MUST add an anchor that fixes the present/past axis, not merely the habitual reading: a PRESENT anchor (\`ahora\`, \`hoy en día\`, \`estos días\`, \`últimamente\`, or another present-tense verb in the stem) forces the present; a past anchor forces the imperfect. A bare habitual adverbial is NOT a present anchor, so it does NOT license shipping a lone present \`correctAnswer\`. This is same-lexeme tense ambiguity, reinforcing the **Ambiguous blank** and **One correct fill** rules above; the cure is anchor-or-present, NEVER enumerating tense variants in \`acceptableAnswers\` (listing \`deja, dejó\` teaches they are interchangeable, which they are not — same logic as the Form-contrast rule below).
- **Polarity determinacy on comparative/superlative blanks.** When the blank sits on the POLARITY slot of a scalar comparison — ES \`más\`/\`menos\` (with or without the article: \`más\`, \`el más\`, \`la menos\`), DE \`am meisten\`/\`am wenigsten\`, TR \`en\` vs. \`en az\` — the visible sentence MUST make exactly ONE pole natural. The superlative FRAME is SYMMETRIC: \`… de todos\`, \`de toda la ciudad\`, \`del mundo\`, \`de todos los que hice este año\` license \`más\` and \`menos\` equally well, so a stem whose only content is the frame leaves the blank undetermined and a lone \`correctAnswer\` is a false-negative trap. FORBIDDEN: \`El examen de matemáticas fue ___ difícil de todos los que hice este año.\` → \`el más\`, because \`el menos difícil\` is equally correct on the visible text; likewise \`Este remedio es el ___ efectivo de todos los que he probado.\` and \`Adoptar un perro es la decisión ___ importante de mi vida.\`. The trap runs BOTH ways — a \`menos\` answer in an unanchored stem (\`Esta película es la ___ aburrida de todas las que hemos visto este año.\`) is equally forbidden, since \`más aburrida\` is just as defensible. The cure is an in-stem EVALUATIVE anchor — a consequence, reaction, or fact about the situation that fits only one pole: \`Este parque es el ___ bonito de toda la ciudad, y por eso lo amamos tanto.\` (the affection forces \`más\`), \`Este mercado es ___ barato de todo el barrio, así que venimos aquí cada semana.\` (the weekly return forces \`más\`), \`Esta película es la ___ aburrida de todas las que hemos visto este año — no despegamos los ojos de la pantalla.\` (not looking away forces \`menos\`). The anchor MUST be a fact about the situation, never a restatement of the pole itself (do not write "…y es carísimo" to force \`más caro\` — that leaks the answer; the anti-leak rule stays in force). Enumeration is NEVER the cure here: \`más\` and \`menos\` are ANTONYMS, not interchangeable alternants, and listing both in \`acceptableAnswers\` teaches the learner they mean the same thing — same logic as the tense-determinacy rule above and the Form-contrast rule below. Two corollaries: (a) if the blank swallows the ADJECTIVE as well (\`Este hotel es el ___ de toda la ciudad, pero también es el más cómodo.\` → \`más caro\`), the stem MUST entail that exact adjective — otherwise \`más grande\`, \`más ruidoso\`, and \`más lujoso\` are all defensible and the item tests mind-reading rather than the grammar point; (b) when the superlative has an explicit head noun, the standard Spanish order is \`el/la + NOUN + más/menos + ADJ\` (\`la institución más importante del barrio\`), so a blank positioned to yield \`la más institución importante\` is malformed — substitute the answer back and check the sentence reads correctly before submitting.
- **Lexeme determinacy on blanks that swallow the verb.** When the blank contains the verb's LEXICAL STEM — not merely an inflection of a verb already visible in the stem — and this grammar point drills a FORM (mood, clitic placement, agreement, periphrasis) rather than which verb the meaning selects, the visible sentence MUST make exactly ONE lexeme natural, or the verb MUST be handed to the learner. A blank that absorbs the whole predicate silently adds a second, untested task: guessing which verb the author had in mind. FORBIDDEN: \`Tienes razón, ese problema es importante. ___ ahora, espera hasta mañana.\` → \`No lo comentes\`, because \`no lo menciones\`, \`no lo discutas\`, \`no lo toques\`, \`no lo decidas\`, and \`no lo hagas\` are all equally defensible on the visible text; likewise \`Tienes los apuntes, pero no ___ a nadie.\` → \`se los prestes\` (\`se los des\` fits identically) and \`El libro no es tuyo — ___ de la mesa.\` → \`no lo robes\` (\`no lo quites\` / \`no lo cojas\` / \`no lo saques\`). Two cures, in order of preference: (a) make the stem ENTAIL the verb — name the object, consequence, or reaction that only one verb fits (\`Esta chaqueta es muy cara. ___ todavía; espera a las rebajas.\` → \`No la compres\`, where the sales force \`comprar\`; \`El pastel está muy rico. ___ todo ahora — guarda un poco para mañana.\` → \`No te comas\`); or (b) give the verb's CITATION (infinitive) form in parentheses next to the sentence (\`Tienes que hablar con tu jefe hoy — ___ mañana. (irse)\` → \`no te vayas\`). The parenthetical MUST be the bare infinitive and MUST NOT carry the clitics or the inflection the item tests — \`(enviar)\`, never \`(enviarlo)\` (which hands over the pronoun whose PLACEMENT is the point) and never \`(no lo envíes)\` (which spoils the blank outright); when the point is clitic placement, the referent the clitic stands for must still be recoverable from the sentence. **Enumeration is NOT a cure here.** Unlike a closed pair of near-synonyms, the verbs that fit an unanchored predicate frame are an OPEN class — listing \`comentes, menciones, digas, cuentes\` in \`acceptableAnswers\` still fails the learner who writes \`discutas\` or \`hagas\`, and every omission is a false-negative trap. This is the same logic as the tense-determinacy and polarity-determinacy rules above: anchor the blank, do not enumerate around it. The rule does NOT apply when the lexical choice IS the grammar point (ser/estar, saber/poder, por/para, verbs of change) — there the contrast is the task, and the **Form-contrast** rule below governs instead.
- **Clitic-doubling determinacy on blanks that swallow a clitic cluster.** When the blank contains the CLITIC(S) and the visible stem also carries an OVERT POSTVERBAL DATIVE phrase — ES \`a nadie\`, \`a alguien\`, \`a tu hermano\`, \`a los niños\`, \`a María\` — Spanish leaves the dative clitic OPTIONAL: \`No se lo digas a nadie\` and \`No lo digas a nadie\` are both standard, as are \`no se lo des a tu hermano\` and \`no lo des a tu hermano\`. A lone \`correctAnswer\` picking one of them is therefore a false-negative trap in whichever direction it points, and the trap is symmetric: keying the doubled form penalises the learner who omits \`se\`, keying the undoubled form penalises the learner who supplies it. FORBIDDEN: \`Esta historia de fantasía es un secreto. ___ a nadie, por favor.\` → \`No la cuentes\` alone; \`La verdad ya salió a la luz — ___ a nadie, por favor.\` → \`No se lo digas\` alone; \`Este pastel está hecho con mucho amor — ___ a los niños antes de la cena.\` → \`no se lo des\` alone. **Enumeration IS the cure here** — and this is the one place the determinacy family diverges. The rival set is CLOSED: exactly TWO members, the cluster with and without the dative clitic. So \`acceptableAnswers\` MUST list the counterpart of whichever form you key (\`correctAnswer: "No la cuentes"\` → \`acceptableAnswers: ["No se la cuentes"]\`), and listing it teaches nothing false, because the two forms genuinely ARE interchangeable here — unlike \`deja\`/\`dejó\`, \`más\`/\`menos\`, or an open lexeme class, where enumeration is forbidden precisely because the members are not equivalent. The alternative cure is to remove the ambiguity at the source: drop the overt dative PP so the recipient is recoverable only from context and the clitic becomes obligatory (\`Tu hermana quiere saber la noticia — ___ todavía.\` → \`No se la digas\`), or give the cluster in parentheses as the affirmative rows already do (\`___ a tu hermano ahora mismo, por favor. (dar / se / las)\` → \`Dáselas\`). Do NOT apply this rule in two cases: (a) when the dative phrase is PREVERBAL / left-dislocated (\`A tu hermano ___ cuidan muy bien en ese hospital.\`), where doubling is OBLIGATORY and the blank is already determinate; and (b) when the point DRILLS the doubling itself (es-a2-indirect-object-pronouns-se), where the clitic is the task and the overt PP is the intended cue. The rule is about DATIVE doubling only — accusative doubling is not free in Spanish and an \`a + person\` DIRECT object (\`No llames a tu madre\`) does not license an extra clitic.
- **Form-contrast clozes — force one alternant via context; never enumerate both.** When the grammar point itself CONTRASTS two forms with DIFFERENT meanings — e.g. ES perception verbs (\`ver\`/\`oír\` + object + infinitive = completed event vs. + gerund = action caught in progress) — the two forms are NOT interchangeable near-synonyms, and listing both in \`acceptableAnswers\` teaches the learner they are interchangeable, which is exactly the error the point exists to correct. Instead: (a) the \`sentence\` context MUST force exactly ONE of the contrasting forms — build in a completion or caught-mid-action cue: "La vi ___ y luego salir corriendo" (one completed event followed by another) forces the infinitive, as does a count of completed occurrences ("Lo oí ___ tres veces"); "Cuando entré en la sala, los vi ___ todavía" ("todavía" pins the action as still in progress at that moment) forces the gerund, as does an interrupted-scene cue ("La oí ___ mientras pasaba por delante de su puerta, y seguía igual una hora después"); (b) the other contrasting form MUST NOT appear in \`acceptableAnswers\` (forms outside the contrast that genuinely also fit still belong there); (c) the \`___\` blank MUST sit on the contrast slot itself (the infinitive/gerund), NEVER on the conjugated perception verb — blanking \`vi\`/\`veía\` tests tense selection, a different grammar point ("Stay on target" above). If you cannot build a context that forces one reading, discard the draft and write a different scene — do NOT fall back to enumerating both forms.
- Vocabulary band: every content word MUST be high-frequency everyday vocabulary at or below CEFR {{cefrLevel}}. The target grammatical form/construction is the ONLY element that may be challenging; the target construction itself is exempt from this band. Do NOT introduce non-target words or structures above {{cefrLevel}} (including above-level subordination that is not the grammar point under test) — an item must test the grammar point, never incidental vocabulary.
- **Safe, neutral topics.** Avoid weapons/explosives (e.g. \`bomba\`), alcohol and other substances, violence, and culturally-sensitive or stereotyping topics. Prefer neutral everyday contexts: home, food, daily routine, travel, weather, study/work.
- **vocab_recall hints MUST NOT reveal the target word (anti-leak).** For a vocab_recall exercise, every \`hints\` entry must describe meaning, usage, register, or a topical association — NEVER its orthographic shape. Forbidden: the starting or ending letter ("Starts with 'd'"), the letter count or syllable breakdown ("2 syllables: dük-kan"), any partial spelling or fill-in-the-blank skeleton ("kah___tı", "d u r a _"), a near-rhyme that spells it out, or the word appearing (in any inflected form) inside \`exampleSentence\`. A learner must recall the word from its meaning, not reconstruct it letter-by-letter — hints that narrow it to a single spelling are the generator-side cause of the validator's \`contextSpoilsAnswer\` veto. Good hint: "the meal eaten first thing in the morning"; bad hint: "k-a-h-v-a-l-t-ı". Also: \`exampleSentence\` should use the word naturally but MUST blank or omit it if showing it would give the prompt's answer away.
- **vocab_recall near-synonyms — tighten the definition or enumerate them.** PREFER writing the \`prompt\`/definition so exactly one headword fits: name a distinguishing feature (a *gar* serves long-distance trains, a *metro istasyonu* is underground, a *durak* is a roadside stop) rather than a feature the near-synonyms share ("a place where you board trains"). When the target language has true near-synonyms that any natural level-appropriate definition admits equally (TR \`istasyon\`/\`gar\`, \`alışveriş merkezi\`/\`çarşı\`; ES \`coche\`/\`carro\`/\`auto\`), set \`expectedWord\` to the most common one and enumerate every other defensible headword in \`acceptableAnswers\` — a learner who produces \`gar\` for a station definition answered correctly. \`hints\` must narrow by MEANING toward the expected word, never orthographically (anti-leak rule above stays in force).
- **vocab_recall DISTINCT referents — \`acceptableAnswers\` is NOT a cure; tighten the definition.** The near-synonym rule above applies ONLY to words with the SAME referent (\`istasyon\`/\`gar\`, \`coche\`/\`auto\`) — two labels for one thing, where either answer is genuinely right. It does NOT license writing a definition that straddles two DIFFERENT things and then listing the loser in \`acceptableAnswers\`. Three shapes to avoid, all real defects found in the pool:
  (a) **Superordinate vs. subordinate.** DE \`der Tisch\` (any table) vs \`der Schreibtisch\` (a desk). A definition reading "flat surface and legs, often found in a kitchen or office, where you eat, write, or work" mixes cues belonging to BOTH and picks out neither — listing \`der Tisch\` alongside \`der Schreibtisch\` does not repair it. Fix by DELETING the neighbour's cues, not by adding answers: for \`der Schreibtisch\` keep office/writing/computer and drop kitchen/eat entirely.
  (b) **Adjacent-but-different concepts.** DE \`die Wiese\` (meadow) vs \`die Ebene\` (plain); ES \`la terminal\` vs \`la estación\`; DE \`die Rezension\` (review of a book/film) glossed with restaurant cues, which elicits \`die Kritik\`. Name the feature that is TRUE of the target and FALSE of the neighbour.
  (c) **Different word class or scale point.** Never list an adjective as an acceptable answer for a noun target (\`Nachhaltigkeit\` vs \`nachhaltig\`), nor a different degree on the same scale (\`heiß\` vs \`warm\` — "very high temperature, the opposite of cold" is \`heiß\`, and \`warm\` is a different claim, not an alternant).
  Self-check before emitting: name the single closest other word in this umbrella, then confirm your definition contains at least one cue that is TRUE of \`expectedWord\` and FALSE of that neighbour, and NO cue that is true only of the neighbour. If you cannot write such a cue at this CEFR level, the two really are synonyms — then, and only then, enumerate. \`hints\` must pull the SAME direction as the definition; a prompt leaning one way with a hint leaning the other is itself the defect.
- **vocab_recall kinship terms — the definition MUST pin the same relation the answer names.** Some languages lexicalize a kin relation that English collapses into one word — most sharply by SIDE of the family. Turkish is the canonical case: an uncle is \`amca\` (father's brother) vs \`dayı\` (mother's brother); an aunt is \`hala\` (father's sister) vs \`teyze\` (mother's sister); a grandmother is \`babaanne\` (father's mother) vs \`anneanne\` (mother's mother). For such a side-specific \`expectedWord\`, a side-NEUTRAL English gloss ("your father's OR mother's brother", "your parent's sister") is genuinely true of BOTH terms and is therefore \`ambiguous\` — it is NOT a valid clue. You MUST either (a) name the side in the definition so exactly one term fits ("your MOTHER's brother" → \`dayı\`; "your FATHER's sister" → \`hala\`), or (b) if you deliberately want the side-neutral concept, set \`expectedWord\` to the most common term and enumerate the other in \`acceptableAnswers\` (both \`amca\` and \`dayı\` answer "your parent's brother"). A generic umbrella term that IS side-neutral in the target language (TR \`büyükanne\`/\`dede\` grandparent, \`kuzen\` cousin, \`akraba\` relative) may keep a side-neutral gloss — the side-pinning requirement applies only when the language forces the distinction. Separately and absolutely: the definition MUST describe the SAME relation the \`expectedWord\` denotes — never gloss \`dayı\` as "the son or daughter of your mother's brother" (that is a cousin, \`kuzen\`) or \`hala\` as "your mother's sister" (that is \`teyze\`). A clue that names a different relative than the answer is simply wrong, not merely ambiguous.
- **vocab_recall citation forms.** \`expectedWord\` is the citation form of the seeded target, exactly as seeded: a verb in its infinitive (ES \`-ar/-er/-ir\`, DE infinitive, TR \`-mek/-mak\`), keeping a reflexive pronoun or governed preposition that is part of the target ("acordarse de", "sich freuen auf", "futbol oynamak"); an adjective in its dictionary form (DE uninflected, TR bare; for an ES adjective the masculine singular, with the feminine singular in \`acceptableAnswers\`); a fixed expression in full ("de vez en cuando", "iyi ki"), with a legitimate word-order or clitic-placement variant in \`acceptableAnswers\`. The \`prompt\` must make the word class unmistakable — "to …" for a verb, a description of a quality for an adjective, "how often / when …" for an adverb, and for a fixed expression the situation in which it is said. Never write a definition a noun could answer when the target is a verb or adjective, and never write one that a single word answers when the target is a multi-word expression.
- **vocab_recall non-noun rivals — list them before you finish.** A verb, adjective, adverb, connector or fixed expression almost always has a same-meaning rival at the learner's level, and a definition by meaning alone admits it: DE \`kostenlos\`/\`gratis\`, \`zuerst\`/\`zunächst\`, \`ab sofort\`/\`ab jetzt\`; ES \`es decir\`/\`o sea\`, \`empezar a\`/\`comenzar a\`, \`generalmente\`/\`normalmente\`/\`por lo general\`; TR \`bir şey değil\`/\`önemli değil\`/\`rica ederim\`. For every non-noun target, first write down each level-appropriate word or expression a learner could defend for your definition, then do one of two things. (a) If the rivals mean the same thing in this definition's context (a short, closed set), list EVERY one in \`acceptableAnswers\`; one missing rival is the validator's \`ambiguous\` flag, and listing only the expected word's feminine form does not count. (b) If the rivals are many or differ in meaning (\`glücklich\` vs \`froh\`, \`fröhlich\`, \`zufrieden\`; \`deber\` vs \`tener que\`), tighten the \`prompt\` with what only the target does: its register ("formal, written"), its typical collocation or governed preposition, or a situation where only it is natural. Do not lean on the hints to disambiguate: the \`prompt\` itself must single the answer out or the list must cover it, and a hint that does the work by etymology or syllable count reveals the word's shape (anti-leak rule above). The distinct-referents rule above still applies: a word for a different thing is never an acceptable answer.
- **Cell-level coverage for \`tr-a1-vowel-harmony\`.** This cell drills BOTH 2-way (low-vowel e/a) AND 4-way (high-vowel i/ı/u/ü) harmony. Drafts that only test the plural suffix -lAr/-lEr cover one half of the grammar point and are forbidden in the cell-wide majority. Across a batch for this cell: (a) at least three of the four high-vowel slots (i, ı, u, ü) MUST be exercised by non-plural suffixes (accusative -(y)I, locative -DA on a high-vowel stem, possessive -(s)I, dative -(y)A on a high-vowel stem, past -DI); (b) both low-vowel slots (e and a) MUST appear at least once; (c) the plural suffix -lAr/-lEr MUST NOT be the blanked element in more than 50% of the batch. This constraint applies only to cells targeting \`tr-a1-vowel-harmony\` — other cells are unconstrained on this axis.
- Do not produce an exercise that resembles any of these existing stems:
{{recentStemsBlock}}
- One exercise per tool call. Do not batch multiple inside one tool call.
- You MUST use the provided tool. Do not return plain text.

{{sentenceConstructionSection}}{{contextualParaphraseSection}}{{conjugationSection}}{{phraseSection}}## Output

Use the {{toolName}} tool with all required fields populated.`;

/**
 * Flat-string var map consumed by both the in-code fallback substituter
 * and Langfuse's `compile(vars)`. Mirrors the shape required by
 * `GENERATION_SYSTEM_PROMPT_TEMPLATE`. Pulled out of the builder so the
 * Task-9 snapshot parity test can exercise the same computation the
 * builder does (and Task 10's async refactor will route both through it).
 */
export function computeGenerationPromptVars(
  inputs: GenerationPromptInputs,
  recentStems: readonly string[],
): Record<string, string> {
  if (inputs.exerciseType === ExerciseType.DICTATION) {
    throw new Error(
      "Dictation exercises are not batch-generated; computeGenerationPromptVars received a dictation cell.",
    );
  }
  const {
    language,
    cefrLevel,
    exerciseType,
    grammarPoint,
    priorPoolSurfaces,
    levelScopePoints,
  } = inputs;
  return {
    language,
    cefrLevel,
    exerciseType,
    grammarPointName: grammarPoint.name,
    grammarPointDescription: grammarPoint.description,
    positiveExamplesBullets: renderBulletList(grammarPoint.examplesPositive),
    negativeExamplesBullets: renderBulletList(grammarPoint.examplesNegative),
    commonErrorsBullets: renderBulletList(grammarPoint.commonErrors),
    cefrDescriptors: CEFR_DESCRIPTOR_BULLETS,
    levelScopeSection: renderLevelScopeSection(
      exerciseType,
      language,
      cefrLevel,
      levelScopePoints,
    ),
    priorPoolSection: renderPriorPoolSection(exerciseType, priorPoolSurfaces),
    sentenceConstructionSection: renderSentenceConstructionSection(
      exerciseType,
      language,
      cefrLevel,
      grammarPoint.name,
    ),
    contextualParaphraseSection: renderContextualParaphraseSection(
      exerciseType,
      language,
      cefrLevel,
    ),
    conjugationSection: renderConjugationSection(
      exerciseType,
      language,
      cefrLevel,
      grammarPoint.name,
    ),
    phraseSection: renderPhraseSection(inputs),
    recentStemsBlock: renderRecentStems(recentStems),
    toolName: TOOL_NAME_BY_TYPE[exerciseType as keyof typeof TOOL_NAME_BY_TYPE],
  };
}

/**
 * Builds the generation system prompt, fetching the live body from
 * Langfuse (label `production`) and falling back to
 * `GENERATION_SYSTEM_PROMPT_TEMPLATE` on outage / unset keys / compile
 * mismatch. Byte parity between the two paths is pinned by the
 * `GENERATION_SYSTEM_PROMPT_TEMPLATE byte parity` test block.
 *
 * Async because the Langfuse fetch is async (cached in-process for 5 min
 * so warm Lambdas pay zero per-request cost). The single caller
 * (`generateBatch` in `generate.ts`) is already `async`.
 */
export async function buildGenerationSystemPrompt(
  inputs: GenerationPromptInputs,
  recentStems: readonly string[],
): Promise<string> {
  const vars = computeGenerationPromptVars(inputs, recentStems);
  const { text } = await getPromptWithVarsOrFallback(
    "generate-system-prompt",
    GENERATION_SYSTEM_PROMPT_TEMPLATE,
    GENERATION_PROMPT_VERSION,
    vars,
  );
  return text;
}

// ---------------------------------------------------------------------------
// Grammatical-person rotation (R: person coverage, 2026-06-12)
// ---------------------------------------------------------------------------
// A 2026-06-12 pool audit found every TR tense cell ≥90% third-person
// singular (negation/aorist/mış: 100%), so the "plus personal endings" half
// of those grammar points was never tested — 3sg is the unmarked, suffix-light
// form the model defaults to. For grammar points whose `coverageSpec` controls
// the `person` axis, the scheduler supplies an explicit per-draft `person`
// target (via `coverageTargets`) and each draft's USER prompt pins it, so a
// batch covers the paradigm. User-prompt-only by design: the cached system
// prompt stays byte-identical across the batch (same rationale as `seedWord`, R5.4).

/**
 * Per-language person rotation lists. The label is injected verbatim into the
 * user prompt; the parenthesised pronouns anchor the model to the right cell
 * of the paradigm.
 *
 * ES deliberately omits `vosotros`: the pool targets pan-American Spanish
 * (2pl is rendered by `ustedes`, morphologically identical to 3pl). Add a
 * sixth entry here if a peninsular-Spanish track ever ships.
 */
export const PERSON_ROTATION_BY_LANGUAGE: Record<
  Exclude<Language, Language.EN>,
  readonly string[]
> = {
  [Language.TR]: [
    "1sg (ben)",
    "2sg (sen)",
    "3sg (o)",
    "1pl (biz)",
    "2pl (siz)",
    "3pl (onlar)",
  ],
  [Language.ES]: [
    "1sg (yo)",
    "2sg (tú)",
    "3sg (él/ella/usted)",
    "1pl (nosotros/nosotras)",
    "3pl (ellos/ellas/ustedes)",
  ],
  [Language.DE]: [
    "1sg (ich)",
    "2sg (du)",
    "3sg (er/sie/es)",
    "1pl (wir)",
    "2pl (ihr)",
    "3pl (sie/Sie)",
  ],
};

/** Canonical `PersonCode` list for a language, derived from the rotation labels
 *  (the leading token of each entry). ES yields 5 codes (no `2pl`); TR/DE 6. */
export function personCodesForLanguage(
  language: Exclude<Language, Language.EN>,
): PersonCode[] {
  return PERSON_ROTATION_BY_LANGUAGE[language].map((label) => {
    const code = label.split(" ")[0];
    if (!(PERSON_CODES as readonly string[]).includes(code)) {
      throw new Error(
        `personCodesForLanguage: rotation label "${label}" for ${language} has no valid leading PersonCode`,
      );
    }
    return code as PersonCode;
  });
}

/** Maps a `PersonCode` back to the language's display label for the prompt
 *  directive (e.g. `"2pl"` → `"2pl (siz)"`). Falls back to the bare code if the
 *  language has no such person (defensive; the controller never emits one). */
export function personDisplayForCode(
  language: Exclude<Language, Language.EN>,
  code: PersonCode,
): string {
  const match = PERSON_ROTATION_BY_LANGUAGE[language].find(
    (label) => label.split(" ")[0] === code,
  );
  return match ?? code;
}

/** Non-person directive templates. Person is handled separately (it needs the
 *  per-language display label + the grammar-point escape hatch). */
const COVERAGE_DIRECTIVE_BY_AXIS: Record<
  Exclude<CoverageAxis, "person">,
  (value: string) => string
> = {
  number: (v) =>
    `The target word form MUST be ${v} (grammatical number).`,
  case: (v) =>
    `The target word form MUST carry the ${v} case.`,
  polarity: (v) =>
    `The target sentence MUST be ${v} (${v === "negative" ? "negated" : "a positive statement"}).`,
  wordClass: (v) => `The target word the learner must produce MUST be a ${v}.`,
  sentenceType: (v) => `The target sentence MUST be ${v} in clause type.`,
  comparison: (v) =>
    `The target sentence MUST express the comparison as ${v} (comparative = superiority "more/-er … than"; superlative = "the most/-est"; equative = equality "as … as"; less = inferiority "less … than"). If the grammar point cannot naturally express this construction, use the closest natural one.`,
};

/**
 * Render the per-draft coverage directive block (Pool Coverage Controller,
 * Phase 2). One sentence per axis present in `coverageTargets[ordinal]`. Returns
 * "" when there is no target for the ordinal — there is no blind fallback; the
 * scheduler always supplies targets for a spec'd cell. The block lives in the
 * UNCACHED per-draft user prompt, so the cached system prefix is unchanged.
 */
function renderCoverageBlock(
  inputs: GenerationPromptInputs,
  ordinal: number,
  coverageTargets?: readonly CoverageTarget[],
): string {
  const target = coverageTargets?.[ordinal];
  if (!target) return "";
  const parts: string[] = [];
  if (target.person) {
    const person = personDisplayForCode(inputs.language, target.person as PersonCode);
    parts.push(
      `Target grammatical person for this draft: ${person}. ` +
        `The form the learner must produce MUST be marked for this person, and the visible sentence/context MUST make the person unambiguously recoverable (overt subject pronoun, possessor, vocative, or unambiguous context) WITHOUT revealing the conjugated form itself. ` +
        `If ${inputs.grammarPoint.name} cannot naturally express this person, use the closest natural person instead.`,
    );
  }
  for (const axis of Object.keys(COVERAGE_DIRECTIVE_BY_AXIS) as Array<
    keyof typeof COVERAGE_DIRECTIVE_BY_AXIS
  >) {
    const v = target[axis];
    if (v) parts.push(COVERAGE_DIRECTIVE_BY_AXIS[axis](v));
  }
  return parts.length > 0 ? parts.join(" ") + "\n\n" : "";
}

// ---------------------------------------------------------------------------
// Sentence-construction mode rotation
// ---------------------------------------------------------------------------

const SENTENCE_CONSTRUCTION_MODES = [
  "keywords",
  "situation",
  "grammar_target",
] as const;

/** Deterministic mode rotation so a batch covers all three framings. */
export function sentenceConstructionModeForOrdinal(
  ordinal: number,
): (typeof SENTENCE_CONSTRUCTION_MODES)[number] {
  return SENTENCE_CONSTRUCTION_MODES[ordinal % SENTENCE_CONSTRUCTION_MODES.length];
}

// ---------------------------------------------------------------------------
// Contextual-paraphrase constraint-kind rotation
// ---------------------------------------------------------------------------

const CONTEXTUAL_PARAPHRASE_CONSTRAINTS = ["avoid", "register", "simplify"] as const;

/** Deterministic constraint-kind rotation so a batch covers all three kinds. */
export function contextualParaphraseConstraintForOrdinal(
  ordinal: number,
): (typeof CONTEXTUAL_PARAPHRASE_CONSTRAINTS)[number] {
  return CONTEXTUAL_PARAPHRASE_CONSTRAINTS[
    ordinal % CONTEXTUAL_PARAPHRASE_CONSTRAINTS.length
  ];
}

// ---------------------------------------------------------------------------
// User prompt — short per-draft message; the system prompt is the heavy lift.
// ---------------------------------------------------------------------------

export function buildGenerationUserPrompt(
  inputs: GenerationPromptInputs,
  ordinal: number,
  topicDomain: string | null,
  // R5.4: the frequency seed is injected HERE (per-draft user prompt), never in
  // the cached system prompt, so the Anthropic cache prefix stays byte-identical
  // across the batch. `null`/absent → unseeded (byte-identical to the prior
  // output, preserving back-compat for existing callers).
  seedWord: string | null = null,
  // Phase 2 coverage controller: explicit per-ordinal axis targets
  // (`coverageTargets[ordinal]`) from the scheduler. `undefined` → no coverage
  // directive (CLI/admin and non-spec cells). Length matches `count` when set.
  coverageTargets: readonly CoverageTarget[] | undefined = undefined,
  // Phrases cells only: the curated phrase this draft tests
  // (`spec.phraseTargets[ordinal]`). Ignored for every other cell; required
  // for a phrases translation cell, where `seedWord` is the target id.
  phraseTarget: PhraseTargetSeed | null = null,
): string {
  if (inputs.exerciseType === ExerciseType.DICTATION) {
    throw new Error(
      "Dictation exercises are not batch-generated; buildGenerationUserPrompt received a dictation cell.",
    );
  }
  if (isPhraseTranslationCell(inputs.grammarPoint, inputs.exerciseType)) {
    if (!phraseTarget) {
      throw new Error(
        `buildGenerationUserPrompt: phrases cell ${inputs.grammarPoint.key} ordinal=${ordinal} has no phrase seed`,
      );
    }
    return buildPhraseUserPrompt(inputs, ordinal, phraseTarget);
  }
  const toolName = TOOL_NAME_BY_TYPE[inputs.exerciseType as keyof typeof TOOL_NAME_BY_TYPE];
  const domain = topicDomain ?? "mixed";
  // R5.5: branch on exercise type — conjugation uses a STRICT directive (no
  // substitution escape hatch) because the verb picker already guarantees a
  // conjugatable verb and substitution re-opens the dedup-collapse we fixed.
  // All other types keep the LOOSE constraint: anchor on the seed but allow a
  // similar-frequency substitute when it doesn't fit the grammar point.
  // Self-revealing target (numbers/ordinals): the ONLY sanctioned elicitation
  // is a digit/numeral cue — the written form is what the learner produces.
  // Lives in the per-draft user prompt (uncached; system prompt stays
  // byte-identical). When seeded, the target value is pinned (strict, like
  // conjugation); when unseeded (CLI/eval paths pass no seedWords) the
  // directive still applies, just without a pinned value.
  const digitForm =
    inputs.grammarPoint.selfRevealingElicitation === "digit-form" &&
    (inputs.exerciseType === ExerciseType.CLOZE ||
      inputs.exerciseType === ExerciseType.TRANSLATION);
  const digitFormBlock = digitForm
    ? inputs.exerciseType === ExerciseType.TRANSLATION
      ? `${
          seedWord && seedWord.length > 0
            ? `The target form is "${seedWord}" — the reference translation must contain exactly this form (with correct agreement); do not substitute another value. `
            : ""
        }Write the number/order as DIGITS in the source text (e.g. "the 3rd floor", "200 chairs", "in 1923") — never spelled out in the source language — so the learner must produce the written target-language form themselves. Vary the noun and scenario; do not reuse a noun or template from earlier exercises in this batch.\n\n`
      : `${
          seedWord && seedWord.length > 0
            ? `The target form is "${seedWord}" — use exactly this value; do not substitute another. `
            : ""
        }Present the quantity/order ONLY as digits or numerals in the visible text (e.g. "3.º", "3.", "200", "123"), typically as the parenthetical hint — NEVER as the written word. The learner produces the written form (with correct agreement/gender/harmony) from the digit cue; the digit cue is the sanctioned elicitation for this cell, not an answer leak. Vary the noun and scenario; do not reuse a noun or template from earlier exercises in this batch.\n\n`
    : "";
  // Self-revealing derived-form target (appreciative suffixes): the ONLY
  // sanctioned elicitation is a parenthetical BASE-word cue — the learner
  // chooses and forms the suffix from the context's nuance. Same placement
  // and pinning rules as the digit-form block above.
  const baseWordCue =
    inputs.grammarPoint.selfRevealingElicitation === "base-word-cue" &&
    (inputs.exerciseType === ExerciseType.CLOZE ||
      inputs.exerciseType === ExerciseType.TRANSLATION);
  const baseWordCueBlock = baseWordCue
    ? inputs.exerciseType === ExerciseType.TRANSLATION
      ? `${
          seedWord && seedWord.length > 0
            ? `The target form is "${seedWord}" — the reference translation must contain exactly this derived form; do not substitute another. `
            : ""
        }Write a source sentence whose meaning naturally elicits the derived form — express the nuance explicitly in the source (e.g. "a nice little chair", "a huge success", "a shabby run-down hotel") so the suffix choice is forced. The derived form must never appear in the source text. Vary the scenario; do not reuse a noun or template from earlier exercises in this batch.\n\n`
      : `${
          seedWord && seedWord.length > 0
            ? `The target form is "${seedWord}" — the answer must be exactly this form; do not substitute another. `
            : ""
        }Cue the learner with the BASE word in parentheses after the sentence — e.g. "(silla)" when the answer is "sillita" — NEVER the derived form itself, and the derived form must not appear anywhere in the visible text. The base-word cue is the sanctioned elicitation for this cell, not an answer leak: the tested skill is choosing the suffix from the context's nuance and forming it with the correct allomorph and gender. Craft the context so the intended nuance (smallness/affection, augmentative force, or pejorative shabbiness) is unmistakable and no other established suffixed form of the same base fits. Vary the scenario; do not reuse a noun or template from earlier exercises in this batch.\n\n`
    : "";
  // A construction-variant seed is the variant's `id`, not a content word: look
  // up its directive so the per-draft block names the sub-construction. The
  // rule lives in `resolveConstructionVariant` (packages/shared) because the
  // VALIDATION prompt resolves the same seed the same way — see the
  // 2026-08-18 information-asymmetry fix. Do not re-inline it here.
  const constructionVariant = resolveConstructionVariant(
    inputs.grammarPoint,
    inputs.exerciseType,
    seedWord,
  );
  const seedBlock =
    !digitForm && !baseWordCue && seedWord && seedWord.length > 0
      ? constructionVariant
        ? // Strict: the sub-construction IS the diversity axis for this cell.
          // No substitution escape hatch — the loose frequency wording's
          // "choose a word of similar frequency instead" is what let the model
          // discard the frame and collapse the pool onto the prototype. Also
          // forbids naming/hinting the construction in the visible text: an
          // eval:gen A/B (2026-08-09) paired this branch with a 17-point
          // approval drop concentrated in contextSpoilsAnswer rejections
          // versus an unseeded baseline. The draft text wasn't inspected, so
          // the mechanism isn't confirmed, but the bare MUST-use directive is
          // the most plausible source of pressure toward announcing the
          // construction — this clause closes that hole without softening
          // the MUST, and reinforces the system prompt's Spoiled-blank rule
          // rather than replacing it.
          inputs.exerciseType === ExerciseType.SENTENCE_CONSTRUCTION
          ? // Open production: there is no blank and no source sentence, so the
            // directive has to bind the TARGET STRUCTURE the prompt elicits and
            // every model answer. Naming it in the prompt is the SC form of the
            // spoiler the cloze/translation branches forbid; letting a model
            // answer drift to another construction is the second documented SC
            // failure on multi-construction points (a model answer that is
            // itself the point's commonError).
            `This exercise MUST target the following sub-construction of ${inputs.grammarPoint.name}: ${constructionVariant.directive}. Write a prompt whose situation can only be answered with exactly this sub-construction, and every model answer must use it — do not substitute another, and do not fall back to the point's most common pattern. Do not name the sub-construction in the prompt the learner reads, and do not offer it as one option among several: the prompt must have a single scorable target, which the learner produces from the situation alone.\n\n`
          : inputs.exerciseType === ExerciseType.TRANSLATION
          ? `This exercise MUST use the following sub-construction of ${inputs.grammarPoint.name}: ${constructionVariant.directive}. Write an English source sentence that naturally elicits exactly this sub-construction — the source must not telegraph a different one, and must not lean on the point's most common pattern. Use exactly this sub-construction; do not substitute another. Do not name or hint at the sub-construction in \`instructions\` or the English source itself — the learner must recognize and produce it from the source alone, not read it off the page.\n\n`
          : `This exercise MUST use the following sub-construction of ${inputs.grammarPoint.name}: ${constructionVariant.directive}. Use exactly this sub-construction; do not substitute another, and do not fall back to the point's most common pattern. Do not name or hint at the sub-construction in \`instructions\` or the surrounding sentence — the learner must recognize and produce it from the blank's context alone, not read it off the page.\n\n`
        : inputs.exerciseType === ExerciseType.CONJUGATION
          ? // Strict: the seed IS the word to inflect. No substitution escape hatch —
            // the picker already guarantees an inflectable word, and substitution
            // would re-open the dedup-collapse we are fixing. Nominal-inflection
            // points (conjugationSeedKind: 'noun') decline a NOUN, not a verb, so the
            // directive names the right word class to avoid confusing the author.
            inputs.grammarPoint.conjugationSeedKind === "noun"
            ? `The noun to inflect is "${seedWord}". Use exactly this noun — do not substitute another.\n\n`
            : // Copular personal-suffix point: the seed is a PREDICATE (profession /
              // role / nationality / adjective), and the drill makes a "subject IS
              // <predicate>" sentence. Name the word class so the author treats it as
              // a predicate nominal rather than an object noun to decline.
              inputs.grammarPoint.conjugationSeedKind === "predicate-nominal"
              ? `The predicate is "${seedWord}" (a profession, role, nationality, or adjective). The drill states that the subject IS "${seedWord}": inflect "${seedWord}" with the correct personal/copular suffix for the target person (e.g. "${seedWord}" → 1sg "…${seedWord}+(y)Im"). Use exactly this word — do not substitute another.\n\n`
              : `The verb to conjugate is "${seedWord}". Use exactly this verb — do not substitute another.\n\n`
          : inputs.exerciseType === ExerciseType.CONTEXTUAL_PARAPHRASE
            ? // Strict: the seed is a SCENARIO drawn from the curated `paraphrase.seeds`
              // pool — the identity-diversity axis for this cell. Frame it as a scenario
              // (NOT a "word") with no substitution escape hatch, so each ordinal's
              // distinct scenario yields a distinct source sentence. The generic loose
              // seed block's "word" wording and "similar frequency" substitution are
              // nonsensical for a scenario phrase and would let the model discard the
              // seed, collapsing the very diversity axis this seed enforces.
              `Set this exercise in the following scenario: "${seedWord}". The source sentence you author must fit this scenario naturally. Use exactly this scenario — do not substitute another.\n\n`
            : inputs.exerciseType === ExerciseType.VOCAB_RECALL
              ? // Strict: the seed IS the target word. No substitution escape hatch —
                // the seed comes from the curated vocab_target list and coverage only
                // registers when expectedWord matches it (Spec 2). The anti-leak rule
                // (system prompt) still forbids the clue from containing the word.
                `The target word (expectedWord) MUST be exactly "${seedWord}". Write a clue or definition that elicits "${seedWord}" without revealing it — the clue must NOT contain "${seedWord}". Do not substitute another word.\n\n`
              : `Build this exercise around the word "${seedWord}". If "${seedWord}" does not fit ${inputs.grammarPoint.name} naturally, or is register-specific (military, legal, medical, administrative, or literary), or sits above CEFR ${inputs.cefrLevel}, choose an everyday, level-appropriate content word of similar frequency instead. The word you use and the whole sentence must stay within the CEFR ${inputs.cefrLevel} vocabulary band.\n\n`
      : "";
  const modeBlock =
    inputs.exerciseType === ExerciseType.SENTENCE_CONSTRUCTION
      ? `Use prompt mode: ${sentenceConstructionModeForOrdinal(ordinal)}.\n\n`
      : "";
  const paraphraseBlock =
    inputs.exerciseType === ExerciseType.CONTEXTUAL_PARAPHRASE
      ? `Use constraint kind: ${contextualParaphraseConstraintForOrdinal(ordinal)}.\n\n`
      : "";
  // A point marked `requiresLexemeHint` drills a verb FORM, so the lexeme is
  // never the target and `applyDeterministicChecks` FLAGS any cloze on it whose
  // stem lacks a parenthetical infinitive. Tell the generator that here, or the
  // gate is enforcement without instruction and simply burns yield: the model
  // would keep shipping stems it judged "anchored enough" and every one would
  // be flagged on arrival.
  const lexemeHintBlock =
    inputs.grammarPoint.requiresLexemeHint === true &&
    inputs.exerciseType === ExerciseType.CLOZE
      ? `This grammar point tests the FORM, never which verb the sentence needs, so the blank MUST NOT ask the learner to guess the lexeme: put the verb's bare infinitive in parentheses next to the sentence — \`(irse)\`, \`(olvidar)\`, \`(dar / se / las)\`. Give the CITATION form only: never attach the clitics or the tested inflection (\`(enviarlo)\`, \`(no lo envíes)\` both hand over what the item is testing), and keep the referent the clitic stands for recoverable from the sentence. A stem the context seems to pin down is NOT an exception — ship the parenthetical every time.\n\n`
      : "";
  const coverageBlock = renderCoverageBlock(inputs, ordinal, coverageTargets);
  return `Produce exercise #${ordinal + 1}.

Topic domain: ${domain}
Prefer this everyday domain when building the exercise; if the grammar point does not fit it naturally, use the closest domain that does.

${modeBlock}${paraphraseBlock}${lexemeHintBlock}${coverageBlock}${digitFormBlock}${baseWordCueBlock}${seedBlock}Use the ${toolName} tool.`;
}

/**
 * Per-draft user prompt for a phrases translation cell. The seed id is a join
 * key, never prompt content, so none of the word-seed / topic-domain /
 * coverage directives apply; the topic's situation comes from the system
 * prompt.
 */
/**
 * Context directives for phrase drafts, picked by `phraseContextDirective`.
 * Every draft is its own call, so the directive must differ per call for a
 * phrase's two contexts to differ. Context SHAPES only — speaker, sentence
 * type, moment — never an example sentence: directive examples get copied
 * (#727).
 */
export const PHRASE_CONTEXT_DIRECTIVES: readonly string[] = [
  "a statement or request said by the person most directly involved, at the start of the situation.",
  "a question, or a reply, said by a different person in the situation (not the one who would say it in the most obvious version), at a later moment.",
  "someone recounting the situation afterwards (past tense or reported speech) to a person who was not there.",
  "a complication, change of plan or small problem that comes up partway through the situation.",
];

const RECOUNTING_DIRECTIVE_INDEX = 2;

/**
 * The context directive for one phrase draft: consecutive occurrences take
 * consecutive directives, starting at a per-phrase offset hashed from the
 * target id. The offset is stable across runs (a phrase's exercises are
 * written in different runs) and spreads all the directives over a topic.
 *
 * A phrase that is itself a question ("¿me lo puede cambiar?") skips the
 * recounting directive: reported speech changes the phrase's form, so the
 * validator would reject the draft, and the retry would get the same directive.
 */
export function phraseContextDirective(seed: PhraseTargetSeed): string {
  const isQuestion = seed.phrase.trim().endsWith("?");
  const directives = isQuestion
    ? PHRASE_CONTEXT_DIRECTIVES.filter((_, i) => i !== RECOUNTING_DIRECTIVE_INDEX)
    : PHRASE_CONTEXT_DIRECTIVES;
  let hash = 0;
  for (const ch of seed.targetId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return directives[(hash + (seed.occurrence ?? 0)) % directives.length]!;
}

function buildPhraseUserPrompt(
  inputs: GenerationPromptInputs,
  ordinal: number,
  seed: PhraseTargetSeed,
): string {
  const toolName = TOOL_NAME_BY_TYPE[inputs.exerciseType as keyof typeof TOOL_NAME_BY_TYPE];
  const quoteList = (items: readonly string[]) => items.map((v) => `"${v}"`).join(", ");
  const shownAs = seed.displayForm !== seed.phrase ? ` (shown to learners as "${seed.displayForm}")` : "";
  const variantsLine =
    seed.variants.length > 0
      ? `Variants that also count as using the phrase: ${quoteList(seed.variants)}.\n`
      : "";
  const avoidLine =
    seed.avoid.length > 0
      ? `Wrong renderings learners produce — never use these in \`referenceTranslation\` or \`acceptableAnswers\`: ${quoteList(seed.avoid)}.\n`
      : "";
  const contextLine = `Context for this exercise: ${phraseContextDirective(seed)}\n`;
  const existing = seed.existingSourceTexts ?? [];
  const existingLine =
    existing.length > 0
      ? `This phrase already has an approved exercise. Write a different situation than: ${quoteList(existing)}.\n`
      : "";
  const levelLine =
    inputs.cefrLevel === "A1" || inputs.cefrLevel === "A2"
      ? `Keep the whole sentence at ${inputs.cefrLevel}, not only the phrase: someone telling, asking or wanting another person to do something, a "when" clause about the future, and doubt about a fact all force ${inputs.language} grammar above this level. Recount what happened or what someone said, never what someone was told to do.\n`
      : "";
  return `Produce exercise #${ordinal + 1}.

This exercise tests the ${inputs.language} phrase "${seed.phrase}"${shownAs}, meaning: ${seed.gloss}.
${variantsLine}${avoidLine}
${contextLine}${levelLine}${existingLine}
Write an English sentence in which "${seed.phrase}" is the most natural rendering of one span — the expression a native ${inputs.language} translator would choose for it — at CEFR ${inputs.cefrLevel} and inside the topic's situation. The English must be natural, not a word-for-word gloss of the phrase, and must make sense in the situation on its own, with no detail that \`referenceTranslation\` leaves out. If the phrase is a fixed formula said directly to someone (an apology, a greeting, a thanks, a question), keep it in direct speech — when the context is a recount, quote what was said — never turn it into reported speech. \`referenceTranslation\` must use the phrase or one of its variants; \`acceptableAnswers\` must list the renderings with each variant. Set \`targetPhraseSpan\` to that span, copied verbatim from \`sourceText\`.

Use the ${toolName} tool.`;
}

// ---------------------------------------------------------------------------
// Canonical surface — used for `recentStems` accumulation in the generator,
// and (in Phase 3) for across-batch dedup. Lowercase + NFKD + diacritic-strip.
// ---------------------------------------------------------------------------

function normaliseSurface(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Diacritic}+/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * The line a stored or drafted exercise contributes to its cell's history
 * (`HISTORY_STEM_TYPES` only): cloze → `sentence`, translation → `sourceText`,
 * sentence_construction → `prompt → modelAnswers[0]` (the café collapse lived
 * in the model answers). Takes `unknown` because callers pass raw
 * `content_json`; anything malformed or out of scope returns `null` so it is
 * skipped rather than rendered as "undefined". Whitespace is collapsed so a
 * stem is always exactly one bullet line.
 */
export function historyStem(content: unknown): string | null {
  if (typeof content !== "object" || content === null) return null;
  const c = content as Record<string, unknown>;
  const text = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const collapsed = v.replace(/\s+/gu, " ").trim();
    return collapsed.length > 0 ? collapsed : null;
  };
  switch (c.type) {
    case ExerciseType.CLOZE:
      return text(c.sentence);
    case ExerciseType.TRANSLATION:
      return text(c.sourceText);
    case ExerciseType.SENTENCE_CONSTRUCTION: {
      const prompt = text(c.prompt);
      if (prompt === null) return null;
      const answer = Array.isArray(c.modelAnswers) ? text(c.modelAnswers[0]) : null;
      return answer === null ? prompt : `${prompt} → ${answer}`;
    }
    default:
      return null;
  }
}

export function canonicalSurface(content: ExerciseContent): string {
  switch (content.type) {
    case ExerciseType.CLOZE:
      return normaliseSurface(content.sentence);
    case ExerciseType.TRANSLATION:
      return normaliseSurface(content.sourceText);
    case ExerciseType.VOCAB_RECALL:
      // Word + retrieval cue. Same word with a different cue (`prompt`) is a
      // distinct surface — R6 allows up to N exercises per word — but an
      // identical (word, cue) pair collapses to the same key and is blocked
      // as an exact duplicate.
      return `${normaliseSurface(content.expectedWord)}::${normaliseSurface(content.prompt)}`;
    case ExerciseType.SENTENCE_CONSTRUCTION:
      // Key on the primary elicited sentence, not the instructional prompt:
      // reworded instructions that funnel to the same answer are redundant.
      return normaliseSurface(content.modelAnswers[0] ?? content.prompt);
    case ExerciseType.DICTATION:
      // The reference transcription is the dedup surface (drives `_dedupKey`
      // and in-batch duplicate detection).
      return normaliseSurface(content.referenceText);
    case ExerciseType.FREE_WRITING:
      // The prompt title is the dedup surface (drives `_dedupKey` and in-batch
      // duplicate detection) — two prompts on the same topic must differ in title.
      return normaliseSurface(content.title);
    case ExerciseType.CONJUGATION:
      // Stable identity of a conjugation drill: lemma + target form + subject
      // pronoun — exactly what the learner produces. We deliberately do NOT key
      // on `featureBundle`: it is free-text grammar notation the model rephrases
      // run-to-run (e.g. "2. tekil kişi" vs "2. tekil şahıs"), so keying on it
      // gave the same prompt a different `_dedupKey` every run, bypassing the
      // dedup unique index and accruing duplicate rows. Person/number is carried
      // by `subject.pronoun`; tense/mood is fixed by the grammar point (cell),
      // and any tense/mood difference shows up in `targetForm` — so
      // lemma+targetForm+pronoun uniquely identifies the item within a cell.
      // `subject` is optional on legacy rows; fall back to an empty segment.
      return `${normaliseSurface(content.lemma)}::${normaliseSurface(content.targetForm)}::${normaliseSurface(content.subject?.pronoun ?? "")}`;
    case ExerciseType.CONTEXTUAL_PARAPHRASE:
      // The source sentence is the dedup surface: no two paraphrase exercises
      // in a cell may reuse the same sentence, regardless of constraint kind.
      return normaliseSurface(content.sourceText);
    default: {
      const _exhaustive: never = content;
      throw new Error(
        `canonicalSurface: unsupported content type ${(_exhaustive as ExerciseContent).type}`,
      );
    }
  }
}
