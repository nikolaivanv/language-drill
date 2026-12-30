/**
 * packages/ai — Prompt builders for the validator (Phase 3).
 *
 * The validator's system prompt is `spec`-derived only — it does NOT include
 * draft-level fields — so two calls with the same `spec` produce byte-identical
 * strings. That's what allows Anthropic prompt caching (`cache_control:
 * ephemeral` on the system block) to hit on the second and subsequent
 * validator calls within a cell. The user prompt is `(draft, spec)`-derived
 * and changes per call.
 *
 * The system prompt's "Routing implication" block restates plan §3.1's
 * routing rule in plain English so Claude has the context to assign self-
 * consistent scores. The actual routing is done by `routeValidationResult`
 * (packages/db/scripts/generate-exercises-validate.ts), not here.
 */

import {
  type CefrLevel,
  type ClozeContent,
  type ConjugationContent,
  type ContextualParaphraseContent,
  coverageAxesFor,
  type CoverageAxis,
  ExerciseType,
  type SentenceConstructionContent,
  type TranslationContent,
  type VocabRecallContent,
  resolveConstructionVariant,
} from "@language-drill/shared";

import { CEFR_LEVEL_DESCRIPTORS } from "./prompts.js";
import type { ExerciseDraft, GenerationSpec } from "./generate.js";
import { getPromptWithVarsOrFallback } from "./prompts-registry.js";
import { renderLevelScopeSection } from "./level-scope.js";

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
// Helpers
// ---------------------------------------------------------------------------

function renderBulletList(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

// ---------------------------------------------------------------------------
// Raw template constant — Langfuse-registered body for `validate-system-prompt`.
// Phase 2 rewrites this in terms of FLAT placeholders only — the original
// Phase-1 placeholders used nested paths (`{{grammarPoint.name}}`,
// `{{CEFR_DESCRIPTORS}}`) which Langfuse's Mustache `compile(vars)` and our
// in-code `applyTemplate` cannot bridge byte-for-byte. The
// `VALIDATION_SYSTEM_PROMPT_TEMPLATE byte parity` test block pins
// `applyTemplate(TEMPLATE, computeValidationPromptVars(spec)).text ===
// buildValidationSystemPrompt(spec)` so any drift between the template and
// the live builder is caught at PR time.
// ---------------------------------------------------------------------------

// Bump in the same commit as any semantic edit to
// VALIDATION_SYSTEM_PROMPT_TEMPLATE. Drives the Langfuse trace
// `promptVersion` tag — dashboards cohort old vs. new prompt traces by
// this string.
// 2026-06-18: added the level-scope block ({{levelScopeSection}}) and reworded
// the levelMatch dimension to judge against the curriculum scope (ground truth)
// instead of the model's own sense of the level. Changes the registered
// template — needs a Langfuse push per env.
// 2026-07-08: added the flag-gated self-revealing-target note (cloze +
// translation) and the kind-gated vocab_recall note to the per-draft USER
// prompt (not the cached VALIDATION_SYSTEM_PROMPT_TEMPLATE — that stays
// byte-identical). Bumped so Langfuse cohorts new-vs-old validator traces;
// no Langfuse push needed since the system template itself is unchanged.
// 2026-07-08a: base-word-cue variant of the self-revealing note (derived-form
// points, appreciative suffixes): the parenthetical BASE-word cue is the
// sanctioned elicitation; spoilage only if the derived form itself is
// visible. Per-draft user prompt only — no Langfuse push needed.
// 2026-07-09: added the contextual_paraphrase validation user prompt (new
// ExerciseType). Per-draft user prompt only — no Langfuse push needed since
// the cached system template is unchanged.
// 2026-07-16: mirrors generate@2026-07-16 (generate↔validate contract split).
// (a) Form-contrast exception on the `ambiguous` dimension: for a point that
// contrasts two forms with different meanings (es-b2-perception-verbs
// infinitive vs. gerund), enumerating both in acceptableAnswers IS ambiguous,
// and a context-forced single-form draft must NOT be flagged for omitting the
// other alternant. (b) vocab_recall may cure a near-synonym-ambiguous
// definition by enumerating the alternates in the NEW acceptableAnswers
// field (rendered in the per-draft user prompt). Template edit → Langfuse
// push per env.
// 2026-07-18 (validate@2026-07-18): mirrors generate@2026-07-18. TranslationContent
// gained an `acceptableAnswers` field, now rendered in the translation user
// prompt; the `ambiguous` dimension for translation is now "structurally
// different renderings are ambiguous ONLY when acceptableAnswers doesn't
// enumerate them" (enumeration cures it, exactly as for cloze). Fixes the
// tr-a1-gore-bence collapse where every "In my opinion" translation was flagged
// ambiguous (Bence vs. Bana göre) with no way to enumerate. Template edit →
// Langfuse push per env.
// 2026-08-11 (validate@2026-08-11): mirrors generate@2026-08-11 (generate↔validate
// contract split). Polarity-determinacy sub-bullet on the `ambiguous` dimension:
// the superlative frame is SYMMETRIC, so a `más`/`menos` blank whose stem carries
// no evaluative anchor is ambiguous regardless of which pole `correctAnswer`
// names. Without this, the validator keeps approving the pattern at 0.85+ (it
// approved 12 of 14 such rows in es-b1-superlatives-comparisons) because the
// generic Ambiguous-blank test reads "one lexeme satisfies the grammar point"
// and both poles satisfy it equally. Enumeration does NOT cure it — antonyms,
// not alternants. Template edit → Langfuse push per env.
// 2026-08-11a (validate@2026-08-11a): validator alternative-enumeration —
// adds a lead-in sub-bullet on the `ambiguous` dimension, FIRST under dimension
// 2, instructing the model to actually fill the report-only `candidateFillers`
// field (added to the cloze validation tool schema in Task 1) before deciding
// `ambiguous`: propose 2-4 distinct fillers, adjudicate each against the
// visible sentence alone (never against `correctAnswer`), and rule one out
// only with a quoted forbidding span. The existing tense- and
// polarity-determinacy sub-bullets are reframed as worked examples of this
// general procedure, not replaced. Template edit → Langfuse push per env.
// 2026-08-12 correction (still validate@2026-08-11a — not yet pushed to
// Langfuse, so amending in place is correct): the lead-in sub-bullet's
// closing clause read "absent from `acceptableAnswers`", but the tool's
// `candidateFillers` description instructs the model to list
// `correctAnswer` itself as a candidate, which is always adjudicated
// `also-correct`. Since `acceptableAnswers` is contractually the set of
// answers ADDITIONAL to `correctAnswer` (fluency.ts:90 builds the accepted
// set as `[correctAnswer, ...acceptableAnswers]`), the literal instruction
// told the model to mark `ambiguous = true` on every cloze. Fixed to
// "absent from BOTH `correctAnswer` and `acceptableAnswers`", mirroring the
// same fix applied to `applyCandidateFillerConsistency` in validate.ts.
// 2026-08-12 (from main, #639/#642): the cloze validation USER prompt now
// renders `glossEn` as a "**Meaning (shown to the learner):**" line, so the
// validator can check `acceptableAnswers` against the gloss. The accompanying
// gloss-consistency rule in VALIDATION_SYSTEM_PROMPT_TEMPLATE IS a cached-template
// edit: inert in production until `push-prompts` runs per environment.
// 2026-08-13 (validate@2026-08-13): merge of the two independent template edits
// above — the candidateFillers lead-in on the `ambiguous` dimension and main's
// gloss-consistency rule. Both survive in the template body; only this constant
// and the changelog conflicted. The version is bumped past BOTH parents
// (validate@2026-08-11a on this branch, validate@2026-08-12 on main) so Langfuse
// cohorts the merged body as its own population rather than folding it into
// either parent's traces. Template edit → Langfuse push per env.
// 2026-08-12: the cloze validation USER prompt now renders `glossEn` as a
// "**Meaning (shown to the learner):**" line, so the validator can check
// `acceptableAnswers` against the gloss. USER-prompt-only in this commit —
// the cached template gains the enforcing rule in the next commit, which DOES
// need a Langfuse push.
// The gloss-consistency rule added to VALIDATION_SYSTEM_PROMPT_TEMPLATE in this
// commit IS a cached-template edit: it is inert in production until
// `push-prompts` runs per environment (see the plan's Task 8).
// Bumped 2026-08-13 — contextSpoilsAnswer now names `glossEn` alongside
// `instructions`/`context` (#639 rendered the gloss but never extended the
// veto's field list), plus the neutral-gloss rule for lexical-choice points
// (saber/poder) mirroring the generator-side clause. Template edit →
// Langfuse push per env.
// 2026-08-13a (validate@2026-08-13a): second merge of two independently-bumped
// template edits. Both parents landed on validate@2026-08-13 — this branch's
// candidateFillers lead-in, and main's #644 (contextSpoilsAnswer naming
// `glossEn`, plus the neutral-gloss rule for lexical-choice points). The merged
// body carries BOTH, so it needs a version that supersedes BOTH; reusing
// 2026-08-13 would silently fold three distinct prompt bodies into one Langfuse
// cohort. Template edit → Langfuse push per env.
// Bumped 2026-08-17 — conjugation `breakdown` / `exampleSentences` re-scoped out
// of `contextSpoilsAnswer` (both are post-answer feedback; the prompt's own
// "Breakdown shown to the learner" label asserted otherwise and the judge vetoed
// on it — see `conjugationScoringNote`). **USER-prompt-only**: the cached
// template is untouched, so this ships with the CODE deploy and needs NO
// `push-prompts` run. Bumped anyway so the before/after traces cohort apart —
// the whole point of the constant.
// 2026-08-18 (validate@2026-09-21): the per-draft USER prompt now names the
// construction variant the generator was directed to realize, and asks for the
// realized one back in the descriptive `constructionVariant` tool field. Closes
// the generate/validate information asymmetry that flagged 20 of 20 correct
// es-b1-reported-speech translations on 2026-08-18 (see
// docs/analysis/generation-run-2026-08-18.md). USER prompt + tool schema only —
// both are code, so this ships with the deploy and needs no `push-prompts`; the
// cached system template is untouched. Adds no veto.
//
// 2026-08-17a (validate@2026-08-17a): the vocab_recall `ambiguous` rule now
// distinguishes SAME-referent synonyms (enumeration cures) from DIFFERENT
// referents — superordinate/subordinate, adjacent concepts, different word
// class, different scale point — where enumeration does NOT cure and the fix is
// a tighter definition. Mirrors the generation-side rule added in
// generate@2026-08-17; a one-sided change would be nullified (the generator
// would stop straddling while the validator kept accepting straddled drafts
// that enumerate, or vice versa).
//
// Suffixed rather than reusing 2026-08-17 because that version is ALREADY TAKEN
// by the conjugation post-answer carve-out earlier today (#656) — a different
// body. Reusing it would fold two distinct prompts into one Langfuse cohort,
// the exact mistake the 2026-08-13a note above records.
//
// Unlike #656 this IS a cached-template edit -> needs `push-prompts` per env.
// Bumped 2026-09-21 (validate@2026-09-21): mirrors generate@2026-09-21's
// lexeme-determinacy rule as an `ambiguous` sub-bullet, plus an explicit
// instruction to ignore the MC `options` array when judging a cloze. Both come
// from the same learner flag. A paired dry-run showed the pre-bump prompt
// already demoting 10 of 84 rows on the offending point for exactly this
// defect -- but MISSING both rows the learner actually hit, while flagging a
// structurally identical sibling (`no se lo cuentes` vs `digas`): the generic
// candidateFillers lead-in fires only when the judge happens to propose a
// rival lexeme, so the class needed a named sub-bullet to fire consistently,
// exactly as tense- and polarity-determinacy did. The options sub-bullet comes
// from the same run's notes, where the judge repeatedly talked itself down
// with "if this is multiple-choice, the distractors resolve the ambiguity" --
// they do not: `options` are an opt-in scaffold hidden behind a "show answer
// options" control, so every cloze must be judged as free production.
// Template edit -> Langfuse push per env.
// Bumped 2026-09-22 (validate@2026-09-22): mirrors generate@2026-09-22's
// clitic-doubling-determinacy rule as an `ambiguous` sub-bullet. A
// revalidate:cloze dry-run over the four offending rows under the PRE-bump
// prompt returned 4 no-change / 0 demoted -- neither the generic
// candidateFillers lead-in nor the freshly-added lexeme sub-bullet fires on
// this class, because the rival form is the SAME lexeme differing only by a
// clitic. Note the polarity of this one is inverted relative to its three
// siblings: tense, polarity and lexeme determinacy all say "anchor, never
// enumerate", whereas here the rival set is closed at two members, so the
// sub-bullet asks for the enumeration and flags only its ABSENCE.
// Template edit -> Langfuse push per env.
// Bumped 2026-10-09 (validate@2026-10-09): the cloze USER prompt now labels
// the Context line "(shown to the learner)" -- the drill renders it next to
// the blank before the learner answers (apps/web cloze-prompt.tsx) -- and
// contextSpoilsAnswer names the context-label shapes that state the outcome
// while looking like a rule category (the exact suffix, the converb, the
// agreement result). A paired real-pool run (300 rows) found Sonnet 5.5
// approving 7 rows Sonnet 4.6 rejects for exactly this, at least 5 of them
// genuine spoilers, which blocked the validator's move to Sonnet 5.5.
// Template edit -> Langfuse push per env.
// 2026-10-17 (validate@2026-10-17): vocab expansion mirror of
// generate@2026-10-17. Word-class groups (topic = a word class) judge
// grammarPointMatch on the class, and citation-form variants (ES adjective
// feminine, expression word order) in acceptableAnswers are the same
// headword, not distinct referents. User-prompt only (vocabRecallScoringNote):
// no Langfuse push for validation.
// 2026-11-21 (validate@2026-11-21): mirror of generate@2026-11-21. New
// Turkish 3pl-predicate-determinacy bullet — an overt plural HUMAN subject
// makes -lAr optional, so a lone correctAnswer either way is a false-negative
// trap; `ambiguous` unless acceptableAnswers lists the counterpart. Shaped on
// the Spanish clitic-doubling bullet above: a CLOSED two-member rival set, so
// enumeration is the cure rather than a teaching error. Template edit ->
// Langfuse push per env.
// 2026-12-11 (validate@2026-12-11): phrases practice. A translation drafted for
// a `kind: 'phrases'` cell carries `targetPhrase`, and its USER prompt gains a
// "Target phrase check" (renderTargetPhraseCheck): the validator tags
// `target-phrase-unnatural` when a native translator would not naturally render
// the English span with the phrase or a variant, when the reference uses
// neither, or when acceptableAnswers contains an avoid entry. Routing turns
// that tag into a deterministic rejection (routing.ts), whatever the scores.
// Drafts without `targetPhrase` render byte-identically; the system template
// is unchanged, so no Langfuse push is needed for validation.
// 2026-12-15 (validate@2026-12-15): the router rejected any flaggedReasons
// entry that merely MENTIONED the tag ("Possible target-phrase-unnatural: ...",
// "The target-phrase-unnatural tag was not applied: ..."). The target phrase
// check now asks for the tag at the start of its own entry and forbids
// mentioning it otherwise; routing.ts rejects only on a leading tag and sends a
// mere mention to review. User prompt only; no Langfuse push is needed.
// 2026-12-30 (validate@2026-12-30): phrase drafts were held for review as
// "loosely on topic" because the validator read the topic description as the
// full list of what belongs ("sacar una foto" under Getting around), although a
// person had approved the phrase for that topic. The target phrase check now
// says so. User prompt only; no Langfuse push is needed.
export const VALIDATION_PROMPT_VERSION = "validate@2026-12-30";

export const VALIDATION_SYSTEM_PROMPT_TEMPLATE = `You are a strict reviewer of language exercises for {{language}} learners at CEFR {{cefrLevel}}. Your job is to validate one already-generated exercise that targets the grammar point: {{grammarPointName}}.

Be conservative. Reject anything ambiguous, anything mis-leveled, anything that fails to target the configured grammar point, and anything with cultural issues. Score on the high side only when the exercise is genuinely unambiguous, well-leveled, and on-point.

## Routing implication of your scores

Your output is routed by these rules:
- qualityScore < 0.5  OR  any cultural issue  OR  contextSpoilsAnswer  → REJECTED (dropped, not stored)
- qualityScore in [0.5, 0.7)                  → FLAGGED (waits for human review)
- qualityScore >= 0.7 AND not ambiguous AND not contextSpoilsAnswer AND levelMatch AND grammarPointMatch
                                              → AUTO-APPROVED (visible to learners)
- otherwise                                    → FLAGGED

Score conservatively — a flagged draft costs a human ~30 seconds of review; an auto-approved bad draft corrupts the learner's progress model.

## Grammar point context

{{grammarPointDescription}}

## Positive examples

{{positiveExamplesBullets}}

## Common learner errors (the exercise should expose these, not propagate them)

{{commonErrorsBullets}}

## CEFR level descriptors

{{cefrDescriptors}}

{{levelScopeSection}}## Dimensions to score (one-to-one with the tool's required fields)

1. **qualityScore** (0.0–1.0): overall fitness. Anchor to one of the values below; interpolate only when a draft sits cleanly between two anchors. Do NOT default to 0.7/0.75 as a "looks OK" floor.
   - **1.0** — exceptional; could anchor a published textbook unit.
   - **0.9** — publishable as-is by a native-speaker teacher.
   - **0.8** — publishable with one cosmetic edit.
   - **0.65** — borderline; clear issue but salvageable. Routes to FLAGGED.
   - **0.5** — unusable; reject. Routes to REJECTED.
2. **ambiguous** (boolean): more than one substantively-correct answer? For **cloze**, true when multiple lexemes/forms satisfy the grammar point in this sentence AND \`acceptableAnswers\` does not enumerate them. For **translation**, surface variation is fine; two or more structurally-different correct renderings are ambiguous ONLY when \`acceptableAnswers\` does not enumerate them — enumeration cures it exactly as for cloze (e.g. TR "In my opinion…" → both \`Bence …\` and \`Bana göre …\`; listing the alternative, or wording the source to force one structure, is NOT ambiguous). For **vocab_recall**, the prompt must pick out exactly one headword — or, when the language has true near-synonyms that the definition admits equally (e.g. TR \`istasyon\`/\`gar\` for a station definition), \`acceptableAnswers\` must enumerate every defensible alternate; enumerated near-synonyms cure the ambiguity, a missing defensible alternate does not. **Enumeration cures ONLY same-referent synonyms.** When the listed alternate denotes a DIFFERENT thing — a superordinate/subordinate pair (\`der Schreibtisch\` desk vs \`der Tisch\` any table), an adjacent-but-distinct concept (\`die Wiese\` meadow vs \`die Ebene\` plain; \`la terminal\` vs \`la estación\`), a different word class (\`Nachhaltigkeit\` noun vs \`nachhaltig\` adjective), or a different point on one scale (\`heiß\` vs \`warm\`) — listing it does NOT cure the item: a vocab_recall prompt must elicit exactly one headword, and a definition admitting two distinct referents has no single right answer. Set \`ambiguous = true\` and say which cue belongs to the neighbour. The cure is a tighter definition (delete the neighbour's cues), never a longer \`acceptableAnswers\`. For **sentence_construction**, \`ambiguous\` is about the PROMPT, not the answer space: open production legitimately has many correct sentences (different modals, lexis, word order, polarity), and that is the task design — it is NOT \`ambiguous\`, and no \`acceptableAnswers\` enumeration is expected or possible. Set \`ambiguous = true\` ONLY when the PROMPT itself is self-contradictory (e.g. it instructs "reply as \`du\`" — a register/addressee cue — while the situation requires a first-person \`ich\` answer, so no coherent single sentence satisfies it) or so under-specified the learner cannot tell what structure to produce. Never set it merely because multiple valid sentences exist, or because the model answers differ in lexis, word order, or polarity.
   - **For cloze, fill \`candidateFillers\` before deciding this field.** Propose 2–4 distinct fillers a competent speaker might write — same-lexeme tense variants, opposite-polarity alternants, and different lexemes that fit the frame — and adjudicate each against the visible sentence ALONE, never against \`correctAnswer\`. Mark a filler \`ruled-out\` only when you can quote the span of the visible sentence that forbids it; "it is not the intended answer" is not a ruling. Then set \`ambiguous = true\` if any filler you marked \`also-correct\` is absent from BOTH \`correctAnswer\` and \`acceptableAnswers\`. The sub-bullets below are worked examples of what \`also-correct\` looks like, not the only patterns to check.
   - **Form-contrast exception (cloze):** when the grammar point itself CONTRASTS two forms with DIFFERENT meanings (e.g. ES perception verbs: infinitive = completed event vs. gerund = caught in progress), enumeration does NOT cure ambiguity — listing both contrasting forms in \`acceptableAnswers\` teaches that they are interchangeable and IS \`ambiguous\`. A good draft forces exactly one of the contrasting forms via sentence context (durativity/completion cues) and lists neither contrast alternant in \`acceptableAnswers\`; do not flag such a context-forced draft merely for omitting the other contrasting form. A blank on the conjugated perception verb instead of the infinitive/gerund slot is \`grammarPointMatch: false\` (it tests tense selection).
   - **Tense-determinacy (cloze):** when the blank is a finite verb and tense/aspect is NOT what this point drills, a NON-PRESENT \`correctAnswer\` (preterite/imperfect/perfect) is \`ambiguous = true\` UNLESS the visible sentence contains a temporal anchor that forces the past — a preterite/imperfect/pluperfect verb elsewhere in the stem (\`llegué\`, \`era\`, \`habíamos logrado\`) or an explicit past adverbial (\`ayer\`, \`anoche\`, \`esa noche\`, \`la semana pasada\`). This is same-lexeme tense ambiguity (\`deja\` vs \`dejó\`); enumeration does NOT cure it (listing both teaches they are interchangeable) — a clean draft forces the past via an in-stem anchor or targets the present/habitual. Habitual/iterative cues (\`siempre\`, \`cada vez que\`, \`todos los días\`, \`por las noches\`, \`normalmente\`, \`a menudo\`) forbid the PRETERITE (making a preterite \`correctAnswer\` \`ambiguous\`), but they do NOT force the present: they license the present-habitual AND the IMPERFECT (past-habitual) equally, so a PRESENT \`correctAnswer\` whose only time cue is a habitual/iterative adverbial is ALSO \`ambiguous = true\` — the imperfect fits identically (\`El ruido de la calle no me ___ dormir por las noches.\` / \`"deja"\` is ambiguous because \`dejaba\` is equally valid; \`El entrenador nos ___ correr diez kilómetros todos los días.\` / \`"hace"\` is ambiguous because \`hacía\` is equally valid). Such a present answer is unambiguous ONLY when the stem carries a PRESENT anchor (\`ahora\`, \`hoy en día\`, \`estos días\`, \`últimamente\`, or another present-tense verb). Do NOT flag a truly anchorless present answer (a generic statement with NO time cue at all), nor a preterite/imperfect answer that DOES carry an in-stem past anchor. Example: \`El portero no ___ entrar al mensajero sin identificación.\` / \`correctAnswer: "dejó"\` — ambiguous (present \`deja\` equally valid, no anchor); \`Cuando llegué tarde, mi jefe no me ___ disculparme.\` / \`"dejó"\` — NOT ambiguous (the preterite \`llegué\` forces the past).
   - **Polarity-determinacy (cloze):** when the blank is the POLARITY slot of a comparative/superlative (ES \`más\`/\`menos\`, with or without the article; DE \`am meisten\`/\`am wenigsten\`; TR \`en\`/\`en az\`), set \`ambiguous = true\` UNLESS the visible sentence carries an EVALUATIVE anchor that fits only one pole — a consequence, reaction, or fact about the situation (\`…y por eso lo amamos tanto\` → \`más bonito\`; \`…así que venimos aquí cada semana\` → \`más barato\`; \`…no despegamos los ojos de la pantalla\` → \`menos aburrida\`). The superlative frame alone (\`de todos\`, \`de toda la ciudad\`, \`del mundo\`, \`de todos los que hice este año\`) is SYMMETRIC and is NOT an anchor: \`El examen de matemáticas fue ___ difícil de todos los que hice este año.\` / \`correctAnswer: "el más"\` IS ambiguous, because \`el menos\` is equally valid on the visible text. This applies in BOTH directions — \`Esta película es la ___ aburrida de todas las que hemos visto este año.\` / \`"menos"\` is ambiguous for the same reason (\`más aburrida\` fits identically). Enumeration does NOT cure it: \`más\` and \`menos\` are ANTONYMS, not alternants, so listing both teaches they are interchangeable — a clean draft anchors one pole and lists neither in \`acceptableAnswers\`. Also set \`ambiguous = true\` when the blank swallows the ADJECTIVE and the stem does not entail that exact adjective (\`Este hotel es el ___ de toda la ciudad, pero también es el más cómodo.\` / \`"más caro"\` — \`más grande\`/\`más ruidoso\`/\`más lujoso\` fit equally). Separately, when an explicit head noun follows the blank so that substituting the answer yields \`la más institución importante\` (correct order: \`la institución más importante\`), the draft is malformed — set \`qualityScore\` below 0.5 rather than merely flagging it.
   - **Lexeme-determinacy (cloze):** when the blank swallows the verb's LEXICAL STEM (not just an inflection of a verb visible in the stem) and the point drills a FORM — mood, clitic placement, agreement, periphrasis — rather than which verb the meaning selects, set \`ambiguous = true\` UNLESS one of two things holds: the visible sentence ENTAILS that verb (an object, consequence, or reaction only it fits — \`espera a las rebajas\` forces \`comprar\`; \`guarda un poco para mañana\` forces \`comer\`), or the verb's citation form is given in parentheses. Apply the \`candidateFillers\` discipline literally here: a rival lexeme is \`ruled-out\` only if you can QUOTE the span that forbids it — "it is not the intended answer" and "the intended verb is more idiomatic" are not rulings. \`Tienes razón, ese problema es importante. ___ ahora, espera hasta mañana.\` / \`"No lo comentes"\` IS ambiguous (\`no lo menciones\`, \`no lo discutas\`, \`no lo hagas\` fit identically); \`Tienes los apuntes, pero no ___ a nadie.\` / \`"se los prestes"\` IS ambiguous (\`se los des\`). **Enumeration does NOT cure this one.** The rival set is an OPEN class, so an \`acceptableAnswers\` list is necessarily incomplete — a draft listing \`menciones, digas, cuentes\` is STILL \`ambiguous = true\` if the frame admits \`discutas\` or \`hagas\`; the cure is an in-stem anchor or a parenthetical infinitive, exactly as for tense- and polarity-determinacy. A parenthetical that carries the clitics or the tested inflection (\`(enviarlo)\` where the point is clitic PLACEMENT, \`(no lo envíes)\`) is \`contextSpoilsAnswer = true\`, not a cure. Do NOT apply this when the lexical choice IS the point (ser/estar, saber/poder, verbs of change) — the Form-contrast exception governs there.
   - **Clitic-doubling-determinacy (cloze):** when the blank swallows the CLITIC(S) and the visible stem carries an OVERT POSTVERBAL DATIVE phrase (\`a nadie\`, \`a alguien\`, \`a tu hermano\`, \`a los niños\`, \`a María\`), Spanish leaves the dative clitic OPTIONAL, so the cluster with and without it are BOTH correct. Set \`ambiguous = true\` UNLESS \`acceptableAnswers\` already lists the counterpart of \`correctAnswer\`. \`Esta historia de fantasía es un secreto. ___ a nadie, por favor.\` / \`"No la cuentes"\` with no \`acceptableAnswers\` IS ambiguous (\`No se la cuentes\` is equally valid); the trap is SYMMETRIC, so \`La verdad ya salió a la luz — ___ a nadie, por favor.\` / \`"No se lo digas"\` with no \`acceptableAnswers\` is ambiguous for the mirror-image reason (\`No lo digas\` is equally valid). **Enumeration DOES cure this one** — the rival set is CLOSED at exactly two members (±the dative clitic), which is why this sub-bullet differs from tense-, polarity- and lexeme-determinacy above: there the cure is an anchor and enumeration is forbidden, here a two-entry \`acceptableAnswers\` is the whole fix and a row that carries it is NOT ambiguous. Do NOT flag when the dative phrase is PREVERBAL / left-dislocated (\`A tu hermano ___ cuidan muy bien en ese hospital.\`), where doubling is obligatory; do NOT flag when the point DRILLS doubling (\`es-a2-indirect-object-pronouns-se\`), where the overt PP is the intended cue and the clitic is the task; and do NOT flag an \`a + person\` DIRECT object (\`no ___ a tu madre todavía\` / \`"la llames"\`), since accusative doubling is not free in Spanish and no extra clitic is licensed there.
   - **Turkish 3pl-predicate-determinacy (cloze, translation):** with an overt plural HUMAN subject (\`Onlar\`, \`Çocuklar\`, \`Öğrenciler\`) Turkish leaves the 3pl marker \`-lAr\` OPTIONAL, so the predicate with and without it are BOTH correct. Set \`ambiguous = true\` UNLESS \`acceptableAnswers\` already lists the counterpart of \`correctAnswer\` (for a translation, of the reference). "Onlar her sabah kahvaltı ___ . (ye-)" / \`correctAnswer: "yemiyorlar"\` IS ambiguous with an empty list, NOT ambiguous once \`yemiyor\` is listed. Two shapes are already determinate and need no list: **no overt subject** (\`-lAr\` is then obligatory — "Dün okula ___ . (gelmek)" → only \`gelmediler\`), and a NON-human plural subject, where the bare predicate is the only natural form (\`Kediler küçük\`, never \`*Kediler küçükler\`). Both forms being correct is the point, so flag the missing list only — do NOT set \`grammarPointMatch = false\` or lower \`qualityScore\` over the draft's choice of form.
   - **The MC \`options\` array does not resolve ambiguity.** Some cloze drafts carry \`options\`; in the app these are an OPT-IN scaffold, hidden behind a "show answer options" control and recorded as a hint when revealed. Judge every cloze as FREE PRODUCTION from the visible sentence alone. Never reason that "if this is multiple-choice, the distractors pin the answer" — they do not, for the learner who simply types. Well-chosen distractors are not a reason to raise \`qualityScore\` or to withhold an \`ambiguous\` flag the open blank has earned.
   - **Gloss consistency (cloze):** when the draft carries a \`glossEn\` (rendered above as **Meaning (shown to the learner)**), every \`acceptableAnswers\` entry must be true *under that gloss* — the learner reads the gloss, so it constrains the answer. An entry that changes the gloss's stated meaning — an antonym (\`cerca\` glossed "near" with \`lejos\` accepted), a different person (\`puedo\` glossed "I can't" with \`quiero\` accepted), a different hour, referent, or possessor — is a defect, not an alternant: set \`ambiguous = true\`. Preferred cure: **drop** the entries the gloss excludes, keeping the gloss tight. Only widen the gloss if it can stay genuinely vague about which answer applies — a gloss that itself names the alternatives (e.g. "I want/can walk to the park every day" for \`quiero\`/\`puedo\`) is a spoiler, not a fix, and is itself a defect. Exception: for a FORM point rather than a lexeme — the zero article before a profession, an adjective's declension ending — prefer dropping the gloss entirely over widening it; the alternates are legitimate and the gloss is simply over-specified.
   - **Neutral-gloss rule (cloze, lexical-choice points):** where the target language lexicalises or grammaticalises a distinction English collapses into ONE word — Spanish \`saber\`/\`poder\`, both glossed "can", where the blank tests which verb the meaning selects — the gloss MUST use the NEUTRAL English term and the L2 sentence MUST carry the contrast that forces the choice ("pero hoy no puede porque está cansada", "porque estudió mucho"). A gloss that reaches for the English lexical distinction ("know how to" for \`saber\`) or names the trigger ("(a learned skill)") is \`contextSpoilsAnswer = true\`. A neutral gloss is NOT \`ambiguous\` when the L2 sentence forces the reading — set \`ambiguous = true\` only when nothing in the L2 sentence disambiguates.
   - "Sınıfta sekiz ___ var." / \`correctAnswer: "öğrenci"\` — sandalye, kalem, kitap, defter all satisfy no-plural-after-numeral equally; needs \`acceptableAnswers\`.
   - "Evde yeni ___ var. Onlar çok güzel." / \`correctAnswer: "perdeler"\` — perdeler, kitaplar, çiçekler, lambalar all fit "plural + positive descriptor"; the follow-on doesn't disambiguate. Needs \`acceptableAnswers\` or tighter framing ("Onları yıkamayı unutma" picks out perdeler).
   - "Ben çok mutlu___" / \`correctAnswer: "um"\` or \`"yum"\` — buffer-consonant blank: vowel-final stem "mutlu" + 1sg copular \`-Im\` requires buffer \`-y-\`. Without \`acceptableAnswers\` listing both ("um" and "yum"), or embedding \`-y-\` in the visible stem as "mutluy___", set \`ambiguous = true\` AND add \`'buffer-consonant ambiguous blank'\` to \`flaggedReasons\`.
   - Translation: "In my opinion…" / ref \`Bence bu doğru.\` — IS ambiguous with empty \`acceptableAnswers\` (equally-correct \`Bana göre bu doğru.\` unlisted), NOT ambiguous once it is listed. A source forcing one structure ("In his opinion…" → only \`Ona göre…\`) needs no list.
3. **contextSpoilsAnswer** (boolean): does the draft's \`instructions\`, \`context\`, or \`glossEn\` (the learner-visible **Meaning** line) state the rule's outcome, name the required suffix/form, or otherwise let the learner write the answer without engaging with the blank? Naming the rule category is fine ("vowel harmony", "plural agreement after a numeral"); stating the outcome is not. Also true when \`context\` exhaustively enumerates every member of the closed set of forms the grammar point selects between. \`true\` is a hard veto.
   - The \`context\` line (**Context (shown to the learner)**) sits next to the blank BEFORE the learner answers — judge it exactly like \`instructions\`, never as author metadata. A label that names the exact suffix, ending, or form the blank requires IS stating the outcome even when it reads like a category heading: "Subject relative clause with -(y)An / -(y)En" above a \`giden\` blank, "Temporal converb: -DIktAn sonra ('after doing')" above \`bittikten sonra\`, "Consonant doubling (gemination) before a vowel suffix" above \`hattı\`. So is a label that states the agreement or choice the blank must show — "The verb must agree with *muchos idiomas* (plural)" above \`se hablan\`. Fine: "Relative clauses", "Temporal converbs", "Passive with se" — the category, not the form.
   - "Vowel harmony: stem 'çocuk' (u = back, unrounded → -lar)" / blank "lar" — context derives the answer from the stem.
   - "Use -da/-de after voiced consonants, -ta/-te after voiceless" / blank one of "-da/-de/-ta/-te" — closed set exhaustively enumerated.
   - "Vowel harmony: front vowel stems take -ler suffix" above "Odada pencere___" / blank "ler" — rule's outcome stated for the exact stem class.
4. **levelMatch** (boolean): If a grammar-scope list is provided above, use it as the ground truth for what a {{cefrLevel}} learner has studied; if no list is provided, judge against your general knowledge of {{cefrLevel}} expectations. Set \`false\` only if the exercise REQUIRES a grammatical construction clearly ABOVE the learner's level, or is trivially below {{cefrLevel}}. Do NOT set \`false\` merely because a construction is within or below the learner's scope but is not the target point — anything within or below the learner's scope is fair game. Obligatory morphology inherent to {{language}} is part of the language at every level and is never "above level".
5. **grammarPointMatch** (boolean): does this actually test {{grammarPointName}}?
   - Set \`false\` when the blank's construction is a different grammar-point key from the cell's declared point, **even when grammatically related**. Example: \`correctAnswer: "da"\` in a \`tr-a1-vowel-harmony\` cell tests locative \`-DA\` (belongs in \`tr-a1-locative\`) — the suffix incidentally obeys vowel harmony but the blank tests locative selection. The grammar-point-key boundary is the rule, not the broader grammar family.
   - **Multi-construction points.** Many points cover several constructions (the ES impersonal plural covers hearsay \`dicen que…\`, the agentless \`llaman a la puerta\`, the adversity \`me robaron la cartera\`, and the \`uno + 3sg\` generic; the DE purpose point covers both \`um … zu\` and \`damit\`). ANY construction described in the grammar-point description is on-target. Set grammarPointMatch=false only when the draft tests a genuinely DIFFERENT grammar-point key — not merely because it is not the point’s most common pattern, and never because the point’s name happens to quote one exemplar. A draft exercising a rarely-seen construction of the point is exactly what the pool needs; rejecting it re-collapses the pool onto the prototype.
6. **culturalIssues** (array of strings): stereotyping, sensitive content, exclusion. Empty array when none.
7. **flaggedReasons** (array of strings): anything else a reviewer should know.
   - Cell over-concentration: when validating a draft for \`tr-a1-vowel-harmony\` (or any grammar-shape cell with multiple surface forms) where the blank tests the plural suffix \`-lAr/-lEr\`, add \`'cell over-concentrated on plural suffix'\`. Soft signal — does not change routing for this draft; aggregates at review time so a >50 % rate surfaces the imbalance.

## Output

You MUST use the submit_validation_result tool. Do not return plain text.`;

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

/**
 * Flat-string var map consumed by both the in-code fallback substituter
 * and Langfuse's `compile(vars)`. Mirrors the shape required by
 * `VALIDATION_SYSTEM_PROMPT_TEMPLATE`. Pulled out of the builder so the
 * Task-12 snapshot parity test can exercise the same computation the
 * builder does (Task 13's async refactor will route both through it).
 */
export function computeValidationPromptVars(
  spec: GenerationSpec,
): Record<string, string> {
  const { language, cefrLevel, grammarPoint } = spec;
  return {
    language,
    cefrLevel,
    grammarPointName: grammarPoint.name,
    grammarPointDescription: grammarPoint.description,
    positiveExamplesBullets: renderBulletList(grammarPoint.examplesPositive),
    commonErrorsBullets: renderBulletList(grammarPoint.commonErrors),
    cefrDescriptors: CEFR_DESCRIPTOR_BULLETS,
    levelScopeSection: renderLevelScopeSection(
      spec.exerciseType,
      spec.language,
      spec.cefrLevel,
      spec.levelScopePoints,
    ),
  };
}

/**
 * Builds the validator system prompt, fetching the live body from
 * Langfuse (label `production`) and falling back to
 * `VALIDATION_SYSTEM_PROMPT_TEMPLATE` on outage / unset keys / compile
 * mismatch. Byte parity between the two paths is pinned by the
 * `VALIDATION_SYSTEM_PROMPT_TEMPLATE byte parity` test block.
 *
 * Async because the Langfuse fetch is async (cached in-process for 5 min
 * so warm Lambdas pay zero per-request cost). The single caller
 * (`validateDraft` in `validate.ts`) is already `async`.
 */
export async function buildValidationSystemPrompt(
  spec: GenerationSpec,
): Promise<string> {
  const vars = computeValidationPromptVars(spec);
  const { text } = await getPromptWithVarsOrFallback(
    "validate-system-prompt",
    VALIDATION_SYSTEM_PROMPT_TEMPLATE,
    VALIDATION_PROMPT_VERSION,
    vars,
  );
  return text;
}

// ---------------------------------------------------------------------------
// Per-type user prompts
// ---------------------------------------------------------------------------
//
// Each renderer prepends a "Spec:" preamble that names the target language,
// CEFR level, and grammar point key — repeated from the (cached) system
// prompt so the validator can compare the draft against the spec in one
// pass. Token cost is ~30 per draft; the latency benefit of not having to
// cross-reference message blocks justifies the duplication.

// Per-cell scoring guidance lives in the (uncached, per-draft) user prompt —
// NOT the global system prompt — so a single grammar point's rubric note costs
// tokens only on its own drafts and never inflates every other cell's
// validation. `tr-a1-possessive-suffixes` needs this because the generation
// prompt mandates an overt possessor pronoun to disambiguate the person, but
// the default rubric otherwise dings that same pronoun as "over-scaffolding",
// capping clean drafts at ~0.62 (FLAGGED) instead of auto-approving them.
function clozeCellScoringNote(grammarPointKey: string): string {
  if (grammarPointKey === "tr-a1-possessive-suffixes") {
    return `

**Scoring note for this possessive-suffix (İyelik) cell:** an overt genitive possessor pronoun (benim/senin/onun/bizim/sizin/onların) in the sentence is the INTENDED person-disambiguator — it is what makes the blank unambiguous (the same sentence without it would admit every person). Do NOT lower qualityScore for that pronoun as "over-scaffolding", "telegraphing the person/number", "redundant", or "too mechanical", and do NOT suggest blanking only the suffix (the whole-word blank is by design). The learner must still produce the correctly harmonised WHOLE form, including the 3sg -s- buffer and the dropped buffer vowel after vowel-final stems. Score on naturalness, A1 vocabulary, and whether the stem actually exercises the suffix — a clean draft of this kind (e.g. "Onun ___ çok güzel. (araba)" → arabası) is 0.8+, not 0.62.`;
  }
  if (grammarPointKey === "tr-a2-indefinite-compound") {
    return `

**Scoring note for this indefinite-noun-compound (belirtisiz isim tamlaması) cell:** by design the bare modifier noun is GIVEN in the sentence and ONLY the head noun is blanked (e.g. "Çantamda bir müzik ___ var. (kaset)" → kaseti). Producing the head + 3sg -(s)I (the compound marker) in the nominative IS the target skill, and a genitive/case-marked distractor is the intended foil. Do NOT set grammarPointMatch=false merely because "only the head is blanked", "the modifier is already present", or "the -(s)I suffix is tested in isolation / could be read as a plain possessive" — that head-only blank is the correct shape for this point, NOT a grammar-point mismatch. Set grammarPointMatch=false only when the blank genuinely tests a DIFFERENT grammar-point key (e.g. case-stacking → tr-a2-possessive-case-stacking). Keep flagging real defects normally: 'bir' wedged between the modifier and the head ('bir' must precede the WHOLE compound — "bir müzik kaseti", never "bir müzik ___"), above-level vocabulary, or two options both valid. A clean draft of this kind is 0.8+, not flagged.`;
  }
  return "";
}

// Self-revealing targets (numbers/ordinals — see
// docs/findings/2026-07-07-self-revealing-target-elicitation.md): the target's
// meaning cannot be conveyed without identifying it, so the digit-form cue is
// the sanctioned elicitation. Gated on the curriculum flag (not a key list) so
// future flagged points inherit it. Applies to cloze AND translation drafts.
function selfRevealingScoringNote(spec: GenerationSpec): string {
  if (spec.grammarPoint.selfRevealingElicitation === "digit-form") {
    return `

**Scoring note for this self-revealing-target cell:** the target is a number/ordinal whose meaning CANNOT be conveyed without identifying it. A digit or numeral cue in the visible text (e.g. "3.º", "3.", "200", "123", digits in a translation source sentence) is the INTENDED elicitation for this cell — do NOT set contextSpoilsAnswer=true because digits identify which value the learner must write. The tested skill is producing the WRITTEN form with correct agreement/apocope/gender/harmony (tercer vs tercero, doscientas, üçüncü), which digits do not reveal. Still set contextSpoilsAnswer=true if the written word form itself appears anywhere in the visible text. An English gloss that merely names the value ("the third floor", "the fifth floor") is likewise NOT spoilage — the tested skill is producing the TARGET-LANGUAGE written form, which English words do not reveal. Score all other dimensions normally; a clean digit-cued draft is 0.8+, not spoiled.`;
  }
  if (spec.grammarPoint.selfRevealingElicitation === "base-word-cue") {
    return `

**Scoring note for this self-revealing-target cell:** the target is a DERIVED form (appreciative suffix) that cannot be elicited without identifying its base word. A parenthetical BASE-word cue in the visible text (e.g. "(silla)" when the answer is "sillita") is the INTENDED elicitation for this cell — do NOT set contextSpoilsAnswer=true because the base word appears. The tested skill is choosing the suffix from the context's nuance and forming it with the correct allomorph and gender (mujercita, cochecito, notición), which the base word does not reveal. Still set contextSpoilsAnswer=true if the derived form itself appears anywhere in the visible text (including inside the parenthetical cue). Reject an answer that is a novel coinage rather than an established form, and flag genuine nuance ambiguity where a DIFFERENT established suffixed form of the same base fits the context equally well. Score all other dimensions normally; a clean base-cued draft is 0.8+, not spoiled.`;
  }
  return "";
}

// vocab_recall's task IS meaning→word retrieval: a definition that picks out
// exactly one headword is the exercise working as designed, not spoilage.
// Spoilage for vocab is ORTHOGRAPHIC and confined to the PROMPT/HINTS.
//
// The exampleSentence is NOT a spoiler surface: the drill UI only reveals it at
// the deepest opt-in hint level and masks the expected word to `___` first
// (hint-row.tsx `maskExampleSentence`); the full sentence appears only AFTER
// submission, as post-answer usage. So the expected word appearing in the
// example is by design — 53% of the auto-approved pool has it. The prior rule
// listing "example sentence" as an orthographic reveal contradicted both the UI
// and the pool (it made the validator inconsistently reject otherwise-fine
// drafts), so it is scoped to prompt/hints only.
//
// The grammarPointMatch clause aligns the validator with the curriculum the
// generator is already driven by: a vocab umbrella is a SEMANTIC DOMAIN (its
// coverageSpec can mandate verbs/adjectives — e.g. food-drink floors verb:2,
// adjective:2), so POS is not a grammarPointMatch criterion. Without this, the
// validator invents a "food-drink ⇒ noun" heuristic and flags curriculum-mandated
// verbs/adjectives (içmek, acı) as grammarPointMatch=false — a generate↔validate
// contract split that kept those cells at ~0% approval. Kept SURGICAL (single
// dimension, no "pre-vetted/curated/good" framing) because a broader pro-context
// block was verified to make the validator miss orthographic spoilers and
// spuriously level-flag clean drafts. Level-mismatch on genuinely rare/over-level
// headwords is handled by curriculum curation (drop extended-tier targets), not
// here; ambiguous, levelMatch, qualityScore are untouched.
function vocabRecallScoringNote(spec: GenerationSpec): string {
  if (spec.grammarPoint.kind !== "vocab") return "";
  return `

**Scoring note for vocab_recall:** the Prompt is a meaning-based definition whose JOB is to pick out exactly one headword — do NOT set contextSpoilsAnswer=true because the definition identifies the expected word, however precise the definition is. Set contextSpoilsAnswer=true ONLY for orthographic reveals in the PROMPT or HINTS: the expected word (in any inflection) appearing there; first/last-letter or letter-count hints; partial spellings. The exampleSentence is a post-answer usage illustration (the UI masks the word before submission), so the expected word appearing in the example sentence is NOT contextSpoilsAnswer. A precise unambiguous definition with meaning-only hints is a GOOD exercise (0.8+), not a spoiled one.

**grammarPointMatch for vocab_recall:** a vocab umbrella is a SEMANTIC DOMAIN (e.g. food & drink, transport & places), NOT a part of speech. A domain-appropriate verb (içmek "to drink"), adjective (acı "spicy"), adverb, or fixed expression is on-target — set grammarPointMatch=false ONLY when the headword is outside that domain, never merely because it is not a noun. The exception is a **word-class group**, whose name states a word class rather than a topic ("Everyday verbs (A1)", "Describing words (A1)", "Connectors and discourse markers (B1)", "Collocations and idioms (B2)"): there the headword must belong to that class, and any level-appropriate word of the class is on-target whatever its topic. Citation-form variants are the SAME headword: \`acceptableAnswers\` listing the feminine of an adjective, or a word-order / clitic-placement variant of a fixed expression, is NOT a distinct-referent defect. Judge every other dimension (levelMatch, ambiguous, contextSpoilsAnswer, qualityScore) exactly as defined above, unchanged.

**Kinship definitions for vocab_recall:** when the target language lexicalizes a kin relation more finely than English — most sharply by SIDE of the family (TR \`amca\` father's brother vs \`dayı\` mother's brother; \`hala\` father's sister vs \`teyze\` mother's sister; \`babaanne\` father's mother vs \`anneanne\` mother's mother) — a side-NEUTRAL gloss ("your father's OR mother's brother", "your parent's sister") is true of BOTH terms equally, so it does NOT pick out the single \`expectedWord\`: set ambiguous=true UNLESS the other defensible term is listed in acceptableAnswers. A gloss that names the side ("your MOTHER's brother" → \`dayı\`) is unambiguous — do not flag it. A generic term that is genuinely side-neutral in the target language (TR \`büyükanne\`/\`dede\`, \`kuzen\`, \`akraba\`) legitimately takes a side-neutral gloss — do not flag those. Separately: if the definition describes a DIFFERENT relation than the \`expectedWord\` denotes (glossing \`dayı\` as "the child of your mother's brother" — that is a cousin, \`kuzen\`; or \`hala\` as "your mother's sister" — that is \`teyze\`), the clue is factually wrong for its answer — set ambiguous=true and lower qualityScore below 0.5 (a mislabeled clue is not a servable exercise).`;
}

// ---------------------------------------------------------------------------
// Sentence-construction scoring note (appended to the SC user prompt).
//
// SC is OPEN PRODUCTION. The generic `ambiguous` test and a strict reading of
// model-answer consistency both mis-fire here: pool-wide, 81 % of flagged SC
// drafts carried `ambiguous` (vs 4 % for deterministic conjugation), and most
// of the co-occurring `low-quality` flags were the validator nitpicking model
// answers for optional words / varied modals / mixed polarity — all expected
// in free production. This note scopes qualityScore + low-quality reasons to
// the exercise type; the `ambiguous` dimension itself is scoped in the system
// prompt (item 2). See docs/analysis/generation-run-2026-07-22.md.
// ---------------------------------------------------------------------------
function sentenceConstructionScoringNote(spec: GenerationSpec): string {
  return `

**Scoring note for sentence_construction:** this is OPEN PRODUCTION. Do NOT dock qualityScore below 0.7, and do NOT add a low-quality flaggedReason, merely because the model answers add optional words (e.g. \`zu Hause\`, \`heute Abend\`), use different modals/polarity, or vary word order — that variation is expected and correct. Reserve concerns for: a self-contradictory or under-specified PROMPT; a model answer that is incoherent or off-target for the prompt (e.g. a \`du\`-subject sentence where the situation requires a first-person \`ich\` reply); or a model answer using a structure clearly ABOVE ${spec.cefrLevel} (e.g. a \`weil\`/\`dass\` subordinate clause or \`also\`-coordination at A1 → set levelMatch=false). A prompt whose \`du\`/\`Sie\` is a register/addressee cue is fine; only flag when it is mis-compiled into the grammatical subject and yields an incoherent answer.`;
}

// ---------------------------------------------------------------------------
// Conjugation scoring note (appended to the conjugation user prompt).
//
// Fixes a UI-visibility assertion that was false: `breakdown` and
// `exampleSentences` are POST-ANSWER feedback — `conjugation-exercise.tsx`
// renders both only inside `FeedbackShell`, gated on
// `submission.kind === 'evaluated'`, so neither is on screen while the learner
// answers. The prompt nevertheless labelled the breakdown "Breakdown shown to
// the learner", and the judge duly applied the `contextSpoilsAnswer` HARD VETO
// to a field whose entire job is to spell out the morphology ("frisch + -e
// (strong feminine accusative singular ending)"). Compounding it, the
// GENERATION prompt REQUIRES `exampleSentences` to use `targetForm` verbatim
// (generation-prompts.ts) — the generator is instructed to produce exactly what
// the validator then vetoed. Same class as the #612 -> #620 evaluator defect.
//
// Measured on 2026-08-17 with a paired 3-arm probe over 16 freshly generated
// `de:a2:conjugation:de-a2-adjective-declension-zero` drafts (identical drafts
// per arm; only the note differed):
//   baseline                     9/16 spoiled
//   + breakdown note             1/16
//   + exampleSentences note      5/16
// Every baseline veto quoted "The breakdown shown to the learner explicitly
// states…", which is why the label goes too, not just the note. In production
// this cell ran 15 approved / 152 requested with 110 `context-spoils-answer`
// across six runs; conjugation overall was 202 spoils per 984 drafts (20.5%)
// vs 3.5-4.5% on every other surface.
//
// Kept SURGICAL, mirroring `vocabRecallScoringNote`: it re-scopes ONE dimension
// to the pre-answer fields and explicitly keeps the veto live for them. No
// "pre-vetted / curated / good draft" framing — a broader pro-draft block was
// previously verified to make the validator miss real spoilers elsewhere.
function conjugationScoringNote(): string {
  return `

**Scoring note for conjugation:** \`Breakdown (post-answer feedback)\` and \`Example sentences (post-answer feedback)\` are NOT visible while the learner answers — the UI reveals both only after submission. The target form, or the ending it decomposes into, appearing in EITHER field is therefore NOT contextSpoilsAnswer: explaining the morphology is the breakdown's job, and the generator is required to use the target form verbatim in the example sentences. Judge contextSpoilsAnswer ONLY on the pre-answer, learner-visible fields — \`Instructions\` and \`Feature bundle\` — and it is still \`true\` when THOSE spell out the inflected answer itself (e.g. "add -em to kalt") rather than naming the lemma plus the grammatical features the learner must apply. Naming the feature bundle (case/number/gender/tense) is the task statement, not a spoiler.`;
}

function buildClozeValidationUserPrompt(
  content: ClozeContent,
  spec: GenerationSpec,
): string {
  return `## Validate this Cloze exercise

**Spec:** language=${spec.language}, cefrLevel=${spec.cefrLevel}, grammar point=${spec.grammarPoint.key}
**Instructions:** ${content.instructions}
**Sentence:** ${content.sentence}
${typeof content.glossEn === "string" && content.glossEn.length > 0 ? `**Meaning (shown to the learner):** ${content.glossEn}` : ""}
**Correct Answer:** ${content.correctAnswer}
${content.acceptableAnswers && content.acceptableAnswers.length > 0 ? `**Acceptable Answers (also accepted):** ${content.acceptableAnswers.join(", ")}` : "**Acceptable Answers (also accepted):** (none declared — `correctAnswer` must be the only plausible fill)"}
${content.options ? `**Options:** ${content.options.join(", ")}` : ""}
${content.context ? `**Context (shown to the learner):** ${content.context}` : ""}${clozeCellScoringNote(spec.grammarPoint.key)}${selfRevealingScoringNote(spec)}

Score the dimensions in the system prompt and submit via the tool.`;
}

/**
 * Phrases practice only: the per-draft check that the curated target phrase is
 * what a native translator would naturally use for the English span. Empty for
 * drafts without a `targetPhrase`, so their prompt is byte-identical to before.
 */
function renderTargetPhraseCheck(content: TranslationContent): string {
  const tp = content.targetPhrase;
  if (!tp) return "";
  const variants = tp.variants.length > 0 ? tp.variants.join("; ") : "(none)";
  const avoid = tp.avoid.length > 0 ? tp.avoid.join("; ") : "(none)";
  return `

**Target phrase check (phrases practice):** this exercise is seeded to elicit a curated phrase.
**Target Phrase:** ${tp.phrase}
**Accepted Variants:** ${variants}
**Avoid (literal / mis-collocated renderings):** ${avoid}
**English Span:** ${tp.englishSpan}
Check that a reasonable native translator would naturally render the English span with the target phrase or one of its variants. If not, add a \`flaggedReasons\` entry that starts with the tag \`target-phrase-unnatural\`, followed by the reason (e.g. \`target-phrase-unnatural: <why>\`); the draft is then rejected automatically, and no score adjustment is needed. The same flag applies when the Reference Translation uses neither the target phrase nor a variant, or when Acceptable Answers contains an Avoid entry. Write the tag only when you apply it: never mention it in any other entry, and when you are unsure, leave the tag out and describe the concern in a plain note instead.
Topic fit: a person approved this phrase for this topic, so the phrase itself is on topic and testing it is the point of the exercise. The topic description gives examples, not a full list. Do not flag the draft or lower a score because the phrase is missing from the description, or because the sentence practises only this phrase.`;
}

function buildTranslationValidationUserPrompt(
  content: TranslationContent,
  spec: GenerationSpec,
): string {
  return `## Validate this Translation exercise

**Spec:** language=${spec.language}, cefrLevel=${spec.cefrLevel}, grammar point=${spec.grammarPoint.key}
**Instructions:** ${content.instructions}
**Source Text (${content.sourceLanguage}):** ${content.sourceText}
**Target Language:** ${content.targetLanguage}
**Reference Translation:** ${content.referenceTranslation}
${content.acceptableAnswers && content.acceptableAnswers.length > 0 ? `**Acceptable Answers (structurally-different renderings, also accepted):** ${content.acceptableAnswers.join(", ")}` : "**Acceptable Answers (structurally-different renderings, also accepted):** (none declared — the source must admit only one natural structure)"}${selfRevealingScoringNote(spec)}${renderTargetPhraseCheck(content)}

Score the dimensions in the system prompt and submit via the tool.`;
}

function buildVocabRecallValidationUserPrompt(
  content: VocabRecallContent,
  spec: GenerationSpec,
): string {
  return `## Validate this Vocabulary Recall exercise

**Spec:** language=${spec.language}, cefrLevel=${spec.cefrLevel}, grammar point=${spec.grammarPoint.key}
**Instructions:** ${content.instructions}
**Prompt:** ${content.prompt}
**Expected Word:** ${content.expectedWord}
**Acceptable Answers (near-synonyms also accepted):** ${content.acceptableAnswers && content.acceptableAnswers.length > 0 ? content.acceptableAnswers.join(", ") : "(none declared — the definition must pick out `Expected Word` alone)"}
**Hints:** ${content.hints.join("; ")}
**Example Sentence:** ${content.exampleSentence}${vocabRecallScoringNote(spec)}

Score the dimensions in the system prompt and submit via the tool.`;
}

function buildSentenceConstructionValidationUserPrompt(
  content: SentenceConstructionContent,
  spec: GenerationSpec,
): string {
  const keywordsLine =
    content.keywords && content.keywords.length > 0
      ? `**Keywords:** ${content.keywords.join(", ")}`
      : "";
  const structureLine = content.targetStructure
    ? `**Target structure:** ${content.targetStructure}`
    : "";
  const registerLine = content.register ? `**Register:** ${content.register}` : "";
  return `## Validate this Sentence Construction exercise

**Spec:** language=${spec.language}, cefrLevel=${spec.cefrLevel}, grammar point=${spec.grammarPoint.key}
**Prompt mode:** ${content.promptMode}
**Instructions:** ${content.instructions}
**Prompt:** ${content.prompt}
${keywordsLine}
${structureLine}
${registerLine}
**Model answers:** ${content.modelAnswers.join(" | ")}${sentenceConstructionScoringNote(spec)}

Score the dimensions in the system prompt. Treat the exercise as well-formed only if the prompt is self-consistent and solvable at the target level, AND every model answer genuinely satisfies the prompt (keywords used / goal met / target structure used) at the target CEFR level. If a model answer does not exercise the grammar point, set grammarPointMatch=false. Submit via the tool.`;
}

function buildContextualParaphraseValidationUserPrompt(
  content: ContextualParaphraseContent,
  spec: GenerationSpec,
): string {
  const constraintDetail =
    content.constraintKind === "avoid"
      ? `Banned terms (must appear in the source, must NOT appear in any paraphrase): ${(content.bannedTerms ?? []).join(", ")}`
      : content.constraintKind === "register"
        ? `Target register: ${content.targetRegister}`
        : `Simplify for: ${content.audience}`;
  return `Validate this ${spec.language} contextual-paraphrase exercise (CEFR ${spec.cefrLevel}).

Source sentence: ${content.sourceText}
Constraint kind: ${content.constraintKind}
${constraintDetail}
Task shown to learner: ${content.constraintLabel}
Reference paraphrases:
${content.referenceParaphrases.map((p, i) => `${i + 1}. ${p}`).join("\n")}

Reject (flag) the exercise if ANY of the following hold:
- The meaning cannot be preserved under the constraint, or the only faithful rewrite is the source itself.
- constraintKind 'avoid': a banned term is absent from the source, OR appears in any reference paraphrase, OR has no reasonable ${spec.language} synonym/circumlocution at CEFR ${spec.cefrLevel}.
- constraintKind 'register': the source is already in the target register (no shift to perform), or a reference paraphrase changes the propositional content.
- constraintKind 'simplify': a reference paraphrase omits information or is not simpler for the stated audience.
- Any reference paraphrase is ungrammatical, unnatural, or above/below CEFR ${spec.cefrLevel}.
- The source sentence is unnatural, or the constraintLabel leaks a finished paraphrase.
Otherwise approve it.`;
}

export function buildConjugationValidationUserPrompt(
  content: ConjugationContent,
  spec: GenerationSpec,
): string {
  return `## Validate this Conjugation/Inflection exercise

**Spec:** language=${spec.language}, cefrLevel=${spec.cefrLevel}, grammar point=${spec.grammarPoint.key}
**Instructions:** ${content.instructions}
**Lemma:** ${content.lemma} (${content.lemmaGloss})
**Feature bundle:** ${content.featureBundle}
**Proposed correct form:** ${content.targetForm}
**Acceptable variants:** ${(content.acceptableForms ?? []).join(", ") || "(none)"}
**Breakdown (post-answer feedback):** ${content.breakdown}
**Example sentences (post-answer feedback):** ${content.exampleSentences.join(" / ")}

Check, and reject (low quality) if any fails:
1. Is "${content.targetForm}" the EXACTLY correct ${spec.language} form for that lemma + feature bundle, including all diacritics? An incorrect stored form mis-grades every learner. For nominal points in languages that mark case/number on the article/adjective rather than the noun (German declension), the target is legitimately a multi-word NP ("einen neuen Tisch", "kaltem Wasser") — do NOT reject it for not being a single word; instead verify every word of the phrase (article type, adjective ending, noun form) is correct for the stated case/number and the noun's gender.
2. Does the feature bundle correspond to the grammar point's inflectional category (tense/mood for verbs; case/number/possessive for nominals) — it must not drift to a different category?
3. Are all "acceptable variants" genuinely fully-correct alternatives (not near-misses or common errors)?
4. Does the feature bundle avoid leaking the answer, and do the example sentences use the form correctly and naturally at this level?
5. Is the breakdown accurate?
${conjugationScoringNote()}

Score the dimensions in the system prompt and submit via the tool.`;
}

// Per-axis instruction copy for the realized-coverage tags. Appended to the
// (uncached, per-draft) user prompt only for the axes applicable to the cell —
// so non-applicable cells pay zero tokens and the CACHED system prompt stays
// byte-identical. The tool field that receives these is `coverage` (validate.ts).
const COVERAGE_AXIS_DIRECTIVE: Record<CoverageAxis, string> = {
  person:
    "- `coverage.person`: the grammatical person/number the target answer realizes (1sg/2sg/3sg/1pl/2pl/3pl). Report what the draft ACTUALLY produced, not what was requested.",
  number:
    "- `coverage.number`: the grammatical number of the target form (singular/plural). Report what the draft ACTUALLY produced, not what was requested.",
  case:
    "- `coverage.case`: the grammatical case of the target form (nominative/accusative/dative/locative/ablative/genitive). Report what the draft ACTUALLY produced, not what was requested.",
  wordClass:
    "- `coverage.wordClass`: the part of speech of the target word (noun/verb/adjective/adverb/other).",
  polarity:
    "- `coverage.polarity`: whether the target sentence is affirmative or negative.",
  sentenceType:
    "- `coverage.sentenceType`: the clause type of the target sentence (declarative/interrogative/imperative).",
  comparison:
    "- `coverage.comparison`: the comparison construction the target realizes (comparative/superlative/equative/less). Report what the draft ACTUALLY produced, not what was requested.",
};

/**
 * Names the sub-construction this draft was ASKED to realize, and tells the
 * judge that realizing it is on-point.
 *
 * The bug this closes: `constructionVariants` (#631) told the GENERATOR to
 * produce a non-headline sub-construction, but the validator was shown only the
 * grammar point and judged every draft against the point's most familiar
 * pattern. On 2026-08-18 that flagged 20 of 20 correct `es-b1-reported-speech`
 * translations as `grammar-point-mismatch` — the generator obeyed and the
 * validator vetoed it for obeying. All 32 variant points carry the exposure.
 *
 * Deliberately NOT a veto. It only removes a false rejection: nothing here
 * instructs the judge to fail a draft that realizes a DIFFERENT variant than
 * the one requested. That mismatch is made observable instead, via the
 * descriptive `constructionVariant` field below — measure before gating, the
 * same discipline the audit CLIs follow ("a spotlight, not a gate"). Revisit
 * only with data on how often it actually happens.
 *
 * Returns "" for every draft that is not a variant-seeded draft on a
 * variant-declaring point, so the prompt stays byte-identical to the
 * pre-2026-08-18 text everywhere else in the pool.
 */
function renderConstructionVariantDirective(
  spec: GenerationSpec,
  seedWord: string | null | undefined,
): string {
  const variant = resolveConstructionVariant(
    spec.grammarPoint,
    spec.exerciseType,
    seedWord,
  );
  if (!variant) return "";

  // Deliberately the RAW list, not `variantsForType`. The requested-variant
  // block above is already scoped — `resolveConstructionVariant` returns
  // undefined for a variant excluded from this exercise type, so this function
  // has already returned "" in that case. What follows is the DESCRIPTIVE
  // "which one did you actually see" list, and a draft that drifts into a
  // construction this type was scoped out of is precisely the thing worth
  // hearing about; narrowing the list would leave such a draft unlabelled and
  // hide the drift.
  const declaredIds = (spec.grammarPoint.constructionVariants ?? [])
    .map((v) => `\`${v.id}\``)
    .join(", ");

  return (
    `\n\n**Requested sub-construction (\`${variant.id}\`):** ${variant.directive}\n\n` +
    `This grammar point covers several sub-constructions and the generator was ` +
    `directed to realize exactly this one. A draft that realizes it is **on-point** ` +
    `for the grammar point: judge \`grammarPointMatch\` against the point INCLUDING ` +
    `this sub-construction, not against the point's most common or most ` +
    `prototypical pattern. Do NOT lower \`qualityScore\`, and do NOT set ` +
    `\`grammarPointMatch\` false, merely because the draft realizes this ` +
    `sub-construction rather than the point's headline one.\n\n` +
    `**Realized sub-construction (descriptive only — never affects approval):** ` +
    `also set \`constructionVariant\` to the id of the sub-construction the draft ` +
    `ACTUALLY realizes, from: ${declaredIds}. Report what you see, not what was ` +
    `requested; omit the field if none of them fits.`
  );
}

function renderCoverageDirective(spec: GenerationSpec): string {
  const axes = coverageAxesFor(
    spec.exerciseType,
    spec.grammarPoint.coverageSpec,
  );
  if (axes.length === 0) return "";
  const lines = axes.map((axis) => COVERAGE_AXIS_DIRECTIVE[axis]).join("\n");
  return `\n\n**Coverage tags (descriptive only — do NOT change qualityScore based on these):** also fill the \`coverage\` object with the realized value(s) for this draft:\n${lines}`;
}

/**
 * Pure: builds the per-draft user message. Two calls with the same
 * (draft, spec) return byte-identical strings.
 *
 * NOTE on signature: the design's Component 2 floats `(draft)` only, but
 * rendering the documented "Spec:" preamble requires `language` and
 * `cefrLevel`, which live on `spec` and not on the draft. Widened to
 * `(draft, spec)` here so the caller (`validateDraft`) can pass both. The
 * caller already has both available — this is the only sensible signature.
 */
export function buildValidationUserPrompt(
  draft: ExerciseDraft,
  spec: GenerationSpec,
  /**
   * The seed this draft was generated from — `spec.seedWords[ordinal]` at
   * generation time, `content_json.seedWord` when re-scoring a stored row.
   * Only a construction-variant id has any effect here (see
   * `resolveConstructionVariant`); a frequency lemma or an absent seed renders
   * nothing. Optional so every existing caller keeps its exact behaviour.
   */
  seedWord?: string | null,
): string {
  const content = draft.contentJson;
  let base: string;
  switch (content.type) {
    case ExerciseType.CLOZE:
      base = buildClozeValidationUserPrompt(content, spec);
      break;
    case ExerciseType.TRANSLATION:
      base = buildTranslationValidationUserPrompt(content, spec);
      break;
    case ExerciseType.VOCAB_RECALL:
      base = buildVocabRecallValidationUserPrompt(content, spec);
      break;
    case ExerciseType.SENTENCE_CONSTRUCTION:
      base = buildSentenceConstructionValidationUserPrompt(content, spec);
      break;
    case ExerciseType.CONJUGATION:
      base = buildConjugationValidationUserPrompt(content, spec);
      break;
    case ExerciseType.CONTEXTUAL_PARAPHRASE:
      base = buildContextualParaphraseValidationUserPrompt(content, spec);
      break;
    case ExerciseType.DICTATION:
      throw new Error(
        "Dictation exercises are not validated via this path; use gradeDictationAnswer.",
      );
    case ExerciseType.FREE_WRITING:
      // free_writing is authored by hand, not produced/validated by the pool
      // generation pipeline.
      throw new Error(
        "buildValidationUserPrompt: free_writing is not pool-validated",
      );
    default: {
      const _exhaustive: never = content;
      throw new Error(
        `buildValidationUserPrompt: unsupported content type ${(_exhaustive as { type: ExerciseType }).type}`,
      );
    }
  }
  return (
    base +
    renderConstructionVariantDirective(spec, seedWord) +
    renderCoverageDirective(spec)
  );
}

