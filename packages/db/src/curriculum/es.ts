import {
  CefrLevel,
  ExerciseType,
  Language,
  PHRASE_TOPIC_SKELETON,
  phraseTopicKey,
  type PhraseTopicSlug,
} from '@language-drill/shared';

import type { GrammarPoint } from './types';

// ES A1/A2 restored at full PCIC parity (2026-07-06): level placement follows
// the Plan Curricular del Instituto Cervantes Gramática A1-A2 inventory;
// content is grounded in Butt & Benjamin, A New Reference Grammar of Modern
// Spanish. See docs/superpowers/specs/2026-07-06-es-a1-a2-pcic-curriculum-design.md.
const ES = Language.ES;
const { A1, A2, B1, B2 } = CefrLevel;

/**
 * Per-language curriculum version. Bump in the same commit as any edit to
 * this file's grammar entries (analogous to `*_PROMPT_VERSION` in
 * `packages/ai/src/`). The scheduler in `infra/lambda/src/generation/`
 * compares this to the value recorded on the most recent succeeded
 * generation_jobs row for each cell — when they differ, any
 * "saturated-dedup" or "low-yield" suppression on that cell clears, on the
 * assumption that the curriculum edit may have unblocked the search space.
 *
 * Current value `2026-06-13` was bumped to clear `low-yield` suppression on the
 * two `personRotation`-flagged ES cloze cells that the 2026-06-12 person-rotation
 * change (#272) cannot otherwise reach: `es-b1-present-subjunctive` cloze (last
 * job approved 1 < 3) and `es-b2-compound-tenses` cloze (last job approved 2),
 * both recorded `2026-06-06` — matching the prior on-disk value, so suppression
 * never cleared and the rotation + 1.5× target raise never took effect on them.
 * `decideEnqueue` keys suppression-clearing on the curriculum version, NOT on
 * `GENERATION_PROMPT_VERSION`, so this off-label bump is the only routine way to
 * force a fresh attempt. Prior `2026-06-06` reflected the earlier ES B1/B2 audit.
 * Mirrors the TR bump in #275.
 *
 * `2026-06-15` adds the two `kind: 'dictation'` umbrellas (`es-b1-dictation`,
 * `es-b2-dictation`); the bump ensures the scheduler's low-yield / saturated-dedup
 * suppression cannot pre-empt the brand-new dictation cells.
 *
 * `2026-06-15b` adds the twelve `kind: 'free-writing'` topic umbrellas (six each
 * for B1/B2); the bump clears any low-yield / saturated-dedup suppression so the
 * brand-new free-writing cells run on the next scheduler tick.
 *
 * `2026-06-16` flags two verb-conjugation points (`es-b1-present-subjunctive`,
 * `es-b1-conditional`) with `conjugationSuitable: true`; the bump clears any
 * low-yield / saturated-dedup suppression so the new CONJUGATION cells run.
 *
 * `2026-06-17` clears saturated-dedup suppression on the stuck free-writing
 * cells so they re-evaluate under the lowered target.
 *
 * `2026-07-06`: ES A1/A2 restored and expanded to PCIC parity (21 A1 + 23 A2
 * grammar points, 10 vocab + 2 dictation + 6 free-writing umbrellas);
 * `es-b1-comparatives-superlatives` re-leveled to `es-a2-comparatives-superlatives`
 * per PCIC 2.5/6.1/15.3.8. Bump enumerates all new cells and clears any
 * suppression left from the 2026-05-10 reduction.
 *
 * `2026-07-07`: ES B1/B2 expanded to PCIC B1-B2 parity (14 new B1 + 18 new B2
 * grammar points; 5 existing points rescoped — pluperfect moved out of
 * es-b2-compound-tenses to a new B1 point). Bump enumerates the new cells and
 * clears suppression on the rescoped cells so they re-run under the new
 * descriptions. See docs/superpowers/specs/2026-07-06-es-b1-b2-pcic-curriculum-design.md.
 *
 * 2026-07-08: digit-form elicitation for es-a1-numbers-ordinals
 * (selfRevealingElicitation + curated value pool). Bump re-enqueues every
 * below-target ES cell and clears low-yield suppression on the cells starved
 * by the 2026-07-07 run: es-a1-numbers-ordinals cloze (pool 1), es-a1-fw-a-day
 * (2), es-a1-vocab-family-people (2), plus the thin A1 vocab/cloze cells.
 *
 * `2026-07-09`: Butt & Benjamin gap audit — 22 new grammar points (2 A1, 6 A2,
 * 6 B1, 8 B2: irregular yo-forms, locatives, strong/spelling preterites,
 * saber/poder, hace-ago, cada/mismo, diacritics, nominalizers, impersonal
 * plural, reciprocal se, meaning-shift past tenses, influence verbs, ser for
 * events, conjecture conditional, full backshift, cuyo, nosotros imperative,
 * gradual gerund, perception verbs, correlative comparison, adjective
 * position) and 9 rescoped descriptions (noun-plural, personal-a, tonic
 * pronouns, articles-use, preterito-perfecto, llevar-time, present
 * subjunctive, subjunctive-adverbial, exclamatives). Bump enumerates the new
 * cells and clears suppression on the rescoped ones so they re-run under the
 * widened descriptions.
 *
 * `2026-07-11`: ES conjugation verb-selection fix. Curated `conjugationSeedWords`
 * pin four preterite/present points (es-a1-present-yo-go, es-a2-preterite-irregular,
 * es-a2-preterite-strong-stems, es-a2-preterite-stem-spelling) to their target verb
 * sets — the 2026-07-09 run wandered onto off-target verbs (5–40% approval). Split
 * es-a2-preterite-stem-spelling: yo-form -qué/-gué/-cé changes moved to the new
 * es-a2-preterite-yo-spelling (disjoint diagnostic person from the 3rd-person
 * changes). Bump also clears low-yield suppression on the starved conjugation cells.
 *
 * `2026-07-10`: base-word-cue elicitation for es-b2-appreciative-suffixes
 * (selfRevealingElicitation + curated B&B ch. 43 pool) — the 2026-07-08 run
 * approved 4/41 with 23 context-spoils-answer rejects because the model had
 * no sanctioned cue for derived forms. Bump also clears low-yield suppression
 * on the cells starved by that run: es-a2-temporal-clauses cloze (2/26),
 * es-a1-demonstratives cloze (2/9), es-a2-articles-use cloze (1/7),
 * es-a1-fw-a-day (0/3).
 *
 * `2026-07-10a`: adds the two `kind: 'paraphrase'` umbrellas
 * (`es-b1-paraphrase`, `es-b2-paraphrase`) that own the new contextual-paraphrase
 * generation cells; the bump enumerates them on the next scheduler tick.
 *
 * `2026-07-11a`: marks three paradigm-contrast grammar points `clozeUnsuitable`
 * (es-a1-possessives-atonic, es-a1-locative-prepositions, es-a2-temporal-clauses).
 * Each targets a closed set whose members all fit a bare blank, so the cloze cell
 * is a flag-factory: the 2026-07-10 run approved 0/16, ~1/8, and 2/20 respectively
 * (127 flagged cloze rows across the three, ~$1.3 of nightly waste) while their
 * translation cells stay healthy (15/18/28 approved). Dropping the cloze cell
 * routes the points to translation only; the bump also clears the low-yield
 * suppression these cloze cells keep tripping (which prior bumps only re-ran into
 * the same failure — dropping the cell is the actual fix, not re-running it).
 *
 * `2026-07-11b`: fixes the two worst cells of the 2026-07-11 run.
 * (1) es-a2-present-irregular-stem-changes approved 0/15 conjugation, 0/5 cloze,
 * 1/6 translation because the coverageSpec floored 1pl — the "boot" person where
 * the diphthong disappears (pensamos/podemos are regular) — and the conjugation
 * cell drew non-stem-changing verbs from the band (echar, saber, tener). Fix drops
 * the 1pl floor and pins a curated e→ie/o→ue/e→i/u→ue verb pool. (2) es-a1-
 * demonstratives approved 0/7 cloze with 6/7 flagged ambiguous (este/ese/aquel all
 * fit a bare blank) — marked clozeUnsuitable, routing it to translation only. The
 * bump clears low-yield suppression on both starved cells so they re-run.
 *
 * `2026-07-12a`: clears low-yield suppression after the generation-prompt fix in
 * PR #565 (`generate@2026-07-12`). Two ES cloze cells sat at 0 approved all-time —
 * es-a1-quantifiers-muy-mucho (4/4 rejected context-spoils-answer) and
 * es-a2-present-irregular-stem-changes (0/5 cloze; the 07-11b fix repaired only its
 * conjugation/translation cells). Root cause was the cloze `context` field spoiling
 * the answer plus register-inappropriate frequency-band seeds — both now fixed
 * generator-side (context field removed + hard schema guard; seed self-filters
 * register/level). This bump re-runs both starved cloze cells on the fixed prompt.
 *
 * `2026-07-15a`: adds `es-b2-remote-conditionals` (B&B ch. 29.3 "remote
 * conditions": si + imperfect subjunctive → conditional simple). The 2026-07-09
 * gap audit covered open (A2) and unfulfilled (B2 complex-conditionals) types
 * but left the type-2 pattern split across es-b1-conditional (apodosis only,
 * framed as politeness) and es-b2-past-subjunctive (protasis only, framed as
 * triggers) — no topic taught the two-clause construction itself. Bump
 * enumerates the new cells on the next scheduler tick.
 *
 * `2026-07-16`: the B&B book-coverage ledger retrofit (all 44 chapters,
 * 448 triaged gaps — see docs/analysis/es-bb-book-coverage-audit-2026-07-16.md)
 * adds four points the ledger found unclaimed: es-a1-telling-time (B&B 36.10.1;
 * PCIC A1 "la hora"), es-b1-collective-agreement (B&B 2.3.1: la gente dice),
 * es-b1-adjective-de-infinitive (B&B 38.8.12: fácil de leer vs es fácil leer),
 * and es-b2-aspectual-se (B&B 30.9: me comí toda la pizza), plus fold
 * widenings on existing points encoding the triage's fold verdicts. Bump
 * enumerates the new cells on the next scheduler tick.
 *
 * `2026-07-16a`: clears low-yield suppression on es-b2-perception-verbs cloze
 * (approved 2/9 on 2026-07-16; chronic — 19/50 → 10/31 → 8/21 → 2/13 → 2/11 →
 * 2/9) after the form-contrast cloze rule in `generate@2026-07-16` /
 * `validate@2026-07-16`: drafts kept listing BOTH the infinitive and the
 * gerund in `acceptableAnswers` (the taught contrast), which the validator
 * flags as ambiguous; context must now force exactly one form. If yield does
 * not recover on the new prompt, the fallback is `clozeUnsuitable: true`.
 *
 * `2026-07-17`: Tier-1 of the full-curriculum coverageSpec audit
 * (docs/analysis/coverage-spec-audit-2026-07-17.md) — adds specs to eight
 * spec-less points whose paradigm halves were collapse-prone:
 * present-irregular-core (the only conjugation-paradigm point without one),
 * possessives-atonic, imperative-affirmative (tú vs usted/ustedes — the
 * direct analogue of the collapsed TR imperative), reflexive-verbs,
 * gustar-type-verbs (person + number), imperative-negative-pronouns and
 * nosotros-imperative (polarity), reciprocal-se (1pl/3pl partial). Bump
 * clears target-reached suppression so the touched cells re-run under the
 * floors; at-target cells additionally need demote:pool (see
 * docs/curriculum-authoring.md retrofit section).
 *
 * `2026-07-17a`: Tier-2 of the coverageSpec audit, floors confirmed against
 * measured prod-pool collapse before commit — gustar-basic (number + te
 * floor; te was absent), gender-agreement + articles (number ~10% plural),
 * subject-pronouns (person; yo/él only), negation-tampoco (polarity 38/2),
 * telling-time (number; authored pre-pool), direct/indirect-object-pronouns
 * (number; prophylactic — pools measured healthy, no demote),
 * tonic-pronouns-prepositions (person; sí/consigo nearly absent),
 * possessives-tonic (person; suyo/nuestro absent), subjunctive-negated-
 * opinion (polarity 99/99 negative), nominalizers (number; 100% singular),
 * aspectual-se (person; authored pre-pool). es-b2-cuyo / passive-voice /
 * se-middle-accidental measured healthy — deliberately left spec-less.
 * `2026-07-17b`: themed vocab umbrellas at B1/B2 (8 new: 4 B1, 4 B2 — the
 * existing es-b1-environment-vocab / es-b2-abstract-noun-vocab kept as one
 * theme of their levels). Enqueues the 8 new vocab cells.
 * `2026-07-18`: adds a comparison-axis coverageSpec to
 * es-a2-comparatives-superlatives.
 *
 * `2026-08-08`: declares `constructionVariants` on the fifteen ES points whose
 * pools had collapsed onto a single sub-construction, so the per-draft
 * rotation spreads generation across the sub-uses each point's description
 * already claims to teach (construction variants,
 * docs/superpowers/specs/2026-08-08-construction-variants-design.md).
 * Collapse-sweep points: es-b1-impersonal-plural (43/50 clozes answered
 * `Dicen`, 49/50 translations `Dicen que…`; also renamed — the old name quoted
 * that exemplar and the name is injected into the generation prompt twice),
 * es-b1-que-vs-cual, es-b2-sino-adversatives, es-b2-comparatives-advanced,
 * es-b2-consecutives-intensity, es-a2-por-para, es-b2-verbs-of-change,
 * es-b1-imperative-negative-pronouns, es-a1-porque-para, es-a1-hay-estar,
 * es-a1-ser-estar-basic, es-a1-quantifiers-muy-mucho, es-a1-coordination-basic.
 * Plus the two sub-inspection points, whose approved rows were read directly
 * because every answer on them IS the marker `se`: es-b1-passive-se (100/100
 * rows passive-or-impersonal se, 94 sharing one locative frame, zero `se
 * le/les`, zero `uno se`) and es-b2-se-middle-accidental (99/99 rows accidental
 * se + dative, zero agentless middle se, zero motion-verb `se de matización`).
 * Also REMOVES the polarity coverageSpec added to
 * es-b1-imperative-negative-pronouns on 2026-07-17. Its four construction
 * variants each hard-code a polarity, so the spec's per-draft "MUST be
 * affirmative/negative" directive and the variant's "MUST use this
 * sub-construction" directive would land in the same user prompt from two
 * seeders that never consult each other, contradicting each other on a large
 * share of drafts. The variants subsume the old floors (~33/17 at target 50 vs
 * floors of 10/8). Only this one point overlapped: of the 41 ES points with a
 * coverageSpec, it is the sole one that also declares constructionVariants.
 * Bump clears target-reached / low-yield suppression so the touched cells
 * re-run under the rotation; at-target cells additionally need demote:pool
 * (see docs/curriculum-authoring.md retrofit section).
 *
 * `2026-08-14`: es-b1-que-vs-cual gains a sixth variant, `cual-ser-noun-phrase`
 * (¿Cuál es tu nombre?), plus the matching description clause, example and
 * common error. The point previously framed cuál as selection-from-a-set only,
 * so the highest-frequency cuál use a B1 learner meets — the datum question,
 * where English says "what" — was undescribed and undeclared. That was
 * harmless while the pool was static, but #631 rotation PINS a cell to the
 * declared variants, and the #647 repass had just freed 21 slots on this point
 * (cloze 50→39, translation 50→40); without this they would have refilled from
 * the five old variants and re-frozen the gap for another cycle.
 *
 * `2026-08-18`: es-b1-reported-speech gains three `constructionVariants` plus
 * the description clause, example, negative example and common error for the
 * present-zone (no-shift) case it never described. The approved prod pool was
 * 96/99 `dijo que` + imperfect, 1/99 reported command with the subjunctive and
 * 0/99 no-shift — the point declared two constructions and had effectively
 * generated one. The no-shift case is stated the way Butt & Benjamin 17.8
 * actually licenses it (the PERFECT reporting verb keeps the present: "Juan ha
 * dicho que viene"), NOT as the English-pedagogy rule that a still-true
 * statement keeps the present — after a preterite Spanish shifts anyway, and
 * "?Juan dijo que viene" is sub-standard. All 50 approved translations also had
 * an already-past English source ("She said that she was tired"), so a literal
 * rendering produced the answer; the variant directives now force the
 * reporting-verb tense that makes the decision live. Bump clears
 * target-reached / low-yield suppression; both cells sit at target, so the
 * retrofit also needs backfill:variant-seeds then demote:pool
 * (see docs/curriculum-authoring.md retrofit section).
 *
 * `2026-08-18` (same date, follow-up — deliberately NOT a version bump):
 * es-b1-reported-speech is RENAMED from "Reported speech (present-to-past)".
 * The retrofit above worked at the generator — the 2026-08-18 run put 51 of 55
 * drafts on the two previously-unrealized variants — but the VALIDATOR reads
 * `grammarPoint.name` (validation-prompts.ts computeValidationPromptVars) and
 * reasoned from the old title, flagging 20 of 20 correct on-variant
 * translations `grammar-point-mismatch`: "the target grammar point is
 * 'Reported speech (present-to-past)', which requires a PAST-tense reporting
 * verb". One note read the new description, acknowledged it licenses the
 * no-shift case, and overruled it on the strength of the title. The new name
 * enumerates all three declared variants so a judge that reasons from the
 * title reaches the same verdict as one that reads the description.
 *
 * No CURRICULUM_VERSION_ES bump: `name` is a runtime `{{grammarPointName}}`
 * substitution, so the change ships with the code deploy (no push-prompts,
 * no VALIDATION_PROMPT_VERSION bump), and both cells approved >= 3 on
 * 2026-08-18 and sit below target — they are requested tonight regardless.
 * A bump would buy nothing here and would re-release the whole ES low-yield
 * backlog for a second night (14 cells, 134 requested, 29 approved on the
 * first). See docs/analysis/generation-run-2026-08-18.md.
 *
 * `2026-08-25`: three ES construction variants gain `appliesTo:
 * [TRANSLATION]`, scoping them out of cloze —
 * `es-b2-complex-conditionals/past-counterfactual-hubiera-result`,
 * `es-b2-clitic-advanced/ello-after-preposition`, and
 * `es-b2-perception-verbs/perception-verb-que-clause`. All three are clean as
 * translations and structurally unrealizable as a cloze, measured on the
 * 2026-08-25 prod run: 2/29, 0/10 and 0/10 approved in cloze against 27/30,
 * 4/8 and 5/11 in translation. The first two lose to a FREE alternant that a
 * blank cannot exclude (`habría + participle` in the result clause; `esto`/
 * `eso` in the prepositional slot), so every draft flags `ambiguous` however
 * the sentence is written. The third fails differently: a cloze puts the
 * `vi que ___` frame in the stem and blanks the embedded verb, testing
 * imperfect-vs-preterite rather than the perception-verb construction.
 * Bump clears target-reached / low-yield suppression so the three cloze cells
 * re-run on the narrowed rotation. Their TARGETS are unchanged: 5 variants x
 * MIN_PER_VARIANT is 20, well under the B2 base of 50, so the variant floor
 * was never the binding constraint here (`resolveCellTargetFor` now counts
 * only applicable variants, which matters for a point with >12 of them, not
 * for these). What changes is that every draft slot now goes to a variant the
 * cell can actually approve.
 *
 * Known consequence, accepted: es-b2-complex-conditionals has
 * `targetOverride: 75` and only ONE variant left in cloze, so that cell will
 * fill 75 rows of `past-counterfactual-standard`. That is a real monotony risk
 * and `audit:collapse` should flag it as a concentration; the alternative —
 * leaving a variant in that cannot be approved — kept the cell permanently
 * short instead. Re-sizing a per-type target needs `targetOverride` to become
 * type-aware, which is deliberately not in this change.
 *
 * NOT scoped, deliberately: `es-b2-subjunctive-negated-opinion/
 * creo-que-indicative-affirmative` approved 0/9 in cloze AND 0/5 in
 * translation. Failing in both types means the variant itself is wrong, not
 * its exercise-type fit, so `appliesTo` is the wrong instrument — it needs a
 * directive rework or removal. RESOLVED 2026-08-26, below: removed.
 *
 * `2026-08-26`: es-b2-subjunctive-negated-opinion DROPS the
 * `creo-que-indicative-affirmative` variant. It asked for the affirmative
 * control half of the contrast — `creo que` + indicative, with no negation
 * anywhere — and every one of its 14 drafts was flagged. The validator's
 * reason was the same each time and it is right: a learner who has never met
 * this grammar point answers such an item correctly by default, so it
 * diagnoses nothing. The affirmative is a useful FOIL inside a minimal pair,
 * which a one-item exercise cannot present.
 *
 * The point's other indicative variant, `no-dudar-que-indicative`, stays and
 * is untouched — it approves 5/5 and 4/4. The difference is the whole lesson:
 * `no dudar que` is NEGATED, so the learner must know the exception to keep
 * the indicative; `creo que` is not negated, so there is nothing to know. The
 * distinction that matters is negation, not mood.
 *
 * The description still names `creo que + indicative` as the contrast, which
 * remains correct — the generator simply no longer drills it alone. Four
 * variants remain, above the >= 2 rotation invariant. No demote:pool needed:
 * all 14 rows were flagged, so nothing entered the approved pool. Bump clears
 * suppression so the cell re-runs on the narrowed rotation.
 *
 * `2026-09-13`: es-b1-collective-agreement GAINS four constructionVariants.
 * It had none, and its prod pool (100 approved rows) realized only the
 * singular half of a two-halved point: the "collective + de + plural noun
 * takes PLURAL agreement" construction its description and examplesPositive
 * both name was at 0/100, while `todo el mundo` held 79/100 of the subject
 * frames. See the block comment on the point for the measurement. The
 * partitive variant is `appliesTo: [TRANSLATION]` — singular agreement is
 * equally correct there, so it is a free alternant no cloze blank can
 * exclude, the `past-counterfactual-hubiera-result` case above.
 *
 * Targets are unchanged: 4 variants x MIN_PER_VARIANT is 16 and 3 x 4 is 12,
 * both far under the B1 cloze/translation base of 50, so the variant floor is
 * not binding and no `admin.test.ts` cell-target allow-list entry is needed.
 * Bump clears the target-reached suppression on two cells sitting at exactly
 * 50/50 — without it neither cell is ever requested again and the fix ships
 * inert. It also re-releases the ES low-yield backlog for one night, the
 * accepted cost noted in the 2026-08-18 entry above.
 *
 * A demote + regenerate repass is still OWED (docs/runbooks/
 * pool-diversity-sweep.md, phases 4-9) and is NOT part of this change:
 * both cells are at target, so there is no headroom for the new variants to
 * fill until old rows are demoted with `--reason pool-hygiene`. Do not demote
 * before this is deployed AND nightly generation is un-paused (#718 paused it
 * 2026-09-06) — freed slots with no generator running just leave the pool
 * short.
 *
 * `2026-09-13a`: es-b1-que-vs-cual DROPS the `adonde-direction` variant, and
 * its description now states that dónde and adónde are both correct with a
 * motion verb. B&B 28.9: adónde is optional there, so the variant had no wrong
 * answer to test. A learner report exposed two defect shapes in its 13
 * approved rows: clozes listing Dónde as a distractor next to a motion verb
 * (two correct options), and translations built on English going-to futures
 * ("Where are you going to buy your winter coat?") that involve no motion,
 * where the evaluator — anchored on the `¿Adónde…?` reference — told the
 * learner "Spanish requires adónde". The description is the evaluator's
 * grounding (GrammarGuidance), so it now says so explicitly.
 *
 * All 13 rows are demoted on prod (6 `quality`, 7 `pool-hygiene`; ids and
 * rollback in docs/analysis/es-que-cual-adonde-demote-2026-09-13.json). Five
 * variants remain, above the >= 2 rotation invariant. Bump clears target-
 * reached suppression so the two cells can refill the freed slots on the
 * narrowed rotation; #724's same-day bump has not reached a generation run
 * yet (generation is paused, #718), so this re-releases nothing extra.
 *
 * `2026-09-13b`: es-b1-nominalizers `article-de-nominalizer` directive
 * rewritten. It quoted `la de mi hermana` as an example while 39% of that
 * variant's approved prod rows already named the sister as owner; it now
 * carries no family-member example and forbids both a family-member owner and
 * reuse of its own examples. See the block comment on the point. Directive
 * text only — variant ids, shares and targets are unchanged, so no relabel or
 * allow-list entry. Both cells sit at target, so the new directive reaches
 * only future refills; no demotion is part of this change (the existing rows
 * are correct Spanish).
 *
 * `2026-10-10`: +3 free-writing topic umbrellas per level. Since #776 one
 * dedup give-up suppresses a free-writing cell (the topic has run out of
 * distinct essay questions), so pool breadth now comes from more topics rather
 * than more questions per topic. The additions favour exam text types the set
 * lacked (messages, invitations, recommendations, formal complaints and cover
 * letters) over further personal-essay themes.
 *
 * `2026-10-15`: verb-model gaps against WordReference's -ar/-er/-ir irregular
 * model tables, closed for intermediate-relevant models only (rare, literary
 * and defective ones — asir, abolir, erguir, yacer, raer, roer, tañer,
 * degollar, mullir, pudrir, delinquir, argüir — stay out on purpose):
 * - es-a1-present-yo-go: valgo, agradezco, ofrezco and the -go compounds
 *   (mantengo, obtengo, propongo); seeds 12 → 18, 1sg floor and
 *   targetOverride 12 → 18.
 * - es-a2-present-irregular-stem-changes: +2 variants (`atypical-diphthong`
 *   for juego/adquiero/huelo, `boot-hiatus-accent` for río/reúno/prohíbo/
 *   aíslo); quepo, elijo/corrijo and venzo added to existing directives;
 *   +9 conjugation seeds.
 * - es-a2-preterite-strong-stems: andar (anduve) and a
 *   `compound-strong-preterite` variant (mantuve, propuso, previno); +5 seeds.
 * - es-a2-preterite-stem-spelling: eligió, corrigió, sonrió, mintió seeds.
 * - es-b1-futuro-simple: valdr-, cabr-, habr- and compound stems.
 * Existing variant ids are unchanged, so labelled rows stay valid. The new
 * variants are inert in cells already at target until slots are freed
 * (generation is also paused, #784).
 *
 * `2026-10-16`: es-a2-preterite-strong-stems `compound-strong-preterite`
 * directive rewritten after its first night. 7 of 8 approved rows used
 * mantener, the first verb the directive listed (the copied-example failure),
 * several with unnatural objects ("obtuve la receta… durante horas"), and two
 * flagged translations admitted the imperfect. The directive now excludes
 * mantener, lists other compounds without leading on one, and requires a
 * natural object plus a bounded past anchor. Directive text only; the id and
 * share are unchanged, so no relabel.
 *
 * `2026-10-18`: +20 vocab umbrellas (vocab expansion): 3 themed topics + 2
 * word-class groups per level; opens 20 new vocab_recall cells.
 *
 * `2026-12-11`: +26 `kind: 'phrases'` umbrellas (one per phrase-topic skeleton slug ×
 * level, A2–B2); opens 26 translation cells for curated collocations.
 *
 * `2026-12-29`: es-a2-tonic-pronouns-prepositions — the "*se le acercó"
 * commonError now covers things only. Butt & Benjamin §14.6.1 rejects the clitic
 * for mere approach to a thing (se acercó a la mesa → se acercó a ella) but
 * attests it colloquially for people (Él se le acercó por la espalda), and the
 * answer evaluator reads commonErrors as authoritative.
 *
 * `2026-12-29b`: es-a1-gender-agreement — "tres botones naranjas" is no longer a
 * commonError. Butt & Benjamin §5.2.4 attests the plural of noun-derived colours
 * (generally avoided, especially in Spain), so the invariable form stays the one
 * taught and the variant directive asks for the plural as an accepted answer.
 * Compound colours (hojas verde oscuro, §5.2.5) are unchanged. Directive text
 * only; the variant id and share are the same, so no relabel.
 */
export const CURRICULUM_VERSION_ES = '2026-12-29b';

type PhraseTopicSpec = Pick<
  GrammarPoint,
  'description' | 'examplesPositive' | 'examplesNegative' | 'commonErrors'
> & { slug: PhraseTopicSlug; level: CefrLevel; scenarioKeys?: readonly string[] };

/** Expands compact specs into `kind: 'phrases'` entries (key and name derived from the skeleton). */
function phraseTopics(specs: readonly PhraseTopicSpec[]): GrammarPoint[] {
  return specs.map(({ slug, level, scenarioKeys, ...content }) => {
    const nameEn = PHRASE_TOPIC_SKELETON.find((t) => t.slug === slug)?.nameEn ?? slug;
    return {
      key: phraseTopicKey(ES, level, slug),
      kind: 'phrases',
      name: `${nameEn} (${level})`,
      cefrLevel: level,
      language: ES,
      ...content,
      phrases: { skeletonSlug: slug, ...(scenarioKeys ? { scenarioKeys } : {}) },
    } as GrammarPoint;
  });
}

const esCurriculum: readonly GrammarPoint[] = [
  // ---------------------------------------------------------------------------
  // A1 (PCIC-aligned; Tasks 2–4)
  // ---------------------------------------------------------------------------
  {
    key: 'es-a1-noun-gender',
    // Measured 2026-08-19: the pool over-tested the EXCEPTIONS (11 rows on el
    // problema / la mano) while the default -o/-a pattern the point is built on
    // had 3, and heteronym pairs, profession feminisation and invariable
    // profession nouns were all 0. Country gender and the generic masculine
    // plural are left out as lexical inventory rather than distinct structures.
    constructionVariants: [
      {
        id: 'masc-o-fem-a-default',
        directive:
          'the default pattern: a noun in -o taking a masculine article and one in -a taking a feminine article (el libro, la mesa, el bolígrafo, la ventana)',
        share: 2,
      },
      {
        id: 'gender-of-e-or-consonant-nouns',
        directive:
          'a noun ending in -e or a consonant, whose gender has to be learned with the article (el coche, la clase, el árbol, la flor)',
      },
      {
        id: 'gender-exceptions-masc-a-fem-o',
        directive:
          'a common exception: a masculine noun in -a (el problema, el día, el mapa) or a feminine noun in -o (la mano, la foto, la moto)',
      },
      {
        id: 'heteronym-pairs',
        directive:
          'a heteronym pair where the masculine and feminine are different words (el padre / la madre, el hombre / la mujer, el yerno / la nuera)',
      },
      {
        id: 'profession-o-a-feminisation',
        directive:
          'a profession noun in -o forming its feminine in -a (el arquitecto / la arquitecta, el enfermero / la enfermera)',
      },
      {
        id: 'invariable-profession-nouns',
        directive:
          'an invariable profession or role noun where only the article marks sex (el/la juez, el/la estudiante, el/la periodista)',
      },
    ],
    kind: 'grammar',
    name: 'Noun gender',
    description:
      'Noun gender: masculine -o / feminine -a, other vowel/consonant endings learned with the article (but -dad/-ción are feminine), common exceptions (el problema, el día, la mano), and heteronym pairs (el padre / la madre). Profession nouns in -o form the feminine in -a (la arquitecta); some stay invariable, with the article marking sex (el/la juez). Countries in unstressed -a are feminine (la España de hoy); others are masculine (todo México).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'El problema es difícil.',
      'Me duele la mano derecha.',
      'El capital de la empresa está en la capital del país.',
      'Dejé el paraguas junto al sacacorchos.',
      'Saqué un siete en el examen.',
    ],
    examplesNegative: ['*La problema es difícil.'],
    commonErrors: [
      'Treating every noun in -a as feminine ("*la problema", "*la día").',
      'Treating every noun in -o as masculine ("*el mano").',
      'Guessing the gender of nouns in -e or a consonant instead of learning it with the article.',
      'Matching an invariable-gender noun to the referent\'s sex ("*un persona simpático" for a man instead of "una persona simpática"; la víctima can be a man).',
      'Using the feminine plural for a mixed-sex group, missing that "mis hermanos" covers brothers and sisters and "los padres" means parents.',
    ],
  },
  {
    key: 'es-a1-noun-plural',
    // Measured 2026-08-19: only the two easy classes appeared (-s after a vowel
    // and -es after a consonant, 6 rows each). Stressed final -s, the
    // invariable unstressed-vowel+s class and the z -> c spelling change were
    // all 0. Loanwords, surnames, noun+noun compounds and stress-shifting
    // plurals are left out as lexical inventory rather than distinct classes.
    constructionVariants: [
      {
        id: 'plural-s-after-vowel',
        directive:
          'a noun ending in an unstressed vowel taking -s (mesa → mesas, libro → libros, coche → coches)',
      },
      {
        id: 'plural-es-after-consonant',
        directive:
          'a noun ending in a consonant taking -es (árbol → árboles, ciudad → ciudades, profesor → profesores)',
      },
      {
        id: 'plural-es-stressed-final-s',
        directive:
          'a noun with a STRESSED final syllable in -s taking -es and losing its written accent (país → países, inglés → ingleses, autobús → autobuses)',
      },
      {
        id: 'plural-invariable-unstressed-vowel-s',
        directive:
          'a noun in an UNSTRESSED vowel + s, invariable in the plural — only the article changes (el lunes / los lunes, la crisis / las crisis, el paraguas / los paraguas)',
      },
      {
        id: 'plural-z-to-c-spelling',
        directive:
          'a noun ending in -z, spelling the plural with c before -es (lápiz → lápices, luz → luces, vez → veces)',
      },
    ],
    kind: 'grammar',
    name: 'Noun plural',
    description:
      'Plural formation: -s after a vowel (mesa → mesas), -es after a consonant (árbol → árboles) including stressed final -s (país → países); stressed -í/-ú take formal -es or, usually, -s (jabalíes; menús); nouns in unstressed vowel + s are invariable (los lunes, las crisis). Foreign loanwords usually add just -s (los anoraks); family surnames are invariable (los Pérez); in noun+noun compounds only the first noun pluralizes (los años luz).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Conozco tres países interesantes.', 'Hay muchas ciudades grandes en España.'],
    examplesNegative: ['*Hay muchas ciudads grandes en España.'],
    commonErrors: [
      'Adding only -s to nouns ending in a consonant instead of -es ("*ciudads" for "ciudades").',
      'Leaving país unchanged in the plural instead of adding -es ("*los país" instead of "los países").',
      'Forgetting to change z to c before adding -es ("*lapizes" instead of "lápices").',
      'Adding -es to nouns already ending in an unstressed vowel + s ("*los luneses", "*las crisises" instead of "los lunes", "las crisis").',
      'Keeping the singular stress in the three stress-shifting plurals ("*los carácteres" instead of "los caracteres"; el régimen → los regímenes, el espécimen → los especímenes).',
    ],
  },
  {
    key: 'es-a1-gender-agreement',
    // Measured 2026-08-19 (`audit:constructions`): 21 of 35 sampled rows were a
    // gentilicio (español/española). Both invariable classes were 0 — the
    // -í gentilicios (marroquí) and the compound/noun-derived colours (naranja,
    // verde oscuro), each of which owns a commonError on this point.
    //
    // Two of the audit's proposed constructions are REJECTED.
    // `postnominal-position` is a property EVERY row of every variant below
    // already realizes — the general construction the specific ones absorb, not
    // a member of the axis. `collective-noun-agreement` (la gente es amable) is
    // singular by construction, so it would collide with the number
    // coverageSpec's "target word form MUST be plural" on a third of its
    // ordinals; it stays in commonErrors instead.
    //
    // The number spec below is KEPT: number is orthogonal to adjective class,
    // which is the case the coexistence rule allows (see
    // `es-b1-imperative-negative-pronouns`). Every directive is deliberately
    // number-neutral so the two MUSTs stay jointly satisfiable. Worth watching
    // in `coverage_outcome` after the repass: three of these five variants are
    // invariable classes, whose plural is unmarked ON THE ADJECTIVE (los coches
    // estándar), so a plural target that can only be read off the noun is the
    // shape that goes unrealizable.
    constructionVariants: [
      {
        id: 'descriptive-adjective-agreement-default',
        directive:
          'a plain descriptive adjective agreeing in gender and number with the noun it follows (un coche rojo, una casa roja, unos zapatos negros, unas sillas nuevas)',
        share: 3,
      },
      {
        id: 'variable-gentilicio-agreement',
        directive:
          'a gentilicio that adds -a in the feminine (español/española, francés/francesa, alemán/alemana): Tengo un amigo español y una amiga española',
        share: 2,
      },
      {
        id: 'invariable-gentilicio-agreement',
        directive:
          'a gentilicio ending in -í or -e that does NOT add -a (marroquí, iraní, israelí, belga, estadounidense): El chico marroquí y la chica marroquí viven aquí',
        share: 2,
      },
      {
        id: 'invariable-compound-colour-adjectives',
        directive:
          'a colour adjective normally kept in one form — a noun-derived colour (naranja, rosa, violeta) or a compound (verde oscuro, azul claro): Llevo una camisa verde oscuro; Compré tres botones naranja. The plurals naranjas, rosas, violetas also occur: after a plural noun, list that plural as an acceptable answer and never offer it as a wrong option',
        share: 2,
      },
      {
        id: 'fully-invariable-adjectives',
        directive:
          'an adjective invariable for both gender and number (estándar, gratis, macho, hembra): el modelo estándar, los coches estándar, las entradas gratis',
      },
    ],
    coverageSpec: {
      axes: [
        // Gender is not a coverage axis, so number is the pinnable half —
        // plural agreement (españoles, marroquíes, invariable-plural traps)
        // was ~10% of the pool (2026-07-17 audit).
        { name: 'number', floors: { singular: 6, plural: 6 } },
      ],
    },
    kind: 'grammar',
    name: 'Noun-adjective agreement',
    description:
      'Agreement of descriptive adjectives with the noun in gender and number, including gentilicios like español/española that add -a versus invariable ones like marroquí, and the normal postnominal position of these adjectives. A few adjectives are invariable for both gender and number (estándar, gratis: los coches estándar, las entradas gratis).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Tengo un amigo español y una amiga española.',
      'El chico marroquí y la chica marroquí viven aquí.',
      'Llevo calcetines rojo claro y una camisa verde oscuro.',
    ],
    examplesNegative: ['*Tengo una amiga español.'],
    commonErrors: [
      'Forgetting to add -a to gentilicios like español, inglés, or alemán in the feminine ("*una amiga español").',
      'Wrongly adding -a to invariable gentilicios ending in -í, such as marroquí ("*una amiga marroquía").',
      'Placing the adjective before the noun by analogy with English word order ("*una española amiga").',
      'Pluralizing compound colour adjectives ("*hojas verdes oscuras" instead of "hojas verde oscuro"). (Noun-derived colours such as naranja, rosa and violeta are best left unchanged, "tres botones naranja", but the plural "tres botones naranjas" also occurs and is not an error.)',
      'Giving a collective noun plural agreement ("*la gente son amables" instead of "la gente es amable").',
    ],
  },
  {
    key: 'es-a1-articles',
    // Measured 2026-08-19 (`audit:constructions`): the article before the
    // subject of gustar took 16 of 33 classified rows and the mandatory
    // contractions al/del — the point's first commonError — had 1.
    //
    // The number spec below is KEPT: number is the axis four of the eight
    // claimed forms live on, and four of the five variants are free to be
    // either. `contraction-al-del` is the exception — al/del contract only the
    // MASCULINE SINGULAR el — so its directive says explicitly where to put a
    // plural if the coverage controller also asks for one on that ordinal.
    // That is the one place these two mechanisms touch, and it is resolved in
    // the directive rather than by dropping either.
    constructionVariants: [
      {
        id: 'definite-article-gender-number',
        directive:
          'a definite article el/la/los/las before a specific noun (La profesora explica la lección a los estudiantes)',
        share: 3,
      },
      {
        id: 'indefinite-article-gender-number',
        directive:
          'an indefinite article un/una/unos/unas introducing a non-specific noun (Tengo una pregunta; Compré unos libros nuevos)',
        share: 2,
      },
      {
        id: 'contraction-al-del',
        directive:
          'a mandatory contraction — al (a + el) or del (de + el), never *a el / *de el (Venimos del mercado y vamos al parque). The contraction exists only in the masculine singular, so if this draft is also asked for a plural target, carry the plural on another noun in the sentence',
        share: 2,
      },
      {
        id: 'gustar-definite-article',
        directive:
          'the definite article before the subject of gustar or a verb like it — encantar, molestar, interesar (Me gusta la música clásica; Nos encantan los deportes)',
        share: 2,
      },
      {
        id: 'hay-no-article',
        directive:
          'impersonal hay followed by a noun with NO article at all (Hay leche en la nevera; Hay sillas libres en la sala)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        // Four of the eight claimed forms are plural (los/las/unos/unas);
        // pool audit 2026-07-17: ~12% plural. Contractions al/del are
        // singular-only, so singular keeps an equal floor.
        { name: 'number', floors: { singular: 6, plural: 6 } },
      ],
    },
    kind: 'grammar',
    name: 'Definite and indefinite articles',
    description:
      'Definite articles el/la/los/las and indefinite un/una/unos/unas; the contractions al and del; the definite article required before a generic noun as the subject of gustar (other determiners also work: me gusta tu casa); and its omission after impersonal hay.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Vamos al cine y volvemos del trabajo a las ocho.', 'Me gusta la música clásica.'],
    examplesNegative: ['*Hay la leche en la nevera.'],
    commonErrors: [
      'Failing to contract de + el and a + el into del and al ("*de el libro" instead of "del libro").',
      'Omitting the article before the subject of gustar ("*Me gusta chocolate" instead of "me gusta el chocolate").',
      'Inserting an article after impersonal hay ("*hay la leche" instead of "hay leche").',
    ],
  },
  {
    key: 'es-a1-demonstratives',
    // Measured 2026-08-19 (`audit:constructions`): 29 of 32 sampled rows were a
    // demonstrative ADJECTIVE before a noun. The pronoun uses — gendered
    // (Prefiero aquella) and neuter (Eso no me parece bien) — had 1 and 2, even
    // though the neuter/gendered confusion is one of the point's commonErrors.
    //
    // The audit's `no-article-with-demonstrative` is REJECTED: "the
    // demonstrative replaces the article" is a property EVERY row of every
    // variant realizes, not a member of the axis — the general construction the
    // specific ones absorb. It stays a commonError.
    // Note this point is `clozeUnsuitable`, so the rotation drives the
    // translation cell only.
    constructionVariants: [
      {
        id: 'demonstrative-adjective-three-distances',
        directive:
          'a demonstrative ADJECTIVE before its noun — este (near the speaker), ese (near the listener) or aquel (distant), with the context making the distance clear (Este libro es mío; Ese coche es muy rápido; Aquella montaña se ve desde aquí)',
        share: 3,
      },
      {
        id: 'demonstrative-pronoun-gendered',
        directive:
          'a GENDERED demonstrative pronoun standing alone in place of a noun already understood, with no noun after it (¿Te gusta esta camisa? Prefiero aquella; Este es mi profesor)',
        share: 2,
      },
      {
        id: 'demonstrative-pronoun-neuter',
        directive:
          'a NEUTER demonstrative pronoun esto/eso/aquello, referring to an idea, a situation or something unidentified — never to a known noun (¿Qué es eso que tienes en la mano?; Eso no me parece bien)',
        share: 2,
      },
      {
        id: 'deictic-adverbs-aqui-ahi-alli',
        directive:
          'the place adverbs aquí / ahí / allí mirroring the same three distances, at least two of them contrasted in one sentence (Aquí construiremos la casa, ahí el garaje y allí la piscina)',
      },
    ],
    kind: 'grammar',
    name: 'Demonstratives',
    description:
      'Demonstrative adjectives/pronouns este/ese/aquel (and neuter esto/eso/aquello) marking near-speaker, near-listener, and distant deixis; demonstratives replace rather than combine with the definite article. The place adverbs aquí/ahí/allí mirror the same three distances.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Este libro es mío.',
      '¿Qué es eso que tienes en la mano?',
      'Aquí construiremos la casa, ahí el garaje y allí la piscina.',
    ],
    examplesNegative: ['*El este libro es mío.'],
    commonErrors: [
      'Combining a demonstrative with the definite article ("*el este libro" instead of "este libro").',
      'Using the neuter esto/eso/aquello to refer to a specific person or noun instead of the gendered form ("*esto es mi profesor" instead of "este es mi profesor").',
      'Treating ese and aquel as fully interchangeable regardless of distance from speaker and listener.',
    ],
    // clozeUnsuitable (2026-07-11b): a paradigm-contrast point — este/ese/aquel all
    // fit a bare blank ("___ hombre es mi jefe"), so the deixis distance the point
    // teaches is exactly the information a single blank cannot pin down without a
    // spatial cue the generator doesn't reliably supply. The 2026-07-10 bump re-ran
    // the cloze cell and it failed again: the 2026-07-11 run approved 0/7 with 6/7
    // flagged ambiguous. Translation gives the deixis for free via this/that/those,
    // so it carries the point (sibling of es-a1-possessives-atonic).
    clozeUnsuitable: true,
  },
  {
    key: 'es-a1-possessives-atonic',
    // Measured 2026-08-19 (`audit:constructions`): 24 of 28 sampled rows were
    // mi/tu/su, 4 were nuestro/vuestro, and the de + pronoun disambiguation of
    // su was 0.
    //
    // This point is the case where MOST of what the audit found missing is
    // already the `person` coverageSpec's job: the possessor paradigm
    // (mi = 1sg, tu = 2sg, su = 3sg, nuestro = 1pl) IS the person axis, and its
    // floors already ask for 5 rows of each on a 20-row cell. Declaring those as
    // variants too would put two contradictory MUSTs in one draft prompt (see
    // `es-b1-imperative-negative-pronouns`), so the variants below are
    // deliberately restricted to the constructions that are ORTHOGONAL to
    // possessor person and that the spec therefore cannot reach.
    //
    // `su-disambiguation-de-pronoun` (la camisa de él) is consequently NOT a
    // variant: de + pronoun only disambiguates the third person, so it pins the
    // axis the spec owns. It stays served by the spec's 3sg ordinals. If it is
    // still absent after the repass, the fix is a targeted seed pool, not a
    // variant that fights the spec.
    // Note this point is `clozeUnsuitable`, so the rotation drives the
    // translation cell only.
    constructionVariants: [
      {
        id: 'possessive-before-single-noun',
        directive:
          'ONE short-form possessive directly before ONE noun, with no article, agreeing in number (and, for nuestro/vuestro, in gender) with the thing possessed (Nuestra casa es grande; ¿Dónde está tu coche?; Mis amigos viven aquí)',
        share: 3,
      },
      {
        id: 'repeated-possessive-two-referents',
        directive:
          'the possessive REPEATED before each of two distinct things, where English uses it once (Llevaba mi chaqueta y mi corbata; Trajo su pasaporte y su billete)',
      },
      {
        id: 'article-not-possessive-body-parts',
        directive:
          'the definite article where English would use a possessive — body parts and clothing, with the person carried by the verb’s pronoun (Me duele la cabeza; Se lavó las manos antes de comer)',
      },
    ],
    coverageSpec: {
      axes: [
        // Possessor-person paradigm mi/tu/su/nuestro; su-ambiguity needs 3sg
        // drilled apart from the mi default, nuestro is the only
        // gender-agreeing form. Partial floors (no 3pl: su covers it).
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5 } },
      ],
    },
    kind: 'grammar',
    name: 'Possessive adjectives (short forms)',
    description:
      'Short-form possessives mi/tu/su/nuestro/vuestro, agreeing in number and, for nuestro/vuestro, gender with the thing possessed; placed before the noun with no article; and the several possible meanings of su/sus, which de + pronoun can clarify or replace (la camisa de él vs. su camisa).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Nuestra casa es grande.', '¿Dónde está tu coche?'],
    examplesNegative: ['*La mi casa es grande.'],
    commonErrors: [
      'Using a possessive where Spanish prefers the definite article, especially with body parts ("*me duele mi cabeza" instead of "me duele la cabeza").',
      'Wrongly making mi/tu/su agree in gender the way nuestro/vuestro do ("*mia hermana" instead of "mi hermana").',
      'Assuming su can only mean "his," missing that it also covers "her," "your" (usted/ustedes), and "their."',
      'Letting one possessive cover two different things as in English ("*mi chaqueta y corbata" instead of "mi chaqueta y mi corbata"; one suffices only for a single referent: mi amigo y compañero).',
    ],
    // clozeUnsuitable (2026-07-11a): a paradigm-contrast point — mi/tu/su/nuestro
    // all fit a bare blank, so a cloze cannot force a single answer without a
    // disambiguating cue the generator does not reliably supply. The 2026-07-10
    // run flagged 10/12 cloze drafts as ambiguous; pool stands at 10 approved /
    // 32 flagged cloze vs 18 approved / 9 flagged translation. Translation gives
    // the possessor for free, so it carries the point.
    clozeUnsuitable: true,
  },
  {
    key: 'es-a1-subject-pronouns',
    // Measured 2026-08-19 (`audit:constructions`): 40 of 40 sampled rows used an
    // EXPLICIT pronoun for emphasis or contrast. The default — omitting it,
    // because the verb ending already marks the subject — was 0, which is the
    // rule this point exists to teach and the source of its first commonError.
    // A learner drilling this cell met the exception forty times and the rule
    // never.
    //
    // Four of the audit's proposals are REJECTED because they pin the axis the
    // `person` coverageSpec below owns: `nosotros-nosotras-gender` (1pl),
    // `tu-vs-usted-register` (2sg/3sg), `no-pronoun-for-things` (3sg/3pl), and
    // `vosotros-vs-ustedes`, which is a dialect choice rather than a
    // construction. Declaring them here would put two contradictory MUSTs in one
    // draft prompt (see `es-b1-imperative-negative-pronouns`); the spec already
    // floors every person at 4 on a 20-row cell.
    constructionVariants: [
      {
        id: 'pronoun-omission-default',
        directive:
          'the DEFAULT: no subject pronoun at all, the verb ending carrying the subject on its own (Hablo español y un poco de inglés; Trabajamos en el mismo edificio). If the exercise needs a blank, blank the conjugated verb, never the absent pronoun',
        share: 3,
      },
      {
        id: 'pronoun-explicit-emphasis-contrast',
        directive:
          'an explicit subject pronoun earning its place through emphasis or an overt contrast between two subjects (Yo estudio biología, pero él estudia física; Tú y yo vamos juntos)',
        share: 3,
      },
      {
        id: 'pronoun-after-ser',
        directive:
          'the pronoun retained after ser, where Spanish keeps it (¿Quién es? — Soy yo; Fueron ellas las que llamaron)',
      },
    ],
    coverageSpec: {
      axes: [
        // The full pronoun set is claimed; contrast/emphasis drafts collapse
        // onto yo-vs-él/ella pairs (pool audit 2026-07-17: only yo and
        // él/ella attested).
        { name: 'person', floors: { '1sg': 4, '2sg': 4, '3sg': 4, '1pl': 4, '3pl': 4 } },
      ],
    },
    kind: 'grammar',
    name: 'Subject pronouns',
    description:
      'Subject pronouns yo, tú, él/ella, usted, nosotros/as, vosotros/as, ellos/ellas, ustedes; normally omitted because the verb ending marks the subject, and used only for emphasis, contrast, or after ser. Vosotros/as is the informal plural in Spain only; Latin America uses ustedes for all plural address.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Hablo español y un poco de inglés.',
      'Yo estudio biología, pero él estudia física.',
      'Nosotros los estudiantes trabajamos mucho.',
      '¿Quién es? — Soy yo.',
      'Tú y yo vamos juntos al cine.',
    ],
    examplesNegative: ['*Yo hablo español y yo vivo en Madrid y yo trabajo mucho.'],
    commonErrors: [
      'Inserting a subject pronoun before every verb by analogy with English ("*yo hablo, yo vivo, yo trabajo" instead of just conjugating the verb).',
      'Omitting the pronoun in a context that needs it for contrast between two different subjects.',
      'Confusing tú and usted register, using tú with strangers or authority figures where usted is expected.',
      'Using él/ella as a subject pronoun for a thing by analogy with English "it" ("*él sopla" for the wind instead of just "sopla"); after a preposition él/ella for things is fine (sin él).',
      'Using nosotros/vosotros for an all-female group instead of the required nosotras/vosotras ("*nosotros tres" said by three women instead of "nosotras tres").',
    ],
  },
  {
    key: 'es-a1-interrogatives',
    // Measured 2026-08-19 (`audit:constructions`): the translation cell was 20
    // of 20 wh-questions and the cloze cell 15 of 19 rows classified as the
    // accent property. The yes/no question — the third thing this point's
    // description names, and its own commonError — was 0 of 39.
    //
    // The audit's `accent-on-question-words` is REJECTED as a variant: every
    // interrogative word in every row carries the accent, so it is a property
    // of the whole point rather than a member of the axis. It rides in the
    // wh-question directive instead.
    constructionVariants: [
      {
        id: 'wh-question-verb-subject',
        directive:
          'a wh-question with qué, quién(es), dónde, cómo or por qué — all written with an accent — and the verb BEFORE the subject (¿Dónde vives tú?; ¿Por qué llegó tarde tu hermano?)',
        share: 3,
      },
      {
        id: 'yes-no-question-intonation-inversion',
        directive:
          'a YES/NO question formed by intonation or by putting the verb first, with no helper verb of any kind (¿Hablas español?; ¿Vive aquí tu familia?)',
        share: 2,
      },
      {
        id: 'cuanto-gender-number-agreement',
        directive:
          'cuánto/cuánta/cuántos/cuántas agreeing in gender and number with the noun it asks about (¿Cuántas manzanas quieres?; ¿Cuánto tiempo tenemos?)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Question words',
    description:
      'Interrogative words qué, quién(es), cuánto/a/os/as, dónde, cómo, and por qué, all written with an accent; verb-subject word order after them; and yes/no questions formed by intonation or inversion, with no helper verb.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['¿Dónde vives?', '¿Cuántas manzanas quieres?'],
    examplesNegative: ['*¿Donde tú vives?'],
    commonErrors: [
      'Forgetting the written accent on question words ("donde" instead of "dónde").',
      'Keeping subject-verb order instead of inverting after a question word ("*¿Dónde tú vives?" instead of "¿Dónde vives?").',
      'Trying to form yes/no questions with a helper verb as in English instead of inversion or rising intonation ("¿Vives aquí?").',
    ],
  },
  {
    key: 'es-a1-present-indicative-regular',
    // Measured 2026-08-19 (`audit:constructions`): 30 of 44 sampled rows were
    // classified as the habitual/general-truth use, and the other two uses this
    // point's description names — the imminent arranged event (Me caso el
    // sábado) and the offer/permission question (¿Escribo yo a los abuelos?) —
    // were 0 of 44 despite one of them owning a commonError.
    //
    // The audit ALSO enumerated the three conjugation classes (-ar / -er / -ir)
    // as constructions. They are REJECTED as the axis, not because the classes
    // do not matter but because a row is simultaneously a class AND a use, so
    // only one of the two can be the single label coverage is measured on
    // (same call as `es-a2-estar-gerundio` in #676). The USE axis is chosen:
    // the classes are still varied by the conjugation cell, which keeps verb
    // seeding (`seedKindFor` routes CONJUGATION to 'verb', not to variants),
    // and every directive below names all three classes so a draft cannot
    // settle on one. If the -er gap survives the repass, it is a seed-pool
    // problem, not a missing variant.
    //
    // The `person` coverageSpec below is KEPT: none of these uses pins a
    // person — the offer/permission question is the closest, and it is natural
    // in 1sg and 1pl alike.
    constructionVariants: [
      {
        id: 'present-for-habitual-actions',
        directive:
          'the present for a habitual action or a general truth, with a marker such as todos los días, siempre, normalmente (Todos los días como fruta y bebo agua). Use a regular -ar, -er or -ir verb, varying the class from draft to draft',
        share: 3,
      },
      {
        id: 'present-for-imminent-arranged-events',
        directive:
          'the present for an imminent or already-arranged event, where English would use a future or a continuous (Me caso el sábado; Mañana abrimos a las nueve; ¡Ya voy!). Use a regular -ar, -er or -ir verb',
        share: 3,
      },
      {
        id: 'present-for-offers-permission',
        directive:
          'the present in a QUESTION that offers or asks permission (¿Escribo yo a los abuelos?; ¿Abrimos la ventana?). Use a regular -ar, -er or -ir verb',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Present indicative (regular verbs)',
    description:
      'Present indicative of regular -ar, -er, and -ir verbs (hablar, comer, vivir) across all six persons; used for habitual actions, general truths, near-future scheduled events, imminent or just-arranged ones (¡Ya voy!, Me caso), and offers or permission questions (¿Nos vamos?, ¿Escribo yo a los abuelos?).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Todos los días como fruta y bebo agua.', 'Mis amigos viven en Madrid y trabajan en un banco.'],
    examplesNegative: ['*Nosotros vivemos en Madrid.'],
    commonErrors: [
      'Using the -ar ending -as on -er verbs, producing "*tú comas" instead of "tú comes".',
      'Confusing the nosotros endings of -er and -ir verbs, producing "*vivemos" instead of "vivimos".',
      'Dropping the second-person -s ending by analogy with the minimal English conjugation, producing "*tú vive" instead of "tú vives".',
      'Using the continuous for an imminent arranged event by English transfer ("*me estoy casando" to announce a wedding plan instead of "me caso").',
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    conjugationSuitable: true,
  },
  {
    key: 'es-a1-present-irregular-core',
    coverageSpec: {
      axes: [
        // Full suppletive paradigms (soy/eres/es…, voy/vas/va…) are the
        // content — the only conjugation-paradigm point that shipped
        // spec-less (2026-07-17 audit). Sum 25 grows the A1 cell to 25,
        // matching es-a1-present-indicative-regular.
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    kind: 'grammar',
    name: 'Present indicative of ser, estar, haber, and ir',
    description:
      "Present indicative of the four irregular verbs ser (soy, eres, es...), estar (estoy, estás, está...), haber (only as hay 'there is/are'), and ir (voy, vas, va...); focuses on each verb's irregular yo-form and estar's accented endings.",
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Yo soy de Perú, pero ahora estoy en Chile.', '¿Adónde vas? Voy al mercado los sábados.'],
    examplesNegative: ['*Nosotros es de España.'],
    commonErrors: [
      'Conjugating ir as if it were regular, producing "*yo io" instead of the irregular "voy".',
      'Mismatching subject and verb ending in ser, writing "*nosotros es" instead of "nosotros somos".',
      "Treating hay as a normal verb that must agree in number with its following noun, instead of using the invariable form for both singular and plural (\"hay un libro\" / \"hay dos libros\").",
    ],
  },
  {
    key: 'es-a1-present-yo-go',
    kind: 'grammar',
    name: 'Present irregular yo-forms (-go, -zco)',
    description:
      'Verbs with an irregular first-person singular in the present: -go forms hago, pongo, salgo, tengo, vengo, digo, oigo, traigo, valgo, kept by compounds (mantengo, obtengo, propongo), and -zco forms of most vowel + -cer/-cir verbs (conozco, agradezco, conduzco; but venzo, cuezo); the other persons follow the regular or stem-changing pattern (hago / haces, tengo / tienes).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Hago los deberes por la tarde.',
      'Salgo de casa a las ocho y vengo en autobús.',
      'Conozco muy bien esta ciudad.',
    ],
    examplesNegative: ['*Yo haco los deberes por la tarde.', '*No conozo esta ciudad.'],
    commonErrors: [
      'Regularizing the yo-form, producing "*haco", "*pono", or "*salo" instead of "hago", "pongo", and "salgo".',
      'Missing the -zco of -cer/-cir verbs, producing "*conoco" or "*conozo" instead of "conozco".',
      'Regularizing a compound of a -go verb, producing "*mantieno" or "*propono" instead of "mantengo" and "propongo".',
      'Spreading the irregular yo-form into other persons, producing "*tú digas" or "*él pongue" instead of "tú dices" and "él pone".',
    ],
    prerequisiteKeys: ['es-a1-present-indicative-regular'],
    coverageSpec: {
      // 1sg ONLY: for pure -go/-zco verbs the irregularity lives entirely in the
      // yo-form; 3sg/3pl are regular (hace, conoce) and don't exercise the point,
      // so the 2026-07-09 run approved 0/13 non-1sg conjugation drafts. Contrast
      // with the other persons is carried by this point's cloze/translation cells.
      axes: [{ name: 'person', floors: { '1sg': 18 } }],
    },
    // Closed target-verb set: the conjugation generator drew random verbs from the
    // frequency band and picked off-target ones (e.g. valer, or regular 3sg forms),
    // so 18/20 drafts were rejected on 2026-07-09. This curated list replaces the
    // band (see buildSeedWords). targetOverride sizes the point to the list so no
    // conjugation ordinal is left unseeded (point-wide: also caps cloze/translation).
    //
    // 2026-10-15: valer, agradecer, ofrecer and the -go compounds mantener,
    // obtener, proponer added (the WordReference -er/-ir model gaps). valer was
    // off-target in 2026-07-09 only because the description never named valgo;
    // it does now. The 1sg floor and targetOverride grow with the list (12 → 18).
    conjugationSeedWords: [
      'tener', 'hacer', 'poner', 'salir', 'venir', 'decir',
      'traer', 'oír', 'conocer', 'caer', 'parecer', 'conducir',
      'valer', 'agradecer', 'ofrecer', 'mantener', 'obtener', 'proponer',
    ],
    targetOverride: 18,
    conjugationSuitable: true,
  },
  {
    key: 'es-a1-ser-estar-basic',
    kind: 'grammar',
    name: 'Ser and estar (basic contrast)',
    description:
      'Basic ser/estar contrast: ser for identity, profession, nationality or origin (soy de Colombia), material with de (la mesa es de madera), and clock time; estar for the location of people and things (but events take ser: la fiesta es en mi casa) and for physical or emotional condition, including bien/mal; ser + adjectives of inherent nature vs. estar + adjectives of temporary state.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Soy profesora y soy de Colombia.',
      'Mi hermano está en el hospital porque está enfermo.',
      'La mesa es de madera.',
    ],
    examplesNegative: ['*Mi hermano es en el hospital.'],
    commonErrors: [
      'Using ser for the location of a person, object or place instead of estar, e.g. "*el banco es cerca de mi casa" instead of "el banco está cerca de mi casa".',
      'Using estar for identity or profession, e.g. "*yo estoy profesor" instead of "yo soy profesor".',
      'Answering "¿Cómo estás?" with the wrong copula, saying "*soy bien" instead of "estoy bien".',
    ],
    // Butt & Benjamin 33.2.1 (ser for identity, profession, nationality),
    // 33.2.4 (ser de for origin and material), 33.2.2 (ser + adjectives of
    // inherent nature), 33.3.2 (estar for location), 33.3.1 + 33.3.5 (estar
    // for states, including estar bien/mal).
    // Uniform shares: the point is the ser/estar contrast itself, and this is
    // an A1 cell (target 20) where a share-3 member would drop the rest to
    // ~2.9 approved each, below MIN_PER_VARIANT.
    // Clock time with ser is in the description but is NOT rotated here — it
    // has its own point, es-a1-telling-time, with its own cells and coverage
    // spec, and duplicating it would cost a fifth of this pool. See the report.
    constructionVariants: [
      {
        id: 'ser-identity-profession-origin',
        directive:
          'ser saying who or what someone is — name, profession, nationality, or origin with de (Soy profesora y soy de Colombia)',
      },
      {
        id: 'ser-inherent-adjective',
        directive:
          'ser + an adjective naming inherent character or a defining quality (Mi hermana es muy simpática; El examen es difícil)',
      },
      {
        id: 'ser-material-de',
        directive:
          'ser de + a material, saying what something is made of (La mesa es de madera)',
      },
      {
        id: 'estar-location',
        directive:
          'estar giving the physical location of a person or thing (Mi hermano está en el hospital; El libro está en la mesa)',
      },
      {
        id: 'estar-condition',
        directive:
          'estar + an adjective or bien/mal naming a temporary physical or emotional condition (Está enfermo; Hoy estoy muy bien)',
      },
    ],
  },
  {
    key: 'es-a1-hay-estar',
    kind: 'grammar',
    name: 'Hay vs. estar',
    description:
      'Existential hay (invariable, only third person, no article) for indefinite or unspecified things vs. estar for a definite item already identified by an article, possessive, or demonstrative: hay un libro en la mesa vs. el libro está en la mesa. Abstract nouns like problema or accidente take only hay, while locatable people and things can take estar even when indefinite.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Hay un banco en esta calle.',
      'El banco está al lado de la farmacia.',
      'Hay un problema con la reserva.',
    ],
    examplesNegative: ['*Hay el banco en esta calle.'],
    commonErrors: [
      'Using hay with a definite article, demonstrative, or possessive, e.g. "*hay el banco" instead of "está el banco" or simply "hay un banco".',
      'Using estar for an indefinite noun that has not been mentioned before, e.g. "*está una farmacia cerca" instead of "hay una farmacia cerca".',
      'Trying to pluralize hay to agree with a plural noun, e.g. "*han dos bancos" instead of the invariable "hay dos bancos".',
    ],
    // Butt & Benjamin 34.2.1 (hay: invariable, third person only), 34.3.1
    // (a definite article, possessive or demonstrative normally requires
    // estar), 34.3.2 (abstract, non-locatable nouns like problema/accidente
    // take only hay, while mobile things and people can take estar), 34.3.3
    // (bare partitive nouns and numerals take only hay).
    // Uniform shares — a two-way contrast point on an A1 cell (target 20),
    // where a share-3 member would starve the rest below MIN_PER_VARIANT.
    constructionVariants: [
      {
        id: 'hay-indefinite-existential',
        directive:
          'hay introducing something not yet mentioned, with an indefinite article (Hay un banco en esta calle)',
      },
      {
        id: 'hay-bare-noun-or-number',
        directive:
          'invariable hay with NO article — a bare mass noun or a numeral, never pluralized (Hay leche en la nevera; Hay dos bancos aquí)',
      },
      {
        id: 'hay-abstract-noun',
        directive:
          'hay with an abstract, non-locatable noun such as problema, ruido or accidente, where estar is impossible (Hay un problema con la reserva)',
      },
      {
        id: 'estar-definite-location',
        directive:
          'estar locating a thing already identified by a definite article, possessive or demonstrative (El banco está al lado de la farmacia; Mis llaves están en la mesa)',
      },
      {
        id: 'estar-indefinite-locatable',
        directive:
          'estar with an indefinite but movable person or thing whose existence is taken for granted (Dos policías están en la puerta esperándote)',
      },
    ],
  },
  {
    key: 'es-a1-gustar-basic',
    coverageSpec: {
      axes: [
        // gusta vs gustan agreement with the thing liked is the core form
        // contrast; person guarantees the te half (pool audit 2026-07-17:
        // te entirely absent — every row "me gusta(n)").
        { name: 'number', floors: { singular: 8, plural: 8 } },
        { name: 'person', floors: { '1sg': 8, '2sg': 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Gustar-type verbs',
    description:
      'Basic likes and dislikes with gustar: me/te gusta + singular noun or infinitive, me/te gustan + plural noun. The thing liked is the grammatical subject and, as a generic noun, takes the definite article (Me gusta la paella); a possessive or demonstrative also works (Me gusta tu casa).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Me gusta el café por la mañana.', 'Te gusta el café por la mañana.'],
    examplesNegative: ['*Me gustan bailar.'],
    commonErrors: [
      'Treating gustar like a regular subject-verb construction, e.g. "*yo gusto el café" instead of "me gusta el café", forgetting that the person who likes something is the indirect object, not the subject.',
      'Failing to make gustar agree with a plural subject noun, saying "*me gusta los libros" instead of "me gustan los libros".',
      'Wrongly pluralizing gustar before an infinitive subject, saying "*me gustan bailar" instead of the invariable singular "me gusta bailar".',
    ],
  },
  {
    key: 'es-a1-querer-poder-infinitive',
    // Measured 2026-08-19 (`audit:constructions`): 38 of 38 sampled rows were
    // querer/poder + infinitive. The other two constructions the description
    // names — the infinitive as subject taking masculine singular agreement,
    // and creer que + indicative, each with its own commonError — were 0 of 38.
    constructionVariants: [
      {
        id: 'querer-poder-infinitive',
        directive:
          'querer or poder followed directly by an infinitive with no linking preposition (Quiero aprender español este año; ¿Puedes ayudarme un momento?)',
        share: 3,
      },
      {
        id: 'infinitive-as-subject-masc-sg-adjective',
        directive:
          'an infinitive (or a clause) as the subject, with the predicate adjective in the masculine singular regardless of what the sentence is about (Viajar solo es caro; Es absurdo hacerlo así)',
        share: 2,
      },
      {
        id: 'creer-que-indicative',
        directive:
          'creer que + INDICATIVE to state a belief, never the subjunctive (Creo que puedes hacerlo sin problema; Creemos que es verdad)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Querer and poder with the infinitive',
    description:
      'Querer and poder followed directly by an infinitive with no linking preposition (quiero viajar, puedo ayudarte); masculine singular agreement for adjectives referring to an infinitive, a clause, or no specific noun (viajar es caro, es absurdo hacerlo); and creer que + indicative to state a belief.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Quiero aprender español este año.', 'Creo que puedes hacerlo sin problema.'],
    examplesNegative: ['*Quiero a viajar a México.'],
    commonErrors: [
      'Inserting an unnecessary preposition between querer/poder and the infinitive, e.g. "*quiero a viajar" instead of "quiero viajar", by analogy with verbs like ir a or aprender a.',
      'Using the gerund instead of the infinitive as a subject, e.g. "*viajando es caro" instead of "viajar es caro".',
      'Following creer que with the subjunctive by analogy with expressions of doubt, e.g. "*creo que sea verdad" instead of the indicative "creo que es verdad".',
    ],
  },
  {
    key: 'es-a1-numbers-ordinals',
    kind: 'grammar',
    name: 'Cardinal and ordinal numbers',
    description:
      'Cardinal numbers, including gender agreement of uno and -cientos with the counted noun (doscientas mujeres, veintiún libros); and ordinal numbers primero to décimo, which agree in gender/number and shorten before a masculine singular noun. Above décimo, everyday usage prefers cardinals (el siglo veinte). Nouns identified by a number take the article (el piso 38, la página 5).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Necesito doscientas sillas para la fiesta.',
      'Vivo en el tercer piso.',
      'Salimos el veinticinco de febrero.',
      'Mi hermano tiene quince años.',
      'El cuarenta por ciento de los alumnos estudia inglés.',
      'Compré una docena de huevos.',
    ],
    examplesNegative: ['*Necesito doscientos sillas para la fiesta.'],
    commonErrors: [
      'Leaving -cientos in the masculine regardless of the noun\'s gender, e.g. "*doscientos mujeres" instead of "doscientas mujeres".',
      'Forgetting to drop the final -o of primero/tercero before a masculine singular noun, e.g. "*el primero piso" instead of "el primer piso".',
      'Using uno instead of the shortened un before a masculine noun in compound numbers, e.g. "*veintiuno libros" instead of "veintiún libros".',
      'Dropping de after millón/millones, e.g. "*dos millones turistas" instead of "dos millones de turistas" (but "un millón doscientos mil euros" with no de).',
      'Copying the English cardinal-ordinal order, e.g. "*los primeros tres párrafos" instead of "los tres primeros párrafos".',
    ],
    selfRevealingElicitation: 'digit-form',
    elicitationSeedValues: [
      'primer', 'primera', 'segundo', 'segunda', 'tercer', 'tercera',
      'cuarto', 'cuarta', 'quinto', 'sexta', 'séptimo', 'octava',
      'noveno', 'décima',
      'veintiún', 'veintiuna', 'treinta y un', 'cuarenta y una',
      'doscientos', 'doscientas', 'trescientas', 'cuatrocientos',
      'quinientas', 'seiscientos', 'setecientas', 'ochocientos',
      'novecientas', 'ciento un',
    ],
  },
  {
    key: 'es-a1-quantifiers-muy-mucho',
    kind: 'grammar',
    name: 'Quantifiers and muy vs. mucho',
    description:
      'Quantifiers mucho, poco, and bastante used as adjectives agreeing with the noun they quantify (mucha gente, pocos días); muy as the invariable adverb before adjectives and adverbs, contrasted with mucho used after a verb.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Tengo mucha hambre y poco tiempo.', 'Este libro es muy interesante y me gusta mucho.'],
    examplesNegative: ['*Este libro es mucho interesante.'],
    commonErrors: [
      'Using mucho instead of muy before an adjective or adverb, e.g. "*mucho interesante" instead of "muy interesante".',
      'Leaving mucho/poco unagreed with a feminine or plural noun, e.g. "*mucho gente" instead of "mucha gente".',
      'Using muy before a verb instead of mucho, e.g. "*me gusta muy" instead of "me gusta mucho".',
    ],
    // Butt & Benjamin 10.12 (mucho/poco: marked for gender and number as
    // adjectives, invariable as adverbs after a verb) and 35.4.2 (muy as the
    // reduced form of mucho used before adjectives and adverbs, never alone
    // and never before a verb).
    // Only three variants: muy + adjective and muy + adverb are ONE
    // construction (a degree adverb over a gradable word), so splitting them
    // would be lexical variation dressed up as a construction. Uniform shares
    // — all three are comparably frequent, and this point exists to hold them
    // apart, so weighting one to 3 would recreate the collapse being fixed.
    //
    // Each directive carries an explicit EXCLUSION of its siblings. Unique to
    // this point among the variant-bearing set, because its three constructions
    // are natural collocates of one another in a single English sentence, so
    // the generic "use exactly this sub-construction; do not substitute
    // another" forbids swapping one for another but not stacking two. Measured
    // on prod 2026-08-14: the translation cell had 18 of 20 rows realizing two
    // variants at once and 15 of 20 on ONE frame — "[X] is very [ADJ] and I
    // like it a lot" — which the collapse audit flagged as stem monotony
    // ("very" at 95%) and which left the rotation unable to label, and so
    // unable to measure, 90% of the cell. Sibling cells with contrast pairs
    // that do not co-occur (por/para, que/cuál) label at ~90% under the generic
    // wording, so this is a point-level fix, not a prompt-level one.
    constructionVariants: [
      {
        id: 'quantifier-agreeing-with-noun',
        directive:
          'mucho, poco or bastante used as an adjective before a noun, agreeing with it in gender and number (Tengo mucha hambre; Quedan pocos días). The sentence must realize ONLY this construction: no muy anywhere, and no post-verbal mucho (in particular no "…and I like it a lot" clause)',
      },
      {
        id: 'muy-intensifier',
        directive:
          'invariable muy immediately before an adjective or an adverb (Este libro es muy interesante; Habla muy despacio). The sentence must realize ONLY this construction: no quantifier before a noun, and no post-verbal mucho (in particular no "…and I like it a lot" clause)',
      },
      {
        id: 'mucho-after-verb',
        directive:
          'invariable mucho used adverbially AFTER a verb, where muy is impossible (Me gusta mucho; Trabaja mucho). The sentence must realize ONLY this construction: no muy anywhere, and no quantifier before a noun',
      },
    ],
  },
  {
    key: 'es-a1-negation-tampoco',
    // Measured 2026-08-19 (`audit:constructions`): 18 of 18 sampled rows were
    // tampoco. Every other construction this description names — including
    // pre-verb `no`, the point's own foundation — sat at 0.
    constructionVariants: [
      {
        id: 'pre-verb-negation-no',
        directive:
          'plain sentence negation with no placed before the conjugated verb and any object or reflexive pronouns attached to it (No hablo francés; Mi hermano no trabaja aquí; No lo sé)',
        share: 2,
      },
      {
        id: 'si-no-short-answers',
        directive:
          'a yes/no question answered with a short Sí or No, optionally followed by a short clause (¿Hablas español? — Sí, un poco; ¿Vienes? — No, hoy no)',
      },
      {
        id: 'tambien-agreement-affirmative',
        directive:
          'también agreeing with a preceding AFFIRMATIVE statement (Yo estudio francés. — Yo también; A mí también me gusta)',
      },
      {
        id: 'tampoco-agreement-negative',
        directive:
          'tampoco agreeing with a preceding NEGATIVE statement (No me gusta el café. — A mí tampoco; Yo tampoco lo sabía)',
      },
      {
        id: 'confirmation-tag-no',
        directive:
          'a statement closed by the confirmation tag ¿no? (Usted habla inglés, ¿no?; Vienes mañana, ¿no?)',
      },
      {
        id: 'ya-no-no-longer',
        directive:
          "ya no for 'no longer' — something that used to be true and has stopped (Ya no vivo aquí; Ya no fuma)",
      },
    ],
    coverageSpec: {
      axes: [
        // For a point named "negation" generation goes ~all-negative (pool
        // audit 2026-07-17: 38/2) — the también (affirmative-agreement) half
        // needs the explicit floor.
        { name: 'polarity', floors: { affirmative: 6, negative: 12 } },
      ],
    },
    kind: 'grammar',
    name: 'Negation with no, sí/no answers, and también/tampoco',
    description:
      'Sentence negation with no placed before the verb and any object pronouns (No lo tengo; No me gusta); sí/no as short answers to yes/no questions; and the también/tampoco pair for agreeing with a preceding affirmative (también) or negative (tampoco) statement. The tag ¿no? seeks confirmation (Usted habla inglés, ¿no?), and ya no expresses "no longer" (Ya no vivo aquí).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'No tengo hermanos.',
      'Me gusta el café, y a Marta también.',
      'No bebo alcohol, y mi hermano tampoco.',
      'Usted habla inglés, ¿no?',
      'Ya no vivimos aquí.',
    ],
    examplesNegative: ['*Tampoco no tengo coche.'],
    commonErrors: [
      'Using también instead of tampoco to agree with a negative statement, e.g. "*no tengo hermanos, y él también" instead of "y él tampoco".',
      'Producing a double preceding negative by combining tampoco with no, e.g. "*tampoco no tengo coche" instead of "tampoco tengo coche" or "no tengo coche tampoco".',
      'Answering a negative question with just "no" and dropping the second no before the verb, e.g. answering "¿no tienes coche?" with "No, tengo" instead of "No, no tengo".',
      'Placing no between an object pronoun and the verb, e.g. "*me no gusta" or "*lo no sé" instead of "no me gusta" or "no lo sé".',
    ],
  },
  {
    key: 'es-a1-relative-que-basic',
    kind: 'grammar',
    name: 'Relative clauses with que (restrictive)',
    description:
      'Restrictive relative clauses with the invariable pronoun que, used to identify a noun as the clause subject or direct object, with the relativized verb in the present indicative; que is obligatory and can never be omitted the way English "that/which" often is.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['El chico que vive aquí es mi primo.', 'El libro que leo es muy interesante.'],
    examplesNegative: ['*El libro leo es muy interesante.'],
    commonErrors: [
      'Omitting que when it functions as a direct object, by analogy with English relative-pronoun deletion, e.g. "*el libro leo" instead of "el libro que leo".',
      'Treating que as if it changes form to agree with the antecedent\'s gender or number, when it is actually invariable (el/la que "the one who/that" is a separate, correct structure).',
      'Separating the antecedent from its que-clause, e.g. "*el chico es simpático que vive aquí" instead of keeping them together: "el chico que vive aquí es simpático".',
    ],
  },
  {
    key: 'es-a1-noun-modifiers-de',
    // Measured 2026-08-19 (`audit:constructions`): 10 of 18 sampled rows were the
    // de-compound noun. Attribute de for price, age or measurement — a whole
    // sentence of the description — was 0 of 18.
    constructionVariants: [
      {
        id: 'de-compound-noun',
        directive:
          'a de-compound naming a type or category, with NO article after de (Tengo un libro de español; una tarjeta de crédito)',
        share: 3,
      },
      {
        id: 'de-possessive-del-contraction',
        directive:
          'possessive de before a masculine singular article, where de + el contracts to del (La página del libro está rota; el coche del vecino)',
        share: 2,
      },
      {
        id: 'de-attribute-price-age-measurement',
        directive:
          'attribute de giving a price, an age or a measurement (Es un coche de diez mil euros; Es un hombre de cuarenta años; una mesa de dos metros)',
        share: 2,
      },
      {
        id: 'con-permanent-feature-contents',
        directive:
          'con after a noun for a permanent feature or for contents (Vivo en una casa con jardín; Trae una cesta con pan)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Noun modifiers with de and con',
    description:
      'Noun-modifying de: compound nouns without an article (el libro de español), possessive de contracted with the article (la página del libro), and con describing a permanent feature or contents (una casa con jardín, una cesta con pan). Attribute de also gives price, age, and measurement (un coche de diez mil dólares, un hombre de cuarenta años, tres metros de largo).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Tengo un libro de español.',
      'La página del libro está rota.',
      'Vivo en una casa con jardín.',
      'Trae una cesta con pan y un vaso con agua.',
    ],
    examplesNegative: ['*La página de el libro está rota.'],
    commonErrors: [
      'Failing to contract de + el to del, e.g. "*la página de el libro" instead of "la página del libro".',
      'Using con instead of de to attach a noun modifier describing what something is made of or its type, e.g. "*un libro con español" instead of "un libro de español".',
      'Inserting an article after de in a compound noun, e.g. "*un libro de el español" instead of "un libro de español".',
      'Joining two nouns with a locative preposition on the English model ("*el libro en la mesa" instead of "el libro que está en la mesa" or "la casa de la colina").',
      'Breaking up a de-compound with an adjective ("*un lápiz barato de memoria" instead of "un lápiz de memoria barato").',
    ],
  },
  {
    key: 'es-a1-coordination-basic',
    kind: 'grammar',
    name: 'Basic coordinators: y, o, pero, ni, unos...otros',
    description:
      'Basic sentence coordinators: y (and) and o (or) linking two items or clauses, pero (but) contrasting two clauses, ni...ni joining two negated elements, and the correlative unos...otros contrasting two parts of a group.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Estudio español y trabajo en un banco.',
      'No como carne ni pescado.',
      'Unos vecinos son simpáticos, otros no.',
      'Quiero salir, pero llueve mucho.',
    ],
    examplesNegative: ['*Como carne ni pescado.'],
    commonErrors: [
      'Using ni to join two items after an affirmative verb without a preceding negative, e.g. "*como carne ni pescado" instead of "no como carne ni pescado".',
      'Using o instead of the correlative unos...otros when contrasting two parts of a group, e.g. "*unos vecinos son simpáticos o no" instead of "unos vecinos son simpáticos, otros no".',
      'Confusing pero with y when the two ideas contrast rather than simply add on, e.g. "*quiero salir y llueve mucho" instead of "quiero salir, pero llueve mucho".',
    ],
    // Butt & Benjamin 37.3 (y), 37.2 (o), 37.1 (pero contrasting without
    // correcting), 27.5.4 (ni … ni, which requires a preceding negative),
    // 10.4.2 + 10.13 (the unos … otros correlative).
    // Uniform shares: y is by far the most frequent coordinator in the
    // language, but it is also the trivially acquired one and the member the
    // pool already over-produces — giving it share 3 would reinforce exactly
    // the collapse this rotation exists to break.
    constructionVariants: [
      {
        id: 'y-additive',
        directive:
          'y linking two clauses or two items that simply add up (Estudio español y trabajo en un banco)',
      },
      {
        id: 'o-alternative',
        directive:
          'o offering a choice between two items or clauses (¿Quieres té o café?; Vamos al cine o nos quedamos en casa)',
      },
      {
        id: 'pero-contrast',
        directive:
          'pero joining two clauses whose content clashes (Quiero salir, pero llueve mucho)',
      },
      {
        id: 'ni-ni-negated',
        directive:
          'ni joining two negated elements after a negative verb, never after an affirmative one (No como carne ni pescado)',
      },
      {
        id: 'unos-otros-correlative',
        directive:
          'the correlative unos … otros contrasting two parts of one group (Unos vecinos son simpáticos, otros no)',
      },
    ],
  },
  {
    key: 'es-a1-porque-para',
    kind: 'grammar',
    name: 'Porque, para + infinitive, and por qué',
    description:
      'Porque (because) introducing a cause with an indicative verb, para + infinitive expressing purpose, and the porque/por qué contrast: porque (one word) states a reason while por qué (two words, stressed qué) asks or reports why.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['No voy a la fiesta porque estoy cansado.', 'Estudio español para viajar a México.', '¿Por qué llegas tarde?'],
    examplesNegative: ['*Estudio español para viajo a México.'],
    commonErrors: [
      'Following para with a conjugated verb instead of the infinitive when the subject stays the same, e.g. "*estudio español para viajo a México" instead of "estudio español para viajar a México".',
      'Using para + infinitive to express a cause instead of a purpose, e.g. "*estoy cansado para trabajar mucho" (intending "because I work a lot") instead of "estoy cansado porque trabajo mucho".',
      'Confusing porque and por qué, e.g. "*no sé porque llegas tarde" instead of "no sé por qué llegas tarde" when reporting the reason for something.',
    ],
    // Butt & Benjamin 37.5.1 (porque + indicative for cause), 38.16.2 +
    // 37.8 (para + infinitive for purpose, same subject), 28.10 (por qué,
    // stressed and written apart, vs. the conjunction porque), 28.4.2 (por qué
    // in indirect questions). Uniform shares: porque is the most frequent of
    // the three in the language, but this is an A1 cell (target 20) and a
    // share-3 member would drop the others to ~3.3 approved each, below
    // MIN_PER_VARIANT — and this point exists precisely to hold the three apart.
    constructionVariants: [
      {
        id: 'porque-cause',
        directive:
          'porque, one word, introducing the cause with an indicative verb (No voy a la fiesta porque estoy cansado)',
      },
      {
        id: 'para-infinitive-purpose',
        directive:
          'para + INFINITIVE stating what an action is for, with the same subject throughout (Estudio español para viajar a México)',
      },
      {
        id: 'por-que-direct-question',
        directive:
          'por qué, two words with a stressed qué, opening a direct question (¿Por qué llegas tarde?)',
      },
      {
        id: 'por-que-indirect-report',
        directive:
          'por qué, still two words, inside a reported/indirect question after a verb like saber or entender (No sé por qué llegas tarde)',
      },
    ],
  },
  {
    key: 'es-a1-prepositions-a-en',
    kind: 'grammar',
    name: 'Prepositions a vs. en',
    description:
      'Static location with en (estoy en casa, el libro está en la mesa) — apart from a few fixed phrases with a (a la derecha, a la vuelta, sentado a la mesa) — contrasted with motion or direction with a after verbs like ir/llegar (voy a Madrid, llegamos a la escuela); and a fixing a clock time (a las ocho).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['Estoy en casa.', 'Voy a Madrid mañana.', 'La clase empieza a las ocho.'],
    examplesNegative: ['*Estoy a casa.', '*Voy en Madrid mañana.'],
    commonErrors: [
      'Using a after estar/vivir + a place instead of en, e.g. "*estoy a casa" instead of "estoy en casa".',
      'Using en for motion or direction instead of a, e.g. "*voy en Madrid" instead of "voy a Madrid".',
      'Omitting a before a clock time, e.g. "*la clase empieza las ocho" instead of "la clase empieza a las ocho".',
    ],
  },

  {
    key: 'es-a1-locative-prepositions',
    // Measured 2026-08-19 (`audit:constructions`): 13 of 19 sampled rows were
    // entre … y. The bare locative adverbs (cenamos fuera, te espero abajo) were
    // 0, as were entre = 'among' and the motion adverbs — and the compound
    // prepositions this point is built on managed 5.
    //
    // `de-el-contraction-del` is narrowed to the masculine-singular case and
    // `compound-locative-prep-de` to everything else, so the two are disjoint:
    // undivided, every del row is also a compound-preposition row and the
    // classifier can only pick one.
    // Note this point is `clozeUnsuitable`, so the rotation drives the
    // translation cell only.
    constructionVariants: [
      {
        id: 'compound-locative-prep-de',
        directive:
          'a compound locative preposition with its linking de — debajo de, encima de, delante de, detrás de, dentro de, fuera de, cerca de, lejos de, al lado de — before a FEMININE or PLURAL noun, so no contraction occurs (El gato duerme debajo de la mesa; Vivo cerca de las oficinas)',
        share: 3,
      },
      {
        id: 'de-el-contraction-del',
        directive:
          'the same compound locatives before a MASCULINE SINGULAR noun, where de + el must contract to del (La farmacia está al lado del supermercado; El perro salió de detrás del coche)',
        share: 2,
      },
      {
        id: 'entre-y-between',
        directive:
          'entre … y locating something between two reference points, with no de after entre (Vivo entre el parque y el río)',
        share: 2,
      },
      {
        id: 'entre-among',
        directive:
          "entre meaning 'among' within a group rather than between two points (Entre mis amigos, nadie fuma)",
      },
      {
        id: 'bare-adverbs-no-de',
        directive:
          'a bare locative adverb that takes NO de at all — fuera, dentro, arriba, abajo (Vamos a cenar fuera esta noche; Te espero abajo)',
        share: 2,
      },
      {
        id: 'motion-adverbs-adentro-afuera-adelante-atras',
        directive:
          'a motion-direction adverb where the static form would be wrong — adentro/afuera, adelante, atrás (Sigue adelante y no mires hacia atrás; Dio un paso atrás)',
      },
    ],
    kind: 'grammar',
    name: 'Locative prepositional phrases',
    description:
      'Static location with compound prepositions debajo de, encima de, delante de, detrás de, dentro de, fuera de, cerca de, lejos de, and al lado de (contracting de + el to del), plus entre ... y (between); normally with estar or hay (El gato está debajo de la mesa). Bare adverbs like fuera, dentro, arriba, abajo need no de (cenamos fuera; te espero abajo); motion uses adentro/afuera, adelante, atrás; entre also means "among" (entre mis amigos).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'El gato duerme debajo de la mesa.',
      'La farmacia está al lado del supermercado.',
      'Vivo cerca de la estación, entre el parque y el río.',
      'Vamos a cenar fuera esta noche.',
      'Sigue adelante y no mires hacia atrás.',
      'Entre mis amigos, nadie fuma.',
    ],
    examplesNegative: ['*El gato duerme debajo la mesa.', '*La farmacia está al lado de el supermercado.'],
    commonErrors: [
      'Dropping the linking de, producing "*debajo la mesa" or "*cerca la estación" instead of "debajo de la mesa" and "cerca de la estación".',
      'Failing to contract de + el after a compound locative, producing "*al lado de el supermercado" instead of "al lado del supermercado".',
      'Adding de after entre, producing "*entre de las dos calles" instead of "entre las dos calles".',
      'Using static detrás/delante where motion needs atrás/adelante ("*dar un paso detrás" instead of "dar un paso atrás").',
    ],
    prerequisiteKeys: ['es-a1-hay-estar'],
    // clozeUnsuitable (2026-07-11a): a paradigm-contrast point — encima/debajo/
    // delante/detrás all fit a bare blank, and blanking only the first word
    // strands the linking "de". The 2026-07-10 run approved 0/16 cloze drafts;
    // pool stands at 4 approved / 28 flagged cloze vs 15 approved / 4 flagged
    // translation. Translation supplies the position for free, so it carries it.
    clozeUnsuitable: true,
  },
  {
    key: 'es-a1-telling-time',
    coverageSpec: {
      axes: [
        // Es la una vs son las tres: a random hour makes the singular frame
        // ~1/12 of drafts, yet both listed commonErrors hinge on the
        // contrast. Plural-weighted floor keeps the natural majority.
        { name: 'number', floors: { singular: 6, plural: 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Telling the time',
    description:
      'Clock time with ser: singular for one o\'clock (Es la una) vs. plural for all other hours (Son las tres), fractions y cuarto / y media / menos veinte, asking ¿Qué hora es?, and scheduling with a + article (La clase es a las ocho). Includes approximations like a eso de las dos.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      '¿Qué hora es? — Son las tres y media.',
      'Es la una menos cuarto.',
      'La clase empieza a las ocho.',
      'Llegaré a eso de las dos.',
    ],
    examplesNegative: ['*Son la una.', '*Es las tres y media.'],
    commonErrors: [
      'Using the plural with one o\'clock ("*son la una" instead of "es la una").',
      'Using the singular for hours after one ("*es las tres" instead of "son las tres").',
      'Using en instead of a to schedule an event ("*la reunión es en las ocho" instead of "la reunión es a las ocho").',
    ],
    prerequisiteKeys: ['es-a1-numbers-ordinals'],
  },

  // ---------------------------------------------------------------------------
  // A2 (PCIC-aligned; Tasks 5–7)
  // ---------------------------------------------------------------------------
  {
    key: 'es-a2-present-irregular-stem-changes',
    // Measured 2026-08-19: the three classic stem changes were present (4/5/6
    // rows) but every irregular yo-form and every orthographic or boot pattern
    // was 0 — the pool taught the vowel alternation and none of the spelling.
    // The nosotros/vosotros exemption is a property of all seven, not a
    // construction of its own, so it stays out of the variant axis.
    //
    // 2026-10-15 (WordReference verb-model gaps): two variants added for boot
    // patterns the pool never reached — the atypical diphthongs (jugar,
    // adquirir, oler → huelo) and the hiatus accent outside -iar/-uar (reír →
    // río, reunir → reúno, prohibir → prohíbo, aislar → aíslo). caber (quepo),
    // elegir/corregir (elijo) and -cer/-cir after a consonant (venzo) extend
    // existing directives; their ids are unchanged, so labelled rows stay valid.
    constructionVariants: [
      {
        id: 'stem-change-e-ie',
        directive:
          'an e→ie stem-changing verb in the present (pensar → pienso; querer → quiere; empezar → empiezan)',
      },
      {
        id: 'stem-change-o-ue',
        directive:
          'an o→ue stem-changing verb in the present (poder → puedo; volver → vuelve; dormir → duermen)',
      },
      {
        id: 'stem-change-e-i',
        directive:
          'an e→i stem-changing -ir verb in the present (pedir → pido; seguir → sigue; repetir → repiten)',
      },
      {
        id: 'irregular-yo-saber-dar',
        directive:
          'the irregular yo-form of saber (sé), dar (doy) or caber (quepo), contrasted with its regular other persons (Yo sé la respuesta pero él no sabe; En el coche no quepo, pero tú sí cabes)',
      },
      {
        id: 'orthographic-yo-ger-gir-guir',
        directive:
          'an orthographic yo-form change before o: -ger/-gir → -jo (coger → cojo; dirigir → dirijo; elegir → elijo and corregir → corrijo, which also change e→i), -guir → -go (seguir → sigo; distinguir → distingo), or -cer/-cir after a consonant → -zo (vencer → venzo; convencer → convenzo; ejercer → ejerzo)',
      },
      {
        id: 'boot-iar-uar-accent',
        directive:
          'an -iar/-uar verb that takes a written accent on the í/ú inside the boot (enviar → envío; actuar → actúo; continuar → continúas) — but not cambiar, which keeps cambio',
      },
      {
        id: 'boot-uir-y-insertion',
        directive:
          'a -uir verb inserting y inside the boot (construir → construyo, construyes, construye, construyen; incluir → incluyo)',
      },
      {
        id: 'atypical-diphthong',
        directive:
          'one of the atypical boot diphthongs: jugar u→ue (juego, juegas), adquirir i→ie (adquiero, adquieren), or oler o→ue spelled with an initial h (huelo, hueles, huele, huelen — but olemos)',
      },
      {
        id: 'boot-hiatus-accent',
        directive:
          'a verb outside the -iar/-uar class whose stressed i/u inside the boot takes a written accent to break the diphthong: reír/sonreír (río, sonríes, ríe), reunir (reúno, reúnen), prohibir (prohíbo, prohíbe), aislar (aíslo) — the nosotros form has no accent (reunimos, prohibimos)',
      },
    ],
    kind: 'grammar',
    name: 'Present indicative — irregular stem changes',
    description:
      'Present boot changes (all persons but nosotros/vosotros): e→ie (pensar), o→ue (poder), e→i (pedir), and jugar/adquirir/oler (juego, adquiero, huelo); the yo-forms sé, doy, quepo; yo spelling changes before o (cojo, elijo, sigo, venzo); a written accent on a stressed í/ú (envío, actúo, río, reúno, prohíbo — but cambio); and y-insertion in -uir verbs (construyo).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Pienso que tienes razón.',
      'Ella puede venir mañana, pero yo no puedo.',
      'Pido un café con leche.',
      'Yo sé cocinar, pero no sé bailar.',
      'Te doy mi número de teléfono.',
      'Te envío las fotos y ellos construyen la casa.',
      'La cocina huele a pan y los niños se ríen.',
      'Los viernes reúno a todo el equipo.',
    ],
    examplesNegative: ['*Ella piensa que nosotros piensamos lo mismo.', '*Yo sabo la respuesta.', '*Te envio las fotos.'],
    commonErrors: [
      'Overapplying the stem change to the nosotros/vosotros forms, producing "*piensamos" instead of "pensamos".',
      'Regularizing an irregular yo-form, producing "*yo sabo" or "*yo do" instead of "sé" and "doy".',
      'Missing the orthographic g→j or gu→g change in the yo-form of -ger/-gir/-guir verbs, producing "*cogo" or "*seguo" instead of "cojo" and "sigo".',
      'Missing the stressed accent or y-insertion inside the boot of -iar/-uar/-uir verbs, producing "*envio", "*actuo", or "*construo" instead of "envío", "actúo", and "construyo".',
      'Dropping the h of oler\'s diphthong or regularizing it, producing "*uelo" or "*olo" instead of "huelo".',
      'Writing the hiatus without its accent, producing "*sonrio", "*reuno", or "*prohibo" instead of "sonrío", "reúno", and "prohíbo".',
    ],
    coverageSpec: {
      // 1pl DROPPED (2026-07-11b): the stem change vanishes in nosotros/vosotros
      // (the "boot" exception — pensamos/podemos/pedimos are regular), so every
      // 1pl draft is definitionally off-target for a point whose whole content is
      // the diphthong. The 2026-07-11 run floored 1pl and approved 0/all of them
      // across cloze/translation/conjugation (grammar-point-mismatch flags).
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '3pl': 5 } },
      ],
    },
    // Curated stem-changing verb pool (2026-07-11b): the conjugation generator drew
    // verbs from the frequency band and picked non-stem-changers — the 2026-07-11
    // run seeded "echar" (fully regular) and "saber"/"tener" (whose only present
    // irregularity is the yo-form / 1pl is regular), so 0/15 conjugation drafts were
    // approved. This closed list REPLACES the band (buildSeedWords, verb path) with
    // genuine e→ie / o→ue / e→i / u→ue verbs that diphthongize in every floored
    // person. yo-only irregulars (saber/dar) and -go verbs (tener/venir/decir) are
    // deliberately excluded — they belong to es-a1-present-yo-go, not here.
    conjugationSeedWords: [
      // e→ie
      'pensar', 'querer', 'entender', 'empezar', 'cerrar', 'preferir', 'perder',
      // o→ue
      'poder', 'volver', 'dormir', 'contar', 'encontrar', 'recordar',
      // e→i
      'pedir', 'seguir',
      // u→ue
      'jugar',
      // 2026-10-15: atypical diphthongs, e→i + g→j, and the hiatus accent —
      // every one changes in all four floored persons (huelo/hueles/huele/
      // huelen, elijo/eliges/elige/eligen, río/ríes/ríe/ríen).
      'adquirir', 'oler', 'elegir', 'corregir', 'reír', 'sonreír', 'reunir', 'prohibir', 'aislar',
    ],
    conjugationSuitable: true,
  },
  {
    key: 'es-a2-preterite-regular',
    kind: 'grammar',
    name: 'Preterite — regular verbs',
    description:
      'Regular pretérito indefinido endings for -ar/-er/-ir verbs to narrate completed actions at a specific past time (ayer, el sábado). The stressed final vowel distinguishes it from the present (hablo / habló).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['Ayer hablé con mi madre.', 'Comimos en el parque el sábado.'],
    examplesNegative: ['*Ayer hablo con mi madre.'],
    commonErrors: [
      'Dropping the written accent that distinguishes preterite from present (hablo / habló).',
      'Mixing -er and -ir endings across persons.',
      'Using the preterite for habitual past actions where the imperfect is required.',
    ],
    prerequisiteKeys: ['es-a1-present-indicative-regular'],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    conjugationSuitable: true,
  },
  {
    key: 'es-a2-preterite-irregular',
    // Measured 2026-08-19 (`audit:constructions`): 18 of 24 sampled rows were
    // tener/hacer/estar. The shared fui/fue paradigm of ser and ir — the second
    // of the three groups the description names — had 1 row, even though both
    // verbs sit in `conjugationSeedWords` below.
    //
    // The `person` coverageSpec is KEPT: these three groups are lexical and
    // orthogonal to person, which is the case the coexistence rule allows.
    constructionVariants: [
      {
        id: 'preterite-tener-hacer-estar',
        directive:
          'the strong-stem preterite of tener (tuve), hacer (hice/hizo) or estar (estuve), with unstressed 1sg/3sg endings (Ayer hice la tarea y tuve que quedarme en casa)',
        share: 3,
      },
      {
        id: 'preterite-ser-ir-fui',
        directive:
          'the shared preterite of ser and ir — fui/fuiste/fue/fuimos/fuisteis/fueron — with the context making clear which verb is meant (Ayer fuimos al museo, y la visita fue muy interesante)',
        share: 3,
      },
      {
        id: 'preterite-ver-dar-accent-free',
        directive:
          'the accent-free monosyllabic preterites of ver (vi/vio) and dar (di/dio), never *vió or *dió (Vi la película y luego le di mi opinión)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Preterite — irregular verbs',
    description:
      'Irregular preterite stems tener (tuve), hacer (hice/hizo), and estar (estuve), which take unstressed first- and third-person singular endings; the shared fui/fuiste/fue forms of ser and ir; and the accent-free preterites vi/vio (ver) and di/dio (dar).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Ayer hice la tarea y tuve que quedarme en casa.',
      'Ayer fuimos al museo, y la visita fue muy interesante.',
      'Vi la película y luego le di mi opinión.',
    ],
    examplesNegative: ['*Ayer yo hací la tarea.'],
    commonErrors: [
      'Regularizing the irregular preterite stems, producing forms like "*hací" or "*tení" instead of "hice" and "tuve".',
      'Adding an unnecessary written accent to the monosyllabic-looking preterites dio and vio ("*dió", "*vió").',
      'Grafting the regular -ió ending onto an irregular stem, producing "*tuvió" or "*hizió" instead of "tuvo" and "hizo".',
    ],
    prerequisiteKeys: ['es-a2-preterite-regular'],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    // Closed target set matching the description: the 2026-07-09 run wandered onto
    // out-of-scope verbs (salir — fully regular; poder/castigar — belong to
    // strong-stems / orthographic points), so 14/40 drafts were rejected for
    // grammar-point mismatch. Curated verbs pin the generator to this point's
    // paradigm; 7 verbs × 5 persons comfortably exceeds the level target (no
    // targetOverride needed). ser/ir both listed (shared fui/fue forms).
    conjugationSeedWords: ['tener', 'hacer', 'estar', 'ser', 'ir', 'ver', 'dar'],
    conjugationSuitable: true,
  },
  {
    key: 'es-a2-preterite-strong-stems',
    // Measured 2026-08-19 (`audit:constructions`): u-stems and j-stems took all
    // 48 sampled rows between them; the i-stems querer (quise) and venir (vine),
    // named in the description alongside them, were 0.
    //
    // The audit's `unstressed-1sg-3sg-endings` is REJECTED as a variant: the
    // unstressed -e/-o ending is a property EVERY strong preterite realizes
    // (pude, puso, vino), so it is the general construction the three stem
    // classes absorb. It stays a commonError, and the directives name the
    // ending where it matters.
    //
    // The `person` coverageSpec below is KEPT — the stem classes are lexical and
    // orthogonal to person, so the two mechanisms do not touch.
    //
    // 2026-10-15 (WordReference verb-model gaps): andar (anduve) joins the
    // u-stems, and a fourth variant covers compounds, which inherit the strong
    // stem of their base verb (mantuve, propuso, deshizo, previno, predijo) —
    // the pool and the drill had never named one.
    constructionVariants: [
      {
        id: 'u-stem-preterite',
        directive:
          'the preterite of a U-stem strong verb — poder (pude), poner (puse), saber (supe), caber (cupe), andar (anduve), estar (estuve), tener (tuve) (No pude dormir anoche; Anduvimos dos horas por el bosque)',
        share: 3,
      },
      {
        id: 'i-stem-preterite',
        directive:
          'the preterite of an I-stem strong verb — querer (quise) or venir (vine) (Mis abuelos vinieron a vernos; No quiso esperar más)',
        share: 3,
      },
      {
        id: 'j-stem-preterite',
        directive:
          'the preterite of a J-stem strong verb — decir (dije), traer (traje), conducir (conduje), traducir (traduje); its third-person plural ends in -eron, never *-ieron (Me lo dijeron ayer; Trajeron un pastel)',
        share: 3,
      },
      {
        id: 'compound-strong-preterite',
        directive:
          'the preterite of a compound that inherits its base verb\'s strong stem, chosen from compounds of poner, hacer, venir, tener or decir — e.g. proponer (propuso), suponer (supuse), deshacer (deshizo), prevenir (previno), detener (detuvieron), contener (contuvo), predecir (predijo) — but NOT mantener, which the pool already over-represents. Pick a compound whose everyday meaning fits the sentence, with an object it naturally takes, and anchor the event to a bounded past moment (ayer, el lunes pasado, en 2019, de repente) so the preterite, not the imperfect, is the only natural tense',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Preterite — strong stems (pude, puse, dije...)',
    description:
      'The remaining strong preterites: u-stems poder (pude), poner (puse), saber (supe), caber (cupe), andar (anduve), i-stems querer (quise) and venir (vine), and j-stems decir (dije), traer (traje), conducir (conduje), plus compounds that keep the stem (mantuve, propuso, previno); all take unstressed -e/-o endings, and j-stems take -eron, not -ieron (dijeron, trajeron).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'No pude dormir anoche.',
      'Mis abuelos vinieron a vernos y trajeron un pastel.',
      'Me lo dijeron ayer por la tarde.',
      'No cupimos todos en el coche.',
    ],
    examplesNegative: ['*No podí dormir anoche.', '*Me lo dijieron ayer.'],
    commonErrors: [
      'Regularizing the strong stem, producing "*podí", "*ponió", or "*vení" instead of "pude", "puso", and "vine".',
      'Using -ieron after a j-stem, producing "*dijieron" or "*trajieron" instead of "dijeron" and "trajeron".',
      'Stressing and accenting the 1sg/3sg endings by analogy with regular preterites, producing "*pudé" or "*vinó" instead of "pude" and "vino".',
      'Regularizing andar or a compound of a strong verb, producing "*andé", "*mantení", or "*proponió" instead of "anduve", "mantuve", and "propuso".',
    ],
    prerequisiteKeys: ['es-a2-preterite-irregular'],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    // Same wandering bug as es-a2-preterite-irregular (40% conjugation approval on
    // 2026-07-09): pin to the strong-stem verbs named in the description so the
    // generator stops drilling regular verbs. 9 verbs × 5 persons exceeds target.
    conjugationSeedWords: [
      'poder', 'poner', 'saber', 'querer', 'venir',
      'decir', 'traer', 'conducir', 'producir',
      // 2026-10-15: andar and the strong-stem compounds.
      'andar', 'mantener', 'obtener', 'proponer', 'prevenir',
    ],
    conjugationSuitable: true,
  },
  {
    // Narrowed 2026-07-11: this point formerly bundled 3rd-person vowel/y changes
    // (3sg/3pl) with yo-form -qué/-gué/-cé spelling changes (1sg). The two have
    // DISJOINT diagnostic persons, but the seed picker assigns person independently
    // of the verb — so a 1sg -car verb kept landing on a 3sg target (buscó, regular)
    // and vice-versa, giving 19% approval. Split: the -qué/-gué/-cé family moved to
    // the new es-a2-preterite-yo-spelling; this point now covers 3rd-person only.
    key: 'es-a2-preterite-stem-spelling',
    kind: 'grammar',
    name: 'Preterite — third-person vowel and y changes',
    description:
      'Third-person preterite changes: e→i / o→u stem-vowel shift in -ir verbs (pidió/pidieron, durmió/durmieron, sintió, siguió, eligió, sonrió) and y between vowels in vowel-stem -er/-ir verbs (leyó/leyeron, oyó, cayó, construyó). Only 3sg/3pl are affected; the other persons are regular.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Pidió un café y se durmió en el sofá.',
      'Leyó la noticia y siguió trabajando.',
      'Prefirieron quedarse y no me creyeron.',
    ],
    examplesNegative: ['*Pedió un café.', '*Se dormió en el sofá.', '*Leió la noticia.'],
    commonErrors: [
      'Keeping the infinitive vowel in the third person, producing "*pedió" or "*dormió" instead of "pidió" and "durmió".',
      'Writing i instead of y between vowels, producing "*leió" or "*oió" instead of "leyó" and "oyó".',
      'Applying the third-person change to other persons, producing "*pidí" or "*durmí" instead of the regular "pedí" and "dormí".',
    ],
    prerequisiteKeys: ['es-a2-preterite-regular'],
    coverageSpec: {
      // 3sg/3pl ONLY — the change surfaces nowhere else; curated verbs are all
      // diagnostic in both, so verb↔person always aligns. targetOverride sizes the
      // point (2 persons) to a bounded pool.
      axes: [{ name: 'person', floors: { '3sg': 8, '3pl': 8 } }],
    },
    conjugationSeedWords: [
      'pedir', 'servir', 'seguir', 'repetir', 'sentir', 'preferir', 'dormir',
      'morir', 'leer', 'creer', 'oír', 'caer', 'construir', 'huir',
      // 2026-10-15: e→i verbs from the WordReference -ir models. reír itself is
      // left out on purpose: its 3sg is written rio since the 2010 Ortografía
      // but rió is still everywhere, so an exact-form drill would be ambiguous.
      // sonrió/sonrieron is unaffected (two syllables either way).
      'elegir', 'corregir', 'sonreír', 'mentir',
    ],
    targetOverride: 16,
    conjugationSuitable: true,
  },
  {
    // Added 2026-07-11 (split from es-a2-preterite-stem-spelling): the yo-form
    // orthographic changes, whose only diagnostic person is 1sg.
    key: 'es-a2-preterite-yo-spelling',
    // Measured 2026-08-19 (`audit:constructions`): 9 of 12 sampled rows were
    // -zar → -cé and 0 were -gar → -gué, even though llegué/pagué is the class
    // this point's first commonError names first.
    //
    // The rare -guar → -güé class (averiguar → averigüé) is deliberately NOT a
    // fourth variant: `targetOverride: 15` wins outright over the variant floor
    // and is tied to the curated `conjugationSeedWords` list below, which
    // contains no -guar verb — and the curriculum invariant requires
    // targetOverride >= 4 × variants, which four variants (16) would break. It
    // stays in the description and in examplesPositive.
    //
    // The 1sg-only `person` coverageSpec is KEPT: the spelling classes are
    // orthogonal to person, and the yo-form restriction is what both mechanisms
    // are about from different directions.
    constructionVariants: [
      {
        id: 'car-que',
        directive:
          'a -car verb in the 1sg preterite, where c → qu keeps the /k/ sound: buscar → busqué, tocar → toqué, explicar → expliqué',
        share: 3,
      },
      {
        id: 'gar-gue',
        directive:
          'a -gar verb in the 1sg preterite, where g → gu keeps the hard /g/: llegar → llegué, pagar → pagué, jugar → jugué',
        share: 3,
      },
      {
        id: 'zar-ce',
        directive:
          'a -zar verb in the 1sg preterite, where z → c before e: empezar → empecé, cruzar → crucé, almorzar → almorcé',
        share: 3,
      },
    ],
    kind: 'grammar',
    name: 'Preterite — yo-form spelling changes (-qué/-gué/-cé)',
    description:
      'First-person singular preterite spelling changes that keep the stem sound: -car→-qué (buscar→busqué, tocar→toqué), -gar→-gué (llegar→llegué, pagar→pagué), -zar→-cé (empezar→empecé, cruzar→crucé). Only the yo-form changes; the other persons are regular (buscó, llegó, empezó). Rare -guar verbs also take a dieresis: averiguar → averigüé.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Ayer llegué tarde y busqué otra ruta.',
      'Empecé el trabajo y toqué el piano.',
      'Pagué la cuenta y crucé la calle.',
      'Averigüé su dirección anoche.',
    ],
    examplesNegative: ['*Ayer llegé tarde.', '*Empezé el trabajo.', '*Buscé la llave.'],
    commonErrors: [
      'Dropping the spelling change and writing the plain stem: "*llegé", "*buscé", or "*empezé" instead of "llegué", "busqué", and "empecé".',
      'Spreading the yo-form change to other persons, producing "*buscó" with qu ("*busqó") or "*empezó" as "*empecó".',
      'Confusing -zar: writing "*empezé" or "*cruzé" instead of "empecé" and "crucé".',
    ],
    prerequisiteKeys: ['es-a2-preterite-regular'],
    coverageSpec: {
      // 1sg ONLY — the orthographic change surfaces only in the yo-form.
      axes: [{ name: 'person', floors: { '1sg': 15 } }],
    },
    conjugationSeedWords: [
      'buscar', 'sacar', 'tocar', 'explicar', 'practicar', 'llegar', 'pagar',
      'jugar', 'entregar', 'apagar', 'empezar', 'cruzar', 'almorzar',
      'organizar', 'realizar',
    ],
    targetOverride: 15,
    conjugationSuitable: true,
  },
  {
    key: 'es-a2-imperfect',
    // Measured 2026-08-19 (`audit:constructions`): the habitual past and the
    // three irregulars took 43 of 48 sampled rows between them. The
    // imperfect/preterite contrast — the choice this tense is actually hard for
    // — appeared once, and the courtesy imperfect never.
    //
    // The `person` coverageSpec below is KEPT: none of these variants pins a
    // person (the courtesy directive deliberately names querer/poder/desear
    // without fixing the speaker), so the two mechanisms stay orthogonal, which
    // is the case the coexistence rule allows.
    constructionVariants: [
      {
        id: 'imperfect-habitual-past',
        directive:
          'the imperfect for a habitual or repeated past action, with a time marker that makes the repetition explicit (De niña siempre cocinaba los domingos; Cada verano íbamos a la playa)',
        share: 3,
      },
      {
        id: 'imperfect-background-description',
        directive:
          'the imperfect for a background state or description — scene, weather, feelings, appearance — rather than an event (El cielo estaba despejado y hacía mucho calor; La casa era pequeña y olía a café)',
        share: 2,
      },
      {
        id: 'imperfect-irregular-ser-ir-ver',
        directive:
          'one of the three irregular imperfects — ser (era), ir (iba), ver (veía) — as the form the learner must produce (Cuando éramos pequeños, íbamos al parque)',
        share: 2,
      },
      {
        id: 'imperfect-preterite-contrast',
        directive:
          'the imperfect and the preterite in the SAME sentence: the imperfect carries the ongoing background, the preterite the single event that interrupts it (Llovía mucho cuando llegamos a casa; Leía tranquilamente y de pronto sonó el teléfono)',
        share: 2,
      },
      {
        id: 'courtesy-imperfect',
        directive:
          'the courtesy imperfect softening a request or a statement, on querer, poder or desear (Buenos días, quería un kilo de tomates; ¿Podía usted repetirlo?)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Imperfect',
    description:
      'Imperfect tense for descriptions, background states, and habitual past actions (cuando era niño, íbamos a la playa cada verano); the three irregular imperfects ser (era), ir (iba), and ver (veía); its contrast with the preterite for a single completed event; and the courtesy imperfect for polite requests (Quería hablar con el director).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Cuando era niño, iba a la playa todos los veranos.',
      'Mientras yo leía, mi hermana veía la televisión.',
      'Llovía mucho cuando llegamos a casa.',
      'Buenos días, quería un kilo de tomates.',
    ],
    examplesNegative: ['*Cuando fui niño, iba a la playa todos los veranos.'],
    commonErrors: [
      'Using the preterite instead of the imperfect for a background description or an ongoing state, e.g. "*cuando fui niño" instead of "cuando era niño".',
      'Regularizing the irregular imperfects, producing "*ia" instead of "iba" or "*veiba" instead of "veía".',
      'Keeping a one-time interrupting event in the imperfect instead of switching to the preterite, e.g. "*mientras leía, mi hermana entraba" when a single entrance is meant.',
    ],
    prerequisiteKeys: ['es-a2-preterite-regular'],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    conjugationSuitable: true,
  },
  {
    key: 'es-a2-preterito-perfecto',
    // Measured 2026-08-19 (`audit:constructions`): 43 of 48 sampled rows were
    // classified as the time-marker use — an ILLUSTRATIVE construction here —
    // and the irregular participles that carry this point's first commonError
    // (hecho, escrito, visto, puesto, roto…) were 0 of 48.
    //
    // Two of the audit's proposals are REJECTED because they name prohibitions
    // rather than constructions: `no-participle-agreement-with-subject` and
    // `no-ellipsis-of-participle` are things a correct draft simply does not do,
    // and its own directives asked for an "error-correction format" these
    // exercise types do not have. The adverb rule survives as its positive
    // form — where the adverb DOES go — instead.
    //
    // The `person` coverageSpec below is KEPT: no variant here pins a person,
    // so the two mechanisms stay orthogonal.
    constructionVariants: [
      {
        id: 'haber-plus-regular-participle',
        directive:
          'haber + a REGULAR past participle in -ado/-ido (He comido demasiado; ¿Has dormido bien?). Do not use hecho, escrito, visto, dicho, puesto, vuelto, abierto, roto or muerto here',
        share: 3,
      },
      {
        id: 'haber-plus-irregular-participle',
        directive:
          'haber + one of the IRREGULAR participles hecho, escrito, visto, dicho, puesto, vuelto, abierto, roto, muerto (Hoy he hecho mucho ejercicio; Todavía no he escrito la carta)',
        share: 3,
      },
      {
        id: 'present-perfect-with-time-markers',
        directive:
          'the perfect anchored by a present-oriented marker — ya, todavía no, hoy, esta mañana, este año (Esta mañana me he levantado a las seis; ¿Ya has llamado a tu madre?)',
        share: 2,
      },
      {
        id: 'adverb-outside-haber-participle',
        directive:
          'an adverb placed OUTSIDE the haber + participle unit, which nothing may split — before haber or after the participle (Siempre he dicho lo mismo; Lo he repetido muchas veces)',
      },
    ],
    kind: 'grammar',
    name: 'Pretérito perfecto',
    description:
      'Present perfect (pretérito perfecto): haber + past participle for actions within a period that includes now; the irregular participles hecho, escrito, visto, dicho, puesto, vuelto, abierto, roto, and muerto; and the time markers ya, todavía no, and hoy that anchor it to the present. In European Spanish any just-now or same-day event takes the perfect (Esta mañana me he levantado a las seis); Latin America mostly uses the preterite (ya llegó).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Hoy he hecho mucho ejercicio.',
      'Todavía no he escrito la carta.',
      '¿Ya has visto la nueva película?',
      'La he visto hace un momento.',
    ],
    examplesNegative: ['*Hoy he escribido la carta.'],
    commonErrors: [
      'Regularizing irregular participles: "*hacido" for "hecho", "*escribido" for "escrito", "*rompido" for "roto", "*ponido" for "puesto", "*volvido" for "vuelto".',
      'Making the past participle agree in gender/number with the subject when used with haber, e.g. "*he hecha la tarea" instead of "he hecho la tarea".',
      'In Peninsular Spanish, using the simple preterite (hice) instead of the perfect when a marker like ya, todavía no, or hoy signals a period that still includes the present (most of Latin America uses the preterite here — ya llegó, hoy hice — and that is correct too).',
      'Inserting an adverb between haber and the participle on the English or French model, producing "*he siempre dicho" instead of "siempre he dicho" or "he dicho siempre" — nothing intervenes, and clitics attach to haber (habértelo dicho).',
      'Deleting the participle in a short answer on the English model, producing "—¿Has probado las fresas? —*Sí, he" instead of "Sí, las he probado" or simply "Sí".',
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
  },
  {
    key: 'es-a2-imperative-affirmative',
    // Measured 2026-08-19 (`audit:constructions`): the cloze pool was 18/24
    // regular tú and the translation pool 11/24 enclitic; the vosotros
    // imperative was 0 of 48 sampled rows across both cells and usted/ustedes
    // 1 of 48 — the two paradigms a learner cannot derive from the tú form.
    //
    // The `person` coverageSpec this point carried (2sg 10 / 3sg 8 / 3pl 8,
    // added 2026-07-17 as the analogue of the collapsed TR imperative in #588)
    // is REMOVED, for the reason spelled out on
    // `es-b1-imperative-negative-pronouns`: three of the six variants below
    // hard-code a person (the eight irregulars are 2sg-only, vosotros is 2pl,
    // usted/ustedes is 3sg/3pl), so the spec's per-ordinal "target grammatical
    // person" MUST and the variant's "MUST use this sub-construction" MUST
    // would arrive in the same user prompt from two seeders that never consult
    // each other. Here the overlap is not incidental — person IS the
    // morphological axis of the affirmative imperative, so it cannot be left to
    // the orthogonal mechanism. The floors were aspirational rather than
    // realized in any case (the spec asked for 16 of 30 rows on 3sg+3pl; the
    // pool held 1 of 48). Shares put usted/ustedes level with regular tú so the
    // formal half keeps the largest single slice the spec was reaching for.
    constructionVariants: [
      {
        id: 'imperative-tu-regular',
        directive:
          'the regular affirmative tú imperative of an -ar/-er/-ir verb, with no pronoun attached (Habla más despacio; Come toda la verdura; Abre la ventana)',
        share: 3,
      },
      {
        id: 'imperative-tu-irregular',
        directive:
          'one of the eight irregular affirmative tú imperatives — di, haz, pon, sal, ten, ven, sé, ve — with no pronoun attached (Pon la mesa antes de cenar; Ten paciencia; Ve al médico mañana)',
        share: 2,
      },
      {
        id: 'imperative-vosotros',
        directive:
          'the vosotros imperative in -ad/-ed/-id, addressing a group informally (Hablad más despacio; Comed toda la fruta; Venid pronto)',
      },
      {
        id: 'imperative-usted-ustedes',
        directive:
          'the usted or ustedes imperative built on the present subjunctive, in a context that makes the formal register clear (Hable con el médico, por favor; Compren los billetes con antelación). Alternate between the singular usted and the plural ustedes',
        share: 3,
      },
      {
        id: 'imperative-enclitic-pronoun',
        directive:
          'an affirmative imperative with one or two pronouns attached to the end of the verb as a suffix, carrying the written accent the addition forces (Cómpralo en la farmacia; Dímelo ahora; Póntelo)',
        share: 2,
      },
      {
        id: 'imperative-pronominal-estar',
        directive:
          'the pronominal imperative of estar with an adjective or adverb complement (Estate quieto un momento; Estense tranquilos)',
      },
    ],
    kind: 'grammar',
    name: 'Affirmative imperative',
    description:
      'Affirmative imperative: regular tú (habla, come, vive) and vosotros (hablad, comed, vivid) forms; the eight irregular tú forms di, haz, pon, sal, ten, ven, sé, ve; usted/ustedes forms built on the present subjunctive; enclitic pronouns (cómpralo, dímelo); and the pronominal imperative of estar (estate quieto, estense tranquilos).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Habla más despacio, por favor.',
      'Ven aquí y ponte el abrigo.',
      'Cómprelo usted en la farmacia.',
      'Estate quieto un momento, por favor.',
    ],
    examplesNegative: ['*Comes más despacio, por favor.'],
    commonErrors: [
      'Adding the indicative -s ending to the tú imperative by analogy with the present tense, producing "*comes" or "*hablas" instead of "come" and "habla".',
      'Regularizing the eight irregular tú imperatives, producing "*dice", "*hace", "*pone", or "*sale" instead of "di", "haz", "pon", and "sal".',
      'Placing the enclitic pronoun before the verb instead of attaching it, producing "*lo compra" instead of "cómpralo".',
    ],
  },
  {
    key: 'es-a2-estar-gerundio',
    // Measured 2026-08-19: all three gerund FORMATION classes were at 0 — the
    // pool never once used leyendo, durmiendo or pidiendo — while the present
    // continuous took 14 rows and enclitic pronouns 0.
    //
    // This point tangles THREE orthogonal axes: gerund form (regular /
    // y-insertion / stem change), the tense of estar (present / past / future),
    // and clitic placement (leyéndolo / lo estoy leyendo). Only one can be the
    // variant axis — a row is simultaneously a point on all three, and
    // non-disjoint variants make the single-label coverage measurement read the
    // general one as absent. Gerund formation is chosen because it is the
    // morphology this point exists to teach and it is where the pool measured
    // 0/0/0; tense and clitic placement are carried in the directives instead.
    constructionVariants: [
      {
        id: 'gerund-regular-formation',
        directive:
          'estar + a REGULAR gerund in -ando/-iendo (Estoy trabajando; Estábamos comiendo). Vary the tense of estar across drafts — present, imperfect, preterite or future',
      },
      {
        id: 'gerund-y-insertion',
        directive:
          'estar + a gerund whose -iendo becomes -yendo after a vowel (leyendo, creyendo, oyendo, construyendo). Vary the tense of estar across drafts',
      },
      {
        id: 'gerund-stem-change',
        directive:
          'estar + a stem-changing gerund from an -ir verb (durmiendo, pidiendo, sirviendo, diciendo, siguiendo). Vary the tense of estar across drafts, and attach the pronoun to the gerund in some drafts (pidiéndolo)',
      },
    ],
    kind: 'grammar',
    name: 'Estar + gerundio',
    description:
      'Gerund formation (-ando/-iendo, with -ir stem changes like durmiendo/pidiendo, plus poder → pudiendo, and y-insertion like leyendo) combined with estar for the present/past continuous; and enclitic pronouns attached to the gerund (leyéndolo / lo estoy leyendo). Estar in other tenses frames a bounded stretch (Estuve hablando dos horas) or progress at a future moment (Mañana a estas horas estaremos volando).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Estoy leyendo un libro muy interesante.',
      'Estábamos durmiendo cuando sonó el teléfono.',
      'Estoy escribiéndola ahora mismo.',
      'Lo estuve buscando un buen rato.',
      'Estás siendo muy amable hoy.',
    ],
    examplesNegative: ['*Estoy leendo un libro.', '*Estoy yendo al trabajo en metro.'],
    commonErrors: [
      'Forgetting the y-insertion in gerunds of -er/-ir verbs whose stem ends in a vowel, producing "*leendo" instead of "leyendo".',
      'Missing the stem change in the gerund of pedir- and dormir-type verbs, producing "*pediendo" or "*dormiendo" instead of "pidiendo" and "durmiendo".',
      'Dropping the written accent when two pronouns are attached to the gerund, producing "*leyendosela" instead of "leyéndosela".',
      'Using the continuous where Spanish rejects it — with ir/venir/poder, for states, or for posture — producing "*estoy yendo", "*está llevando corbata", or "*está sentándose" instead of "voy", "lleva corbata", and "está sentado".',
    ],
  },
  {
    key: 'es-a2-ir-a-future',
    // Measured 2026-08-19 (`audit:constructions`): 48 of 48 sampled rows were
    // ir a + infinitive. The present indicative with a future time marker —
    // the second of the two ways this point's description says Spanish expresses
    // the future — was 0 of 48.
    constructionVariants: [
      {
        id: 'ir-a-infinitive',
        directive:
          'ir a + infinitive for a planned or immediate future, with the a never dropped (Voy a estudiar español este verano; ¿Vas a venir a la fiesta?)',
        share: 3,
      },
      {
        id: 'present-indicative-future-marker',
        directive:
          'the PRESENT indicative carrying a future meaning through an explicit time expression — mañana, esta noche, el lunes — with no ir a at all (Mañana salgo temprano para el aeropuerto; El lunes empiezan las clases)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Ir a + infinitive',
    description:
      'The immediate/planned future with ir a + infinitive (voy a estudiar) and the present indicative marked by a future time expression (mañana salgo temprano) — the two everyday ways Spanish expresses future time without the morphological future tense.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Voy a estudiar español este verano.',
      'Mañana salgo temprano para el aeropuerto.',
      '¿Vas a venir a la fiesta?',
    ],
    examplesNegative: ['*Voy estudiar español este verano.'],
    commonErrors: [
      'Omitting the preposition a between ir and the infinitive, producing "*voy estudiar" instead of "voy a estudiar".',
      'Failing to conjugate ir irregularly before a, producing "*yo io a estudiar" instead of "voy a estudiar".',
      'Reaching for the morphological future (estudiaré) instead of the more natural ir a + infinitive or present-plus-marker in everyday speech.',
    ],
  },
  {
    key: 'es-a2-periphrases-obligation-aspect',
    // Measured 2026-08-19 (`audit:constructions`) and confirmed against all 59
    // approved rows: acabar de took 37 of them (63%), while volver a and
    // recién + participle sat at literally 0, soler at 1 and empezar a at 2.
    //
    // The audit also enumerated a `clitic-shift` construction (verlo / lo +
    // conjugated verb). It is deliberately NOT a variant here: clitic placement
    // is orthogonal to which periphrasis is used, so a "volver a verlo" row
    // realizes both, and non-disjoint variants make the single-label coverage
    // measurement read the general one as absent. It is folded into the
    // directives of the periphrases that can carry it instead, which keeps the
    // variant axis one-per-periphrasis and mutually exclusive.
    //
    // Shares: obligation is the point's headline, so tener que and hay que hold
    // 2 each against 1 for the aspectuals.
    constructionVariants: [
      {
        id: 'tener-que-infinitive',
        directive:
          'tener que + infinitive for a personal obligation, with a specific subject (Tengo que estudiar esta noche; Tienes que llamar al médico)',
        share: 2,
      },
      {
        id: 'hay-que-infinitive',
        directive:
          'hay que + infinitive for an impersonal necessity that applies to people in general, with no specific subject — hay never changes for person, only for tense (Hay que llegar temprano; Había que reservar antes)',
        share: 2,
      },
      {
        id: 'acabar-de-infinitive',
        directive:
          'acabar de + infinitive for something that finished moments ago (Acabo de comer; Acabamos de llegar). The clitic may attach to the infinitive or precede the conjugated verb (acabo de verlo / lo acabo de ver)',
      },
      {
        id: 'empezar-a-infinitive',
        directive:
          'empezar a (or comenzar a) + infinitive for the start of an action (Empecé a trabajar en marzo; Está empezando a llover)',
      },
      {
        id: 'volver-a-infinitive',
        directive:
          'volver a + infinitive for doing something again (Volví a leer el libro; No vuelvas a hacerlo). The clitic may attach to the infinitive or precede the conjugated verb (vuelvo a verlo / lo vuelvo a ver)',
      },
      {
        id: 'soler-infinitive',
        directive:
          'soler + infinitive for a habitual action, in the present or imperfect (Suelo desayunar a las ocho; Solíamos ir a la playa)',
      },
      {
        id: 'recien-participle',
        directive:
          'recién + past participle for something newly done, agreeing with the noun (recién pintado, recién casados, una casa recién construida) — no infinitive in this one',
      },
    ],
    kind: 'grammar',
    name: 'Obligation and aspect periphrases',
    description:
      'Modal and aspectual periphrases tener que (obligation), hay que (impersonal necessity), acabar de (to have just done), empezar a (to begin), volver a (to do again), and soler (habit); the optional clitic shift (verlo / lo + conjugated verb); and recién + participle for "newly/just done" (recién pintado, recién casados).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Tengo que devolvértelo mañana.',
      'Suelo desayunar café con tostadas.',
      'Volvió a llamarme por la tarde.',
      'Acabo de terminar la tarea.',
      'Cuidado: el banco está recién pintado.',
    ],
    examplesNegative: ['*Lo hay que hacer.'],
    commonErrors: [
      'Shifting the clitic before hay que, producing "*lo hay que hacer" instead of the only correct form, "hay que hacerlo".',
      'Confusing volver a + infinitive ("to do again") with volver used literally ("to return"), or acabar de + infinitive ("to have just done") with acabar used literally ("to finish").',
      'Using soler outside the present and imperfect, where it does not occur, instead of rephrasing with normalmente or generalmente.',
    ],
  },
  {
    key: 'es-a2-saber-poder-ability',
    // Measured 2026-08-19 (`audit:constructions`): 24 of 24 sampled rows were
    // saber + infinitive. poder + infinitive — the other half of a contrast the
    // description says English "can" collapses, and the target of two of the
    // three commonErrors — was 0.
    //
    // The audit's `saber-no-preposition` is REJECTED: "takes no preposition" is
    // a property every correct saber row already has, and its directive asked
    // for an error-correction format these exercise types do not have.
    constructionVariants: [
      {
        id: 'saber-infinitive-learned-skill',
        directive:
          'saber + infinitive for a LEARNED skill, with context making the training or long-standing ability clear (Sé nadar desde los cinco años; ¿Sabes tocar la guitarra?)',
        share: 3,
      },
      {
        id: 'poder-infinitive-circumstantial',
        directive:
          'poder + infinitive for a circumstantial possibility, a physical capacity on one occasion, or permission — never a learned skill (Hoy no puedo nadar porque la piscina está cerrada; ¿Puedo abrir la ventana?)',
        share: 3,
      },
      {
        id: 'saber-poder-contrast-one-sentence',
        directive:
          'both verbs in ONE sentence, the contrast carrying the meaning: the skill exists but the occasion does not allow it (Sé nadar, pero hoy no puedo porque la piscina está cerrada)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Saber vs. poder for ability',
    description:
      'Saber + infinitive for a learned skill (Sé nadar, ¿Sabes conducir?) versus poder + infinitive for circumstantial possibility, capacity, or permission (Hoy no puedo nadar, ¿Puedo entrar?); English "can" covers both, so the verb is chosen by meaning, not translation.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Sé nadar, pero hoy no puedo porque la piscina está cerrada.',
      '¿Sabes tocar la guitarra?',
      '¿Puedo abrir la ventana?',
    ],
    examplesNegative: ['*Puedo tocar el piano desde los cinco años.', '*Sé a nadar.'],
    commonErrors: [
      'Using poder for a learned skill, producing "*puedo tocar el piano" for "sé tocar el piano" when general ability rather than a concrete occasion is meant.',
      'Using saber for a one-off possibility or permission, producing "*¿sabes venir mañana?" instead of "¿puedes venir mañana?".',
      'Inserting a preposition or que after saber, producing "*sé a nadar" or "*sé que nadar" instead of "sé nadar".',
    ],
    prerequisiteKeys: ['es-a1-querer-poder-infinitive'],
  },
  {
    key: 'es-a2-direct-object-pronouns',
    // Measured 2026-08-19 (`audit:constructions`): 22 of 24 sampled rows were
    // plain proclisis before a conjugated verb; enclisis on infinitives,
    // gerunds and imperatives, the periphrastic shift and neuter lo were all 0.
    //
    // The audit also enumerated `gender-agreement` and a `usted-register`
    // construction. Neither is a variant here: both are orthogonal to WHERE the
    // clitic sits — "la compré" realizes proclisis and gender agreement at once,
    // and "Doctora, la llamé" realizes proclisis and the usted register at once.
    // Non-disjoint variants make the single-label coverage measurement read the
    // general one as absent, so both are folded into the directives instead and
    // the variant axis stays one-per-placement.
    constructionVariants: [
      {
        id: 'dop-proclisis',
        directive:
          'a direct object pronoun BEFORE a conjugated verb, agreeing in gender and number with the noun it replaces (Lo veo todos los días; Las compré ayer; Doctora, la llamé ayer)',
        share: 2,
      },
      {
        id: 'dop-enclisis-infinitive',
        directive:
          'the pronoun attached to the end of an INFINITIVE (Quiero verlo mañana; Es difícil entenderla)',
      },
      {
        id: 'dop-enclisis-gerund',
        directive:
          'the pronoun attached to the end of a GERUND, with the written accent that keeps the stress (Estoy leyéndolo; Sigue buscándolas)',
      },
      {
        id: 'dop-enclisis-imperative',
        directive:
          'the pronoun attached to a POSITIVE imperative, with the written accent where needed (Cómpralo; Llámala esta tarde). Negative imperatives take proclisis instead (No lo compres)',
      },
      {
        id: 'dop-periphrastic-shift',
        directive:
          'a verb + infinitive periphrasis where the pronoun may sit either side, showing both placements as equivalent (Lo voy a comprar / Voy a comprarlo; Te lo estoy diciendo / Estoy diciéndotelo)',
      },
      {
        id: 'dop-neuter-lo',
        directive:
          'neuter lo replacing a whole idea, clause or predicate rather than a noun (¿Sabes que llegó tarde? — Sí, lo sé; Parece cansado, pero no lo está)',
      },
    ],
    coverageSpec: {
      axes: [
        // lo/la/los/las agree with the replaced noun; gender is not an axis,
        // number is the pinnable half. Prophylactic: the 2026-07-17 audit
        // found ~25% plural (floors met) — the spec guards future churn, no
        // demote was needed.
        { name: 'number', floors: { singular: 8, plural: 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Direct object pronouns',
    description:
      'Direct object pronouns lo/la/los/las (plus neuter lo for ideas/predicates) agree with the noun replaced; proclisis before a conjugated verb (Lo veo) vs. enclisis on infinitives/gerunds/positive imperatives (verlo, cómpralo), and the periphrastic shift (lo voy a comprar / voy a comprarlo). Usted/ustedes take these third-person forms (Doctora, la llamé ayer = I called you).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Compré el libro y lo leí en un día.',
      'Quiero verlo mañana.',
      'Lo quiero ver mañana.',
      'Cómpralo si te gusta.',
      'Doctora, la llamé ayer pero no contestó.',
    ],
    examplesNegative: ['*Compré la revista pero no lo leí.', '*Veolo cada día.'],
    commonErrors: [
      'Attaching the pronoun to a conjugated (finite) verb form instead of placing it before it, producing "*veolo" instead of "lo veo".',
      'Mismatching the pronoun\'s gender with the noun it replaces, e.g. "*no lo leí" for la revista (feminine) instead of "no la leí".',
      'Confusing the neuter lo (referring to a whole idea or clause) with the masculine lo, e.g. hesitating over "¿Sabes que llegó tarde?" "Sí, lo sé", where lo stands for the entire clause, not a masculine noun.',
      'Shifting the clitic where climbing is barred — with hay que, parecer, or verbs of saying/believing — producing "*lo hay que hacer" or "*lo creen saber" instead of "hay que hacerlo" and "creen saberlo".',
    ],
  },
  {
    key: 'es-a2-indirect-object-pronouns-se',
    // Measured 2026-08-19 (`audit:constructions`): clitic doubling took 27 of 47
    // classified rows. The fixed cluster order se > te/os > me/nos > lo/la —
    // whose violation is this point's fourth commonError (*me se cayó) — was 0
    // of 47.
    //
    // The `number` coverageSpec below is KEPT: le→se and les→se both need
    // drilling, no variant here pins a number, and that orthogonality is the
    // case the coexistence rule allows.
    constructionVariants: [
      {
        id: 'clitic-doubling-named-io',
        directive:
          'clitic doubling: le/les together with an explicit a + named indirect object in the same sentence (Le di el libro a Juan; Les expliqué el problema a mis padres)',
        share: 3,
      },
      {
        id: 'io-pronoun-le-les',
        directive:
          'le or les alone as the whole indirect object — no direct-object clitic, no a-phrase (Les expliqué la situación; Le escribí ayer)',
        share: 2,
      },
      {
        id: 'le-to-se-before-3p-do',
        directive:
          'the obligatory le/les → se before a third-person direct-object clitic, giving se lo / se la / se los / se las and never *le lo (Se lo doy a ella; Se las mandé la semana pasada)',
        share: 3,
      },
      {
        id: 'dative-of-possession',
        directive:
          'the dative of possession, where a dative clitic replaces a possessive on a body part or belonging — often with a pronominal verb (romperse, perderse) in an involuntary event, whose se is the verb\'s own, not le → se (Se le rompió el brazo a Carlos; Se me perdieron las llaves; Le robaron la cartera)',
        share: 2,
      },
      {
        id: 'clitic-order-se-first',
        directive:
          'a cluster of at least two clitics in the fixed order se > te/os > me/nos > lo/la/los/las — se always first, never *me se (Se te ha caído la tinta; Se nos olvidó el nombre)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        // le→se and les→se both need drilling. Prophylactic: the 2026-07-17
        // audit found le/les well balanced (floors met) — the spec guards
        // future churn, no demote was needed.
        { name: 'number', floors: { singular: 8, plural: 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Indirect object pronouns and se',
    description:
      'Indirect object pronouns le/les, the obligatory le→se before a third-person direct-object clitic (se lo doy, never *le lo doy), clitic doubling with a named indirect object (le di el libro a Juan), and the dative of possession replacing a possessive adjective (Le robaron la cartera; Se le rompió el brazo); clitics follow the fixed order se > te/os > me/nos > lo/la/los/las (Se te ha caído la tinta).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Le doy el regalo a mi madre.',
      'Se lo doy a ella.',
      'Se le cayó el vaso a Juan.',
      'Se te ha caído la tinta.',
    ],
    examplesNegative: ['*Le lo doy a ella.', '*Les lo dije a mis padres.'],
    commonErrors: [
      'Keeping le/les before a third-person direct-object clitic instead of replacing it with se, producing "*le lo doy" or "*les lo dije" instead of "se lo doy" and "se lo dije".',
      'Confusing le/les (indirect object, gaining or losing) with lo/la/los/las (direct object) when the verb clearly involves someone benefiting or losing something, e.g. treating "le robaron la cartera" as if the person should be lo/la instead of le.',
      'Omitting the doubled le/les when the indirect object is a proper name or definite noun following the verb, producing the less natural "di el regalo a Juan" instead of the usual "le di el regalo a Juan".',
      'Putting me/te before se, producing "*me se cayó el vaso" instead of "se me cayó el vaso" — se always comes first in a clitic cluster.',
    ],
  },
  {
    key: 'es-a2-tonic-pronouns-prepositions',
    // Measured 2026-08-19 (`audit:constructions`): 36 of 47 classified rows were
    // plain mí/ti after a preposition. The exception prepositions (entre tú y
    // yo, según tú) were 1 of 47 despite owning a commonError, and reflexive
    // sí / consigo was 0.
    //
    // The `person` coverageSpec this point carried (1sg 8 / 2sg 8 / 3sg 6) is
    // REMOVED for the reason documented on `es-b1-imperative-negative-pronouns`:
    // mí/ti and conmigo/contigo are 1sg/2sg by definition and sí/consigo is 3sg,
    // so the spec's per-ordinal "target grammatical person" MUST and the
    // variant's "MUST use this sub-construction" MUST would arrive in the same
    // draft prompt from two seeders that never consult each other. Person is
    // not orthogonal here — it IS what distinguishes the tonic forms. The
    // floors are subsumed: at the A2 target of 30 the shares below put ~14 rows
    // on 1sg/2sg forms and ~5.5 on sí/consigo, against a 3sg floor of 6 the pool
    // had realized 0 times.
    constructionVariants: [
      {
        id: 'tonic-mi-ti-after-preposition',
        directive:
          'the tonic form mí or ti after a standard preposition — de, para, sin, por, sobre, ante (Este regalo es para ti; No pueden vivir sin mí)',
        share: 3,
      },
      {
        id: 'conmigo-contigo-fusion',
        directive:
          'the obligatory fusion conmigo / contigo, never *con mí or *con ti (¿Quieres venir conmigo al cine?; Cuentan contigo para el sábado)',
        share: 2,
      },
      {
        id: 'a-mi-a-ti-reduplication-contrast',
        directive:
          'a mí / a ti as a contrastive reduplicant standing beside the clitic me/te, not replacing it (A mí me encanta el chocolate, pero a ti no te gusta nada)',
        share: 2,
      },
      {
        id: 'exception-prepositions-subject-form',
        directive:
          'entre, según, hasta or incluso followed by the SUBJECT form tú/yo/él, not the tonic form (Entre tú y yo, esto es un secreto; Según tú, siempre tengo la culpa)',
        share: 2,
      },
      {
        id: 'reflexive-third-si-consigo',
        directive:
          'the reflexive third-person tonic sí (mismo/misma) or consigo, referring back to the subject (Está disgustado consigo mismo; Los estudiantes hablan entre sí)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Tonic pronouns after prepositions',
    description:
      'Tonic pronoun forms mí and ti after prepositions (de mí, para ti), the fused conmigo/contigo, and a mí/a ti reduplication for contrast (A mí me gusta el café, pero a ti no); the exceptions entre, según, hasta, and incluso take subject forms instead (entre tú y yo, según tú); reflexive third person uses sí (mismo) and consigo (hablan entre sí, disgustado consigo mismo), though speech often prefers él/ella.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Este regalo es para ti.',
      '¿Quieres venir conmigo al cine?',
      'A mí me encanta el chocolate, pero a ti no.',
      'Entre tú y yo, esto es un secreto.',
      'Está disgustado consigo mismo.',
    ],
    examplesNegative: ['*Este regalo es para tú.', '*¿Vienes con mí al cine?', '*Entre ti y mí, esto es un secreto.'],
    commonErrors: [
      'Using the subject pronoun tú instead of the tonic form ti after a preposition, producing "*para tú" instead of "para ti".',
      'Failing to fuse con with mí/ti, producing "*con mí" and "*con ti" instead of the mandatory conmigo and contigo.',
      'Dropping the accent on mí, confusing it with the possessive mi ("my"), e.g. writing "de mi" when the prepositional pronoun "de mí" is meant.',
      'Using the tonic forms after the exception prepositions, producing "*entre ti y mí" or "*según ti" instead of "entre tú y yo" and "según tú".',
      'Using a clitic for a THING with verbs of motion instead of preposition + tonic pronoun: for la mesa, "*se le acercó" instead of "se acercó a ella". (For a PERSON, "se le acercó" is common colloquial Spanish and not an error; "se acercó a ella" is also correct.)',
    ],
  },
  {
    key: 'es-a2-personal-a',
    // Measured 2026-08-19 (`audit:constructions`): 45 of 48 sampled rows were
    // the plain "a before a specific named person" case. The OMISSION half of
    // the rule — the contrast the point exists to teach, and the one carrying
    // its own commonError (*busco a un médico) — was 0 of 48, as were the
    // tonic-pronoun-plus-clitic pattern and the querer/tener sense shift.
    constructionVariants: [
      {
        id: 'personal-a-specific-person',
        directive:
          'personal a before a direct object naming a specific person or a pet (Vi a Juan en el parque; No conozco a tu hermana; Llevé al perro al veterinario)',
        share: 3,
      },
      {
        id: 'personal-a-omitted-indefinite',
        directive:
          'personal a correctly OMITTED because the human direct object is unspecified — no particular individual is meant (Busco un médico que hable inglés; La empresa necesita un fontanero)',
        share: 2,
      },
      {
        id: 'personal-a-alguien-nadie-quien',
        directive:
          'the obligatory personal a before alguien, nadie or quién, where it survives even though the referent is non-specific (No veo a nadie en la oficina; ¿A quién llamaste?)',
        share: 2,
      },
      {
        id: 'personal-a-tonic-pronoun-clitic',
        directive:
          'a + tonic pronoun (él, ella, ellos…) as direct object, which does not replace the clitic but is added to it (Lo vi a él en el mercado; La invitaron a ella, no a mí)',
      },
      {
        id: 'personal-a-querer-tener-sense-shift',
        directive:
          'querer or tener where the presence of a shifts the sense — querer a un hijo = love him vs. querer un hijo = want one (Quiere mucho a su hijo; Quieren tener un hijo)',
      },
      {
        id: 'personal-a-collective-or-place',
        directive:
          'the place-name/collective contrast: no a before a place name after visitar, abandonar, ver (Visité Madrid en abril), but a before a collective noun read as people (Admiro al pueblo cubano)',
      },
    ],
    kind: 'grammar',
    name: 'Personal a',
    description:
      'Personal a before a direct object naming a specific person or pet (Vi a Juan), omitted before unspecified people or things (Busco un médico, Vi el coche) — but obligatory before alguien, nadie, and quién (No veo a nadie); a + tonic pronoun still needs the clitic (Lo vi a él, not *Vi a él). With querer/tener, a shifts the sense: querer a un hijo = love him, querer un hijo = want one.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Vi a Juan en el parque.',
      'No conozco a tu hermana.',
      'Necesito un médico esta tarde.',
      'No veo a nadie en la oficina.',
      'Me trataba como a una reina.',
      'Admiro al pueblo cubano.',
    ],
    examplesNegative: ['*Vi Juan en el parque.', '*Vi a él ayer.', '*No veo nadie en la oficina.'],
    commonErrors: [
      'Omitting personal a before a specific human direct object, producing "*vi Juan ayer" instead of "vi a Juan ayer".',
      'Dropping a before alguien/nadie/quién, producing "*no veo nadie" instead of "no veo a nadie" — the a is obligatory even though the referent is non-specific.',
      'Adding personal a before an indefinite person not yet identified, producing "*busco a un médico" when no particular doctor is meant.',
      'Treating a + tonic pronoun as a replacement for the clitic rather than an addition to it, producing "*vi a él" instead of "lo vi a él" (or simply "lo vi").',
      'Adding a before place names after verbs like visitar or abandonar ("*visité a Madrid" instead of "visité Madrid"), even though collective nouns read as people do take it (Admiro al pueblo cubano).',
    ],
  },
  {
    key: 'es-a2-reflexive-verbs',
    // Measured 2026-08-19 (`audit:constructions`): 39 of 48 sampled rows were
    // the intransitive/change-of-state reading (casarse, dormirse) — an
    // ILLUSTRATIVE construction here — while the placement contrast the point
    // is built on was 1 row preverbal per cell, and always-pronominal verbs and
    // the benefactive reading were 0.
    //
    // The audit's `pronoun-person-agreement` is REJECTED as a variant: person
    // agreement is what the `person` coverageSpec below already enforces, and
    // every row of every variant realizes it. That spec is KEPT — no variant
    // here pins a person (the non-finite directive offers infinitive and gerund
    // beside the imperative), so the two mechanisms stay orthogonal.
    constructionVariants: [
      {
        id: 'reflexive-preverbal-pronoun',
        directive:
          'a reflexive pronoun standing BEFORE the conjugated verb, on a daily-routine verb such as levantarse, ducharse, vestirse, acostarse (Me levanto a las siete; ¿A qué hora te acuestas?)',
        share: 3,
      },
      {
        id: 'reflexive-pronoun-attached-nonfinite',
        directive:
          'a reflexive pronoun ATTACHED to a non-finite form — an infinitive, a gerund, or a positive imperative (Necesito ducharme antes de salir; Está vistiéndose ahora mismo; ¡Levántate ya!)',
        share: 3,
      },
      {
        id: 'inherently-pronominal-verbs',
        directive:
          'a verb that exists ONLY in pronominal form — quejarse, atreverse a, arrepentirse de, darse cuenta de (Siempre se queja del trabajo; ¿Te atreves a hablar en público?)',
        share: 2,
      },
      {
        id: 'reflexive-intransitive-change-of-state',
        directive:
          'the reflexive marking an intransitive change of state rather than an action done to oneself (Mi hermana se casó el año pasado; El niño se durmió enseguida)',
      },
      {
        id: 'benefactive-reflexive-get-done-for-oneself',
        directive:
          "the benefactive reflexive for having something done for oneself, where the subject is not the one performing the action (Me voy a cortar el pelo; Se está arreglando las uñas)",
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        // The pronoun must agree in person with the subject (me levanto /
        // nos levantamos — commonError '*nos levanta'); collapse to 3sg se
        // or 1sg me guts the paradigm.
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    kind: 'grammar',
    name: 'Reflexive verbs',
    description:
      'Reflexive pronouns me/te/se/nos/os with daily-routine verbs (levantarse, ducharse, vestirse, acostarse), agreeing in person with the subject; placed before a conjugated verb (Me levanto a las siete) or attached to an infinitive, gerund, or positive imperative (levantarme, levantándome, levántate). Also marks intransitives (casarse, dormirse), always-pronominal quejarse/atreverse a, and "get done for oneself" (me voy a cortar el pelo).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Me levanto a las siete todos los días.',
      'Ella se ducha antes de desayunar.',
      '¿A qué hora te acuestas?',
      'Mi hermana se casó el año pasado.',
      'Mañana me voy a cortar el pelo.',
    ],
    examplesNegative: ['*Levanto a las siete.', '*Nos levanta muy temprano.'],
    commonErrors: [
      'Omitting the reflexive pronoun altogether, producing "*levanto a las siete" instead of "me levanto a las siete".',
      'Mismatching the pronoun and verb person, producing "*nos levanta" instead of "nos levantamos".',
      'Attaching the pronoun to a conjugated verb instead of placing it before it, producing "*duchome" instead of "me ducho".',
      'Dropping se from an inherently pronominal verb, producing "*quejo de todo" or "*atrevo a hacerlo" instead of "me quejo de todo" and "me atrevo a hacerlo".',
    ],
  },
  {
    key: 'es-a2-gustar-type-verbs',
    // Measured 2026-08-19 (`audit:constructions`): a + tonic reduplication had 1
    // row of 23 and the resultar / ser + adjective frame 0, while the plain
    // clitic frame took the rest.
    //
    // Two of the audit's proposals are REJECTED because they ARE the two
    // coverageSpec axes below, not members of a construction axis.
    // `gustar-type-full-clitic-series` is what the `person` floors already
    // enforce (and it is the general case every row realizes);
    // `verb-agreement-with-thing` is what the `number` floors enforce, and
    // declaring it would pin plural on every draft that drew it, colliding with
    // the spec's own "target word form MUST be singular" ordinals. Both specs
    // are KEPT and the three variants below are person- and number-free.
    constructionVariants: [
      {
        id: 'gustar-plain-clitic-frame',
        directive:
          'the plain frame — indirect-object clitic + a gustar-type verb (gustar, encantar, doler, interesar, molestar) + the thing — with NO a-phrase reduplication (Nos encanta viajar en verano; Le duelen los pies)',
        share: 3,
      },
      {
        id: 'a-tonic-reduplication',
        directive:
          'a + tonic pronoun or proper name ALONGSIDE the clitic, clarifying or contrasting who is affected — never replacing the clitic (A Juan le interesa la historia, pero a mí no me interesa nada)',
        share: 2,
      },
      {
        id: 'resultar-ser-adjective',
        directive:
          'resultar or ser + adjective in the same dative frame (Me resulta difícil madrugar; Le es muy útil ese diccionario)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        // The full experiencer series me/te/le/nos/les IS the A2 delta over
        // es-a1-gustar-basic; person here pins the dative experiencer.
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
        // The verb agrees with the thing liked, not the person (le duelen
        // los pies — commonError '*me duele los pies').
        { name: 'number', floors: { singular: 8, plural: 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Gustar-type verbs (extended)',
    description:
      'Extends the A1 me/te gusta pattern to the full series me/te/le/nos/os/les with encantar, doler, interesar; the verb agrees with the thing liked/hurting, not the person (Le duelen los pies); a + tonic reduplication clarifies or contrasts who is affected (A Juan le interesa la historia, a mí no). Resultar and ser + adjective follow the same pattern (me resulta difícil, le es útil).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Le duelen los pies después de correr.',
      'Nos encanta viajar en verano.',
      'A mí me interesa la política, pero a ella no le interesa nada.',
      'Me resulta difícil madrugar.',
    ],
    examplesNegative: ['*Me duele los pies.', '*A Juan interesa la historia.'],
    commonErrors: [
      'Forgetting to make the verb agree with a plural subject noun, producing "*me duele los pies" instead of "me duelen los pies".',
      'Dropping the obligatory clitic when the a + tonic phrase is present, producing "*a Juan interesa la historia" instead of "a Juan le interesa la historia".',
      'Treating the person affected as the grammatical subject, e.g. "*yo encanto viajar" instead of "me encanta viajar" — the same reversal warned about for gustar in A1.',
    ],
    prerequisiteKeys: ['es-a1-gustar-basic'],
  },
  {
    key: 'es-a2-articles-use',
    // Measured 2026-08-19: zero article after ser with an unqualified
    // profession took 10 of 24 rows; el before a tonic-a feminine noun, the
    // clothing/possession definite article and the zero article with
    // unspecified mass nouns were all 0.
    constructionVariants: [
      {
        id: 'el-before-tonic-a-feminine',
        directive:
          'el or un before a FEMININE noun beginning with a stressed a-/ha-, with feminine agreement elsewhere (el aula nueva; el agua fría; un águila)',
      },
      {
        id: 'definite-article-clothing-possessions',
        directive:
          'the definite article — not a possessive — with clothing or body parts in an action (Se puso el abrigo; Me duele la cabeza; Levantó la mano)',
      },
      {
        id: 'definite-article-days-of-week',
        directive:
          'the definite article with a day of the week: el lunes for one occasion, los lunes for a habit (El lunes tengo cita; Los lunes voy al gimnasio)',
      },
      {
        id: 'zero-article-unqualified-profession',
        directive:
          'NO article after ser with an unqualified profession or role (Es profesora; Mi padre es ingeniero) — the article returns once it is qualified (Es una profesora excelente)',
      },
      {
        id: 'zero-article-mass-plural-unspecified',
        directive:
          'NO article with an unspecified mass or plural noun (Bebe agua; Compramos naranjas; Hay niños en el parque)',
      },
      {
        id: 'generic-definite-article-abstract-mass',
        directive:
          'the definite article with an abstract or mass noun used generically (El chocolate es malo para los perros; La paciencia es una virtud)',
      },
    ],
    kind: 'grammar',
    name: 'Article use and omission',
    description:
      'Article use/omission: generic article with abstract/mass nouns; el/un before feminine tonic-a nouns (el aula); definite article for clothing/possessions, days of the week (el lunes = on Monday, los lunes habitually), titles outside direct address (la señora Ruiz), and places like en el hospital; none with professions (Es profesora), unspecified mass nouns (Bebe agua), or languages after hablar/en (hablo español — but el español de Chile).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'El aula de física está al final del pasillo.',
      'Mi hermana es profesora, pero es una profesora muy exigente.',
      'Antes de salir, se puso el abrigo y los guantes.',
      'El chocolate es malo para los perros.',
      'Bebe agua con las comidas.',
      'Vuelvo al trabajo el lunes.',
    ],
    examplesNegative: ['*La aula de física está al final del pasillo.', '*Mi hermana es una profesora.', '*Vuelvo al trabajo en lunes.'],
    commonErrors: [
      'Using la instead of el before singular feminine nouns beginning with a stressed a- or ha- sound ("*la aula", "*la águila"), even though the noun stays grammatically feminine (las aulas, las águilas).',
      'Inserting a possessive where Spanish uses the definite article for clothing and personal belongings ("*se puso su abrigo" instead of "se puso el abrigo").',
      'Adding un/una before an unqualified profession noun after ser, on the model of English "she is a teacher" ("*es una profesora" for plain "es profesora"), then forgetting the article reappears once the noun is qualified ("es una profesora excelente").',
      'Adding an unneeded article with unspecified mass or plural objects ("*Bebo el agua con cada comida" when no specific water is meant).',
      'Inserting en with days of the week on the English model ("*en lunes" instead of "el lunes"), or dropping the article altogether ("*voy lunes", "*dos veces a semana" instead of "dos veces a la semana").',
    ],
  },
  {
    key: 'es-a2-possessives-tonic',
    coverageSpec: {
      axes: [
        // The possessor paradigm mío/tuyo/suyo/nuestro; the suyo-ambiguity
        // commonError needs 3sg drilled apart from the mío default. Pool
        // audit 2026-07-17: mío/tuyo only — suyo and nuestro absent.
        { name: 'person', floors: { '1sg': 6, '2sg': 6, '3sg': 6, '1pl': 6 } },
      ],
    },
    kind: 'grammar',
    name: 'Stressed possessives (mío, tuyo, suyo)',
    description:
      'Stressed possessive forms mío/tuyo/suyo/nuestro/vuestro agreeing with the thing possessed, used after a noun (un amigo mío), as possessive pronouns with the definite article (el mío, la tuya), and without the article directly after ser to state plain ownership (es mío).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Un amigo mío vive en Barcelona.',
      '—¿De quién es esta mochila? —Es mía.',
      'Tu maleta es azul; la mía es roja.',
    ],
    examplesNegative: ['*Un mi amigo vive en Barcelona.', '*Mía es roja; tu maleta es azul.'],
    commonErrors: [
      'Combining a short-form possessive with the indefinite article ("*un mi amigo" instead of "un amigo mío").',
      'Dropping the definite article when the stressed possessive is the subject or object of a verb ("*mía es roja" instead of "la mía es roja").',
      'Treating suyo/suya as unambiguous when context does not make the possessor clear, instead of clarifying with de él/de ella/de usted ("el coche suyo" can mean his, hers, yours, or theirs).',
    ],
  },
  {
    key: 'es-a2-todo-otro-quantifiers',
    // Measured 2026-08-19 (`audit:constructions`): 20 of 24 sampled rows were
    // agreeing demasiado. todo + determiner — the FIRST thing the description
    // names, and the source of the *todo los estudiantes commonError — was 0 of
    // 24, and varios/varias 0.
    constructionVariants: [
      {
        id: 'todo-with-determiner',
        directive:
          "todo/toda/todos/todas immediately followed by an article, possessive or demonstrative, meaning 'the whole' or 'all the' (Toda la clase aprobó el examen; Todos mis amigos vinieron)",
        share: 3,
      },
      {
        id: 'otro-no-article',
        directive:
          'otro/otra/otros/otras with NO un/una before it, unlike English "another" (No me gusta este café, ponme otro; ¿Tienes otra pregunta?)',
        share: 3,
      },
      {
        id: 'demasiado-adjective-agreement',
        directive:
          'demasiado/a/os/as as an ADJECTIVE, agreeing with the noun it quantifies (Has traído demasiados libros; Hay demasiadas personas en la sala)',
        share: 2,
      },
      {
        id: 'demasiado-adverb-invariable',
        directive:
          'demasiado as an invariable ADVERB modifying an adjective or a verb, where it must not agree (Este ejercicio es demasiado difícil; Hablas demasiado rápido)',
        share: 2,
      },
      {
        id: 'varios-agreement-no-article',
        directive:
          "varios/varias meaning 'several', agreeing with the noun and standing before it with no article (Compré varios libros; en varias partes del país)",
        share: 2,
      },
      {
        id: 'nada-nadie-negative-pronouns',
        directive:
          'nada or nadie as a negative pronoun, before the verb or after it with no (No hay nadie en la oficina; No quiero nada de postre)',
      },
    ],
    kind: 'grammar',
    name: 'Todo, otro, demasiado, nada/nadie',
    description:
      "Todo/toda requiring a following article, possessive, or demonstrative for 'the whole/all' (todos los estudiantes); otro/otra never preceded by un/una (otro café); demasiado/a agreeing as an adjective (demasiados problemas) but invariable as an adverb; nada/nadie as negative pronouns; and varios/varias 'several', agreeing and article-free before the noun (en varias partes del país).",
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Toda la clase aprobó el examen.',
      'No quiero este café, ponme otro.',
      'Has traído demasiados libros para un solo viaje.',
      'No hay nadie en la oficina y no quiero nada de postre.',
      'Compré varios libros y varias revistas.',
    ],
    examplesNegative: ['*Todo los estudiantes llegaron tarde.', '*Ponme un otro café.'],
    commonErrors: [
      'Dropping or misagreeing the determiner after todo when it means "the whole of/all" ("*todo los estudiantes" instead of "todos los estudiantes").',
      'Inserting un/una before otro on the model of English "another" ("*un otro café" instead of "otro café").',
      'Leaving demasiado invariable before a noun instead of agreeing it in number and gender ("*demasiado problemas" instead of "demasiados problemas").',
    ],
  },
  {
    key: 'es-a2-cada-mismo',
    // Measured 2026-08-19 (`audit:constructions`): the cloze pool was 24 of 24
    // el mismo … que — invariable cada, the other half of this point's own
    // title and the source of its *cadas commonError, was 0 there. Emphatic yo
    // mismo, agreeing propio and de dos en dos were 0 across both cells.
    constructionVariants: [
      {
        id: 'mismo-agreeing',
        directive:
          'el mismo / la misma / los mismos … que for sameness, with the article and with que (never *como): Trabajamos en la misma oficina que el año pasado',
        share: 3,
      },
      {
        id: 'cada-invariable',
        directive:
          'invariable distributive cada — cada + singular noun, or cada + numeral + plural noun — never pluralized or gender-marked (Voy al gimnasio cada dos días; Cada alumno trae su libro)',
        share: 3,
      },
      {
        id: 'mismo-emphatic',
        directive:
          'emphatic mismo/misma right after a subject pronoun or noun, stressing that the person did it themselves (Lo preparé yo misma; El director mismo abrió la puerta)',
        share: 2,
      },
      {
        id: 'propio-agreeing',
        directive:
          "agreeing propio/propia for 'own' or 'the … himself' (Lo vi con mis propios ojos; Lo dijo el propio autor)",
      },
      {
        id: 'de-dos-en-dos',
        directive:
          'the distributive pattern de N en N describing how people or things move or are arranged (Los niños entraban de dos en dos; Subía los escalones de tres en tres)',
      },
    ],
    kind: 'grammar',
    name: 'Cada and mismo',
    description:
      'Invariable distributive cada (cada día, cada dos semanas, cada uno de mis amigos — never *cadas or gender-marked) versus agreeing el mismo / la misma (... que) for sameness (llevamos la misma camiseta que ayer), plus emphatic yo mismo / ella misma; agreeing propio for own/self-same (mi propio coche, el propio autor); and distributive de dos en dos (entraban de dos en dos).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Voy al gimnasio cada dos días.',
      'Trabajamos en la misma oficina que el año pasado.',
      'Lo preparé yo misma.',
      'Lo vi con mis propios ojos.',
      'Los niños entraban de dos en dos.',
    ],
    examplesNegative: ['*Cadas mañanas corro por el parque.', '*Tenemos el mismo profesor como el año pasado.'],
    commonErrors: [
      'Pluralizing or gender-marking cada ("*cadas mañanas", "*cada casas") — it is invariable and takes a singular noun unless a numeral intervenes (cada dos días).',
      'Using como instead of que after mismo ("*el mismo profesor como antes" instead of "el mismo profesor que antes").',
      'Dropping the article before mismo ("*tenemos mismo horario" instead of "tenemos el mismo horario").',
    ],
  },
  {
    key: 'es-a2-temporal-clauses',
    // Measured 2026-08-19 (`audit:constructions`): antes de / después de +
    // infinitive took 25 of 36 sampled rows. The whole desde family was 1 row —
    // and the desde / desde hace confusion is one of this point's three
    // commonErrors, so the pool was silent on the error it exists to prevent.
    //
    // The audit's `cuando-accent-distinction` (cuándo vs. cuando) is REJECTED
    // here: the accented interrogative is an indirect question, which is
    // `es-b1-indirect-questions`, not a temporal clause. It stays a commonError
    // on this point rather than a construction drafts are asked to realize.
    // Note this point is `clozeUnsuitable`, so the rotation drives the
    // translation cell only.
    constructionVariants: [
      {
        id: 'antes-de-infinitive',
        directive:
          'antes de + INFINITIVE with a subject shared by both clauses (Antes de salir, apago las luces; Antes de acostarme, leo un rato)',
        share: 3,
      },
      {
        id: 'despues-de-infinitive',
        directive:
          'después de + INFINITIVE with a subject shared by both clauses (Después de cenar, vemos la televisión; Después de terminar el informe, se fue a casa)',
        share: 2,
      },
      {
        id: 'cuando-present-habitual',
        directive:
          'cuando + present indicative for a habitual or general time relation (Cuando llueve, cojo el paraguas; Cuando termino de trabajar, salgo a correr)',
        share: 3,
      },
      {
        id: 'desde-point-in-time',
        directive:
          'desde + a calendar or clock POINT, the moment an ongoing situation started (Vivo en Madrid desde 2020; Está esperando desde las ocho)',
        share: 2,
      },
      {
        id: 'desde-hace-duration',
        directive:
          'desde hace + a DURATION, how long an ongoing situation has lasted — never desde + bare duration (Estudio español desde hace tres años; No la veo desde hace meses)',
        share: 2,
      },
      {
        id: 'hasta-until',
        directive:
          "hasta + a time expression for 'until / up to' (La tienda está abierta hasta las nueve; Trabajé hasta muy tarde)",
        share: 2,
      },
      {
        id: 'antes-que-pronoun',
        directive:
          "bare antes 'beforehand' or antes que + pronoun, comparing WHO acted first (Lola se levantó antes que nadie; Llegué antes que tú)",
      },
    ],
    kind: 'grammar',
    name: 'Temporal clauses: cuando, antes de, después de, desde, hasta',
    description:
      'Cuando + present indicative for habitual time relations (cuando llueve, cojo el paraguas); antes de / después de + infinitive with a shared subject; desde/desde que/desde hace for duration since a point or over a length of time (desde 2020 / desde hace tres años); hasta for "until"; and bare antes "before(hand)" with antes que + pronoun (Lola se levantó antes que nadie), distinct from the formal preposition ante.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Cuando llueve, cojo el paraguas.',
      'Antes de salir, apago las luces.',
      'Después de cenar, vemos la televisión.',
      'Vivo en Madrid desde 2020, y estudio español desde hace tres años.',
      'La tienda está abierta hasta las nueve de la noche.',
      'Lola se levantó antes que nadie.',
    ],
    examplesNegative: ['*Antes de salgo, apago las luces.', '*Vivo aquí desde tres años.'],
    commonErrors: [
      'Using a conjugated verb after antes de/después de instead of the infinitive when both clauses share the same subject ("*antes de salgo" instead of "antes de salir").',
      'Confusing desde (a starting point) with desde hace (a length of time): "*vivo aquí desde tres años" instead of "vivo aquí desde hace tres años".',
      'Dropping the accent on interrogative cuándo in direct or indirect questions, confusing it with the unaccented conjunction cuando ("*no sé cuando llega" instead of "no sé cuándo llega").',
    ],
    // clozeUnsuitable (2026-07-11a): a paradigm-contrast point — antes de /
    // después de (and cuando/desde/hasta) both fit a bare blank, so real-world
    // inference, not grammar, decides the answer. The 2026-07-10 run flagged
    // 16/20 cloze drafts as ambiguous; pool stands at 12 approved / 67 flagged
    // cloze vs 28 approved / 9 flagged translation. Translation fixes the
    // connector via the source sentence, so it carries the point.
    clozeUnsuitable: true,
  },
  {
    key: 'es-a2-hace-ago',
    // Measured 2026-08-19 (`audit:constructions`): 47 of 47 classified rows were
    // the "ago" pattern. desde hace — the contrast this point's description is
    // built around, and its third commonError — was 0 of 47, so the pool tested
    // only one side of a two-sided distinction.
    //
    // `desde-hace-duration` is also declared on `es-a2-temporal-clauses`, which
    // claims the same construction; ids are point-scoped and the dedup index
    // keeps the two pools from holding the same sentence.
    constructionVariants: [
      {
        id: 'hace-ago',
        directive:
          'hace + period placing a COMPLETED past event that far back from now, with a past-tense verb and hace never inflected (Llegué a España hace dos años; Hace una semana vimos esa película)',
        share: 3,
      },
      {
        id: 'desde-hace-duration',
        directive:
          'desde hace + period for a situation that STARTED then and is still going, with a present-tense verb (Trabajo aquí desde hace seis meses; No la veo desde hace dos años)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Hace + time period = "ago"',
    description:
      'Hace + period with a past tense to place an event a period back from now (Llegué hace dos años; Hace una semana vimos esa película), contrasted with desde hace + period for a still-ongoing duration (Vivo aquí desde hace un año); hace never changes form in this use.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Llegué a España hace dos años.',
      'Hace una semana vimos esa película.',
      'Trabajo aquí desde hace seis meses.',
    ],
    examplesNegative: ['*Llegué a España dos años hace.', '*Hacen dos años que llegué.'],
    commonErrors: [
      'Placing hace after the period on the model of English "two years ago", producing "*dos años hace" instead of "hace dos años".',
      'Pluralizing hace to agree with the period, producing "*hacen dos años" instead of "hace dos años".',
      'Confusing the "ago" pattern with the duration pattern, producing "*la vi desde hace dos días" when "la vi hace dos días" (ago) is meant.',
    ],
    prerequisiteKeys: ['es-a2-preterite-regular'],
  },
  {
    key: 'es-a2-si-present-conditional',
    // Never examined by the ES sweep — its enumeration failed the pre-#673 array
    // check. Re-audited 2026-08-20: the three apodosis types are healthy
    // (17 / 17 / 13 of 48 sampled rows), but si + PERFECT was 0, the
    // past-indicative habitual si was 0, and the si/sí accent contrast had 1 —
    // the three things the description added beyond the basic frame.
    //
    // The audit's `no-future-after-si` is REJECTED: "the future never follows
    // si" is a prohibition, not something a draft can realize, and its directive
    // asked for a multiple-choice or error-correction item these exercise types
    // do not have. It rides in the apodosis-future directive, where the
    // temptation actually arises.
    constructionVariants: [
      {
        id: 'si-present-apodosis-present',
        directive:
          'si + present indicative with a PRESENT indicative main clause (Si llueve, me quedo en casa)',
        share: 3,
      },
      {
        id: 'si-present-apodosis-future',
        directive:
          'si + PRESENT indicative with a FUTURE main clause — the future belongs in the main clause only, never after conditional si (Si terminas pronto, iremos al cine)',
        share: 2,
      },
      {
        id: 'si-present-apodosis-imperative',
        directive:
          'si + present indicative with an IMPERATIVE main clause (Si tienes tiempo, llámame esta tarde)',
        share: 2,
      },
      {
        id: 'si-perfect-apodosis-imperative',
        directive:
          'si + present PERFECT for something to be completed by a given point, usually with an imperative (Si no ha cambiado para el viernes, avísame)',
      },
      {
        id: 'si-past-indicative-habitual',
        directive:
          'si + a PAST indicative for a fulfilled or habitual condition, with a past main clause (Si teníamos dinero, íbamos al teatro)',
      },
      {
        id: 'si-vs-si-accent',
        directive:
          "the spelling contrast in context: sí ('yes' or emphatic, accented) against the conjunction si ('if', bare), both present so the learner must choose (—¿Vienes a la fiesta? —Sí, claro que voy. Si vienes, avísame)",
      },
    ],
    kind: 'grammar',
    name: 'Open conditions with si + present',
    description:
      'Open conditional sentences: si + present indicative in the protasis, with present, future, or imperative in the apodosis (si llueve, me quedo / iré / quédate); "if" si never takes the future ("whether" si can: no sé si vendrá); and the spelling contrast between si ("if") and sí ("yes"/emphatic). Si also takes the perfect for by-then completion (Si no ha cambiado para el viernes, avísame) and past indicatives for fulfilled or habitual conditions.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Si llueve, me quedo en casa.',
      'Si tienes tiempo, llámame esta tarde.',
      'Si terminas pronto, iremos al cine.',
      '—¿Vienes a la fiesta? —Sí, claro que voy.',
      'Si no ha cambiado para el viernes, avísame.',
      'Si teníamos dinero, íbamos al teatro.',
    ],
    examplesNegative: ['*Si vendrás mañana, te espero en la estación.', '*¿Vienes a la fiesta? Si, claro que voy.'],
    commonErrors: [
      'Using the future tense after si in the same clause as the condition ("*si vendrás mañana" instead of "si vienes mañana").',
      'Dropping the accent on sí when it means "yes" or adds emphasis, confusing it with the conjunction si ("*Si, claro que voy" instead of "Sí, claro que voy").',
      'Translating English "if X, I would Y" literally with the conditional in the apodosis of a realistic open condition, instead of the present or future ("*si llueve, me quedaría en casa" instead of "si llueve, me quedo/me quedaré en casa").',
    ],
  },
  {
    key: 'es-a2-exclamatives-impersonals',
    // Measured 2026-08-19: ¡Qué + noun + tan/más + adj! took 11 rows while the
    // bare ¡Qué + noun!, the fixed exhortative and estamos a + grados were 0
    // and impersonal hacer had 1.
    constructionVariants: [
      {
        id: 'que-adjective-adverb',
        directive:
          'an exclamative ¡Qué + adjective or adverb! on its own (¡Qué caro!; ¡Qué bien!; ¡Qué interesante!)',
      },
      {
        id: 'que-bare-noun',
        directive:
          'an exclamative ¡Qué + noun! with NO article (¡Qué vida!; ¡Qué suerte!; ¡Qué calor!)',
      },
      {
        id: 'que-noun-tan-mas-adjective',
        directive:
          'an exclamative ¡Qué + noun + tan or más + adjective! (¡Qué día tan bonito!; ¡Qué película más aburrida!)',
      },
      {
        id: 'que-fixed-exhortative',
        directive:
          'a fixed exhortative with que + subjunctive, wishing something on someone (¡Que aproveche!; ¡Que te mejores!; ¡Que tengas buen viaje!)',
      },
      {
        id: 'impersonal-hacer-weather',
        directive:
          'impersonal hacer + a weather noun, with no subject (Hace calor; Hacía mucho frío; Hoy hace sol)',
      },
      {
        id: 'estar-a-temperature',
        directive:
          'estamos a + a number + grados for the temperature (Estamos a quince grados; Mañana estaremos a treinta)',
      },
    ],
    kind: 'grammar',
    name: 'Exclamatives with qué and impersonal weather expressions',
    description:
      'Exclamative ¡Qué + adjective/adverb! (¡qué caro!, ¡qué bien!), ¡Qué + noun! with no article (¡qué vida!), and ¡Qué + noun + tan/más + adjective! (¡Qué día tan bonito!); fixed exhortatives with que (¡Que aproveche!); and impersonal weather hace calor/frío/sol, estamos a quince grados.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      '¡Qué caro es este restaurante!',
      '¡Qué bien cocinas!',
      '¡Qué película tan aburrida!',
      '¡Que tengas un buen viaje!',
      'Hace mucho calor en verano.',
      'Estamos a quince grados esta mañana.',
    ],
    examplesNegative: ['*¡Qué un día tan bonito hace!', '*El tiempo hace mucho calor hoy.'],
    commonErrors: [
      'Inserting un/una after qué in an exclamation ("*¡qué un día tan bonito!" instead of "¡qué día tan bonito!").',
      'Dropping tan/más between the noun and its adjective ("*¡qué día bonito!" instead of "¡qué día tan bonito!" or "¡qué día más bonito!").',
      'Adding an explicit subject to the impersonal weather verb hacer ("*el tiempo hace calor" instead of simply "hace calor").',
      'Omitting a before the number when stating a temperature with estar ("*estamos quince grados" instead of "estamos a quince grados").',
    ],
  },
  {
    key: 'es-a2-connectors',
    // Measured 2026-08-19 (`audit:constructions`): the translation pool was
    // 23/24 por eso / entonces — the ONE construction in this point's title that
    // is not a substitution rule. The e/u substitutions the point exists to
    // teach, each with its own commonError, were 1 and 0 of 24 there; the
    // hie- exception and the luego/entonces contrast were 0.
    constructionVariants: [
      {
        id: 'por-eso-entonces-consequence',
        directive:
          'por eso or entonces introducing a result or consequence (Perdí el autobús; por eso llegué tarde; No tenía dinero, entonces pedí un préstamo)',
        share: 3,
      },
      {
        id: 'y-to-e-substitution',
        directive:
          'y replaced by e because the next word begins with an /i/ sound, written i- or hi- (Fernando e Ignacio llegaron tarde; padres e hijos)',
        share: 2,
      },
      {
        id: 'y-exception-hie',
        directive:
          'y KEPT before a word beginning with hie-, where the glide blocks the substitution (Compramos agua y hielo para la fiesta; hierro y hierba)',
      },
      {
        id: 'o-to-u-substitution',
        directive:
          'o replaced by u because the next word begins with o- or ho- (Necesito diez u once minutos más; ¿mujer u hombre?)',
        share: 2,
      },
      {
        id: 'luego-vs-entonces-temporal',
        directive:
          "the temporal contrast between luego 'afterwards/later on' and entonces 'at that moment', with the context making which one is meant unambiguous (Primero cenamos y luego vimos una película; Entonces yo vivía en Sevilla)",
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Connectors: e/u substitution, por eso, entonces',
    description:
      'Substitution of y with e before a word beginning with an /i/ vowel sound (Fernando e Ignacio) but not before the hie- glide (agua y hielo); substitution of o with u before a word beginning with o- or ho- (diez u once); por eso / entonces to introduce a result or consequence; and luego "afterwards/later on" vs. entonces "then/at that moment" (both can mean "in that case").',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Fernando e Ignacio llegaron tarde.',
      'Necesito diez u once minutos más.',
      'Compramos agua y hielo para la fiesta.',
      'Perdí el autobús; por eso llegué tarde.',
      'No tenía dinero, entonces pedí un préstamo.',
      'Primero cenamos y luego vimos una película.',
    ],
    examplesNegative: [
      '*Fernando y Ignacio llegaron tarde.',
      '*Necesito diez o once minutos más.',
      '*Compramos agua e hielo para la fiesta.',
    ],
    commonErrors: [
      'Failing to change y to e before a word beginning with an /i/ vowel sound ("*Fernando y Ignacio" instead of "Fernando e Ignacio").',
      'Over-applying the e-substitution to words beginning with the diphthong hie-, which keep y ("*agua e hielo" instead of "agua y hielo").',
      'Failing to change o to u before a word beginning with o- or ho- ("*diez o once" instead of "diez u once").',
    ],
  },
  {
    key: 'es-a2-indefinites-double-negation',
    // Measured 2026-08-19 (`audit:constructions`): the cloze pool ran 13/24 on
    // the post-verbal `no … nada` pattern and the translation pool 12/24 on the
    // pre-verbal one, while `ni siquiera` and `algunos de los…` — both named in
    // the description, the second with its own commonError — were 0 of 48.
    //
    // The audit also proposed `indefinite-negative-pair-selection` ("choosing
    // the correct indefinite vs. negative word"). REJECTED as non-disjoint:
    // every row of every variant below already makes that choice, so it is the
    // general construction the specific ones absorb, not a member of the axis.
    // Same reasoning as `clitic-shift` (#674) and `gender-agreement` (#675).
    constructionVariants: [
      {
        id: 'post-verbal-negative-double-negation',
        directive:
          'a negative word (nada, nadie, ninguno/a, nunca) standing AFTER the verb, which forces a preceding no (No veo nada interesante en la tele; No conozco a nadie en esta ciudad)',
        share: 3,
      },
      {
        id: 'pre-verbal-negative-no-dropped',
        directive:
          'a negative word or negative expression standing BEFORE the verb, which drops the no entirely (Nunca voy al cine los lunes; Nadie vino a la fiesta; En mi vida he visto algo así)',
        share: 2,
      },
      {
        id: 'algun-ningun-apocopation',
        directive:
          'the apocopated algún/ningún immediately before a masculine singular noun, typically as a question and its negative answer (¿Tienes algún problema? — No, no tengo ninguno; No queda ningún billete)',
      },
      {
        id: 'algunos-de-phrase',
        directive:
          'algunos/algunas de + a definite noun phrase, the only quantifier Spanish allows there — never *unos de los (Algunos de los estudiantes no entendieron la explicación)',
      },
      {
        id: 'adverbial-nada-not-at-all',
        directive:
          "adverbial nada meaning 'not at all', modifying a verb or an adjective after no (No me gusta nada este ruido; No estoy nada cansado)",
      },
      {
        id: 'ni-siquiera',
        directive:
          "ni siquiera meaning 'not even', placed before the verb or the element it emphasises, needing no additional no (Ni siquiera me llamó para avisarme; Ni siquiera intentó disculparse)",
      },
    ],
    kind: 'grammar',
    name: 'Indefinite/negative pairs and double negation',
    description:
      'The indefinite/negative pairs algo/nada, alguien/nadie, alguno/ninguno (apocopated algún/ningún), and siempre/nunca; a negative word placed after the verb requires a preceding no (No veo nada), but one placed before the verb drops it (Nunca voy, Nadie vino), as does en mi vida (En mi vida lo he visto); adverbial nada = "not at all" (No me gusta nada) and ni siquiera = "not even" (Ni siquiera me llamó) extend the set.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'No veo nada interesante en la tele.',
      'Nunca voy al cine los lunes.',
      '¿Tienes algún problema? No, no tengo ninguno.',
      'Ni siquiera me llamó para avisarme.',
      'En mi vida he visto algo así.',
    ],
    examplesNegative: ['*Nadie no vino a la fiesta.'],
    commonErrors: [
      'Adding a redundant preceding no before a negative word that already precedes the verb, e.g. "*nadie no vino" instead of "nadie vino" or "no vino nadie".',
      'Dropping the preceding no when the negative word follows the verb, e.g. "*veo nada" instead of "no veo nada".',
      'Using the affirmative algo/alguien instead of the negative nada/nadie in a plain negated sentence, e.g. "*no tengo algo" instead of "no tengo nada".',
      'Using unos before de, producing "*unos de los alumnos" instead of "algunos de los alumnos" — only algunos quantifies a de-phrase.',
    ],
  },
  {
    key: 'es-a2-por-para',
    kind: 'grammar',
    name: 'Por vs. para',
    description:
      'The por/para contrast: por expresses cause or reason (lo hice por ti), exchange (cambio esto por aquello), duration (por dos años), means or channel (por correo, me enteré por un amigo), fetching after ir/venir (voy por pan; Spain a por pan), and movement through or vague location (paso por el parque, estará por aquí); para marks a recipient or a deadline (un regalo para ti, listo para el lunes).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Lo hice por ti, no por mí.',
      'Cambié mi coche por uno nuevo.',
      'Este regalo es para ti; lo necesito para el lunes.',
      'Caminamos por el parque todos los días.',
      'Me enteré de la noticia por un amigo.',
      'Mi padre ha salido a por pan.',
    ],
    examplesNegative: ['*Cambié mi coche para uno nuevo.'],
    commonErrors: [
      'Using para instead of por to express exchange or substitution, e.g. "*cambié mi coche para uno nuevo" instead of "cambié mi coche por uno nuevo".',
      'Using para instead of por to express the cause or reason behind an action, e.g. "*estoy triste para la noticia" instead of "estoy triste por la noticia".',
      'Using por instead of para to mark who something is intended for, e.g. "*este regalo es por ti" instead of "este regalo es para ti".',
      'Rendering English "for + time period" with para (or overusing por) when Spanish uses durante, desde hace, or nothing, producing "*estuve en Roma para dos semanas" instead of "estuve en Roma dos semanas".',
    ],
    // Butt & Benjamin 38.17.1 (por = because of), 38.17.5 (exchange /
    // substitution), 38.17.3 + 38.17.9 (means / channel), 38.17.15 (por as a
    // preposition of place: through, around, vague location), 38.16.2 +
    // 38.16.9 (para: destination/recipient, para in time phrases = deadline).
    // Uniform shares: with four por variants against two para ones the pool
    // already sits at ~67/33, and a share-3 por member would take it to 75/25
    // on a point whose whole purpose is the por/para contrast.
    // NOT rotated, though the description lists it: por for DURATION (por dos
    // años) — the point's own fourth commonError warns learners off exactly that
    // rendering, so mandating it in ~1 draft in 7 would drill a pattern the
    // point tells learners to avoid. Re-examined 2026-08-19 and kept out.
    //
    // The fetching use (salir a por pan) was excluded with it on 2026-08-08 as
    // Peninsular-only and lexically confined to ir/venir/salir. That exclusion
    // is REVERSED here: `audit:constructions` measured it at 0 of 48 approved
    // rows, and this curriculum is Peninsular throughout (Butt & Benjamin is the
    // reference grammar, and the use appears in this point's own
    // examplesPositive). Lexical confinement is a reason to give it share 1, not
    // to leave the pool with none.
    //
    // Adding a fifth por member would take the por/para split to 71/29 on a
    // point whose whole purpose is the contrast, so the two para variants move
    // to share 2: the split is now 5 por vs. 4 para (~56/44).
    constructionVariants: [
      {
        id: 'por-cause-reason',
        directive:
          'por marking the cause or motive behind an action or state (Lo hice por ti; Cerraron la carretera por la nieve)',
      },
      {
        id: 'por-exchange',
        directive:
          'por marking an exchange or substitution — what was given up for what (Cambié mi coche por uno nuevo; Te cambio mi bocadillo por el tuyo)',
      },
      {
        id: 'por-means-channel',
        directive:
          'por marking the means or channel through which something travels or is learnt (Me enteré por un amigo; Te lo mando por correo)',
      },
      {
        id: 'por-through-or-around',
        directive:
          'por of place — movement through, or a vague location rather than a point (Caminamos por el parque; Las llaves estarán por aquí)',
      },
      {
        id: 'por-fetch-ir-venir',
        directive:
          'por after a verb of motion for what is being fetched, Peninsular a por (Mi padre ha salido a por pan; Vengo a por las llaves)',
      },
      {
        id: 'para-recipient',
        directive:
          'para marking the person something is intended for (Este regalo es para ti; He guardado un trozo para tu hermano)',
        share: 2,
      },
      {
        id: 'para-deadline',
        directive:
          'para fixing a deadline — the point in time by which something must be ready (Lo necesito para el lunes)',
        share: 2,
      },
    ],
  },
  {
    key: 'es-a2-mente-adverbs',
    // Measured 2026-08-19: only -mente on a feminine base appeared (9 rows).
    // The invariable base, the coordination drop, suppletive bien/mal and the
    // invariable adjective-adverbs were all 0.
    constructionVariants: [
      {
        id: 'mente-feminine-base',
        directive:
          '-mente added to the FEMININE form of an adjective that has one (rápida → rápidamente; lenta → lentamente; clara → claramente)',
      },
      {
        id: 'mente-invariable-base',
        directive:
          '-mente added to an adjective with no separate feminine, keeping any written accent on the base (fácil → fácilmente; feliz → felizmente; cortés → cortésmente)',
      },
      {
        id: 'mente-coordination-drop',
        directive:
          'two or more coordinated -mente adverbs where all but the LAST drop the suffix (Habló lenta y claramente; Actuó rápida pero cuidadosamente)',
      },
      {
        id: 'suppletive-bien-mal',
        directive:
          'the suppletive adverbs bien and mal, never *buenamente/*malamente in this sense (Habla bien español; Dormí mal anoche)',
      },
      {
        id: 'adjective-adverb-set-verbs',
        directive:
          'an invariable adjective used adverbially with its set verb (hablar claro, comprar barato, respirar hondo, trabajar duro) — no -mente here',
      },
    ],
    kind: 'grammar',
    name: 'Adverbs in -mente',
    description:
      'Adverb formation: -mente added to the feminine adjective form (rápida → rápidamente) or invariable form (fácil → fácilmente, keeping any written accent); -mente drops from all but the last of coordinated adverbs (lenta y claramente); the suppletive adverbs bien/mal; invariable adjective-adverbs with set verbs (hablar claro, comprar barato, respirar hondo); and viewpoint -mente (Económicamente, el país va mal).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Habla lenta y claramente.',
      'Explicó el problema fácilmente.',
      'Canta muy bien, pero baila mal.',
      'Personalmente, lo dudo.',
      'Habla más alto, por favor.',
    ],
    examplesNegative: ['*Canta muy bueno.', '*Habla rápidomente.'],
    commonErrors: [
      'In careful written Spanish, keeping -mente on every coordinated adverb instead of dropping it from all but the last, e.g. writing "lentamente y claramente" instead of the preferred "lenta y claramente".',
      'Adding -mente to the masculine adjective form instead of the feminine, e.g. "*rápidomente" instead of "rápidamente".',
      'Using the adjective bueno/malo instead of the suppletive adverb bien/mal after a verb, e.g. "*canta muy bueno" instead of "canta muy bien".',
      'Attaching -mente to adjectives that reject it (ordinals, nationalities, physical appearance), producing "*segundamente" or "*argentinamente" instead of "en segundo lugar" or "a la argentina".',
      'Modifying one -mente adverb with another ("*increíblemente rápidamente") instead of recasting with con + noun ("con una rapidez increíble").',
    ],
  },
  {
    key: 'es-a2-adjective-apocopation',
    kind: 'grammar',
    name: 'Adjective apocopation (buen, gran, algún...)',
    description:
      'Adjectives losing their final vowel before a masculine singular noun: bueno→buen, malo→mal, alguno→algún, ninguno→ningún (un buen cocinero, algún día); grande→gran before ANY singular noun regardless of gender (una gran ciudad); full forms are used elsewhere (el libro es bueno).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Es un buen cocinero, pero un mal conductor.',
      'Vivimos en una gran ciudad.',
      '¿Tienes algún libro sobre historia? No, no tengo ninguno.',
    ],
    examplesNegative: ['*Es un bueno cocinero.', '*Vivimos en una grande ciudad.'],
    commonErrors: [
      'Failing to shorten grande before a feminine singular noun, unlike bueno/malo which only shorten before masculine nouns, e.g. "*una grande ciudad" instead of "una gran ciudad".',
      'Leaving bueno/malo/alguno/ninguno unshortened before a masculine singular noun, e.g. "*un bueno cocinero" instead of "un buen cocinero".',
      'Shortening ninguno when it is used as a pronoun rather than as an adjective before a noun, e.g. "*no tengo ningún" instead of "no tengo ninguno".',
      'Confusing this pattern with the separately-taught shortening of primero/tercero (see cardinal/ordinal numbers) — a distinct set of words that follows the same apocopation rule.',
    ],
  },
  {
    key: 'es-a2-comparatives-superlatives',
    // Measured 2026-08-19 (`audit:constructions`): tanto/a/os/as … como — the
    // equality construction used with NOUNS and verbs, and the one behind this
    // point's third commonError (*tan problemas como) — was 0 of 48. tan … como
    // had 3.
    //
    // The `comparison` coverageSpec (comparative 14 / less 8 / equative 8, added
    // 2026-07-18) is REMOVED: its three values are exactly what four of these
    // five variants encode, so the spec's "the target sentence MUST express the
    // comparison as <value>" and the variant's own MUST would collide in one
    // draft prompt (see `es-b1-imperative-negative-pronouns`). The variants are
    // strictly finer: the spec had one `equative` value where the pool needed
    // the adjective/adverb and noun/verb halves split apart, which is the whole
    // finding here. At the A2 target of 30 the shares below give ~12.5
    // comparative (superiority + irregular), ~7.5 less and ~10 equative against
    // floors of 14 / 8 / 8 — near-identical, and arriving as per-draft MUSTs
    // rather than as a deficit the scheduler may or may not close.
    constructionVariants: [
      {
        id: 'comparative-superiority',
        directive:
          'superiority más + adjective/adverb/noun + que, never *más … de before a comparison target (Madrid es más grande que Sevilla; El tren es más rápido que el autobús)',
        share: 3,
      },
      {
        id: 'comparative-inferiority',
        directive:
          'inferiority menos + adjective/adverb/noun + que (Este libro es menos interesante que el otro; Hoy hace menos frío que ayer)',
        share: 3,
      },
      {
        id: 'equality-adjective-adverb',
        directive:
          'equality tan + ADJECTIVE or ADVERB + como (Juan es tan alto como yo; Ana corre tan rápido como su hermano)',
        share: 2,
      },
      {
        id: 'equality-noun-verb',
        directive:
          'equality with a NOUN or a VERB: tanto/tanta/tantos/tantas + noun + como, agreeing with the noun, or invariable tanto como after a verb (Tengo tantos amigos como tú; Ella trabaja tanto como él). Never *tan + noun',
        share: 2,
      },
      {
        id: 'irregular-comparatives',
        directive:
          'one of the suppletive comparatives mejor, peor, mayor, menor, which never take más (Este restaurante es mejor que el de la esquina; Mi hermana es mayor que yo)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Comparatives',
    description:
      'Comparisons of superiority, inferiority, and equality: más/menos ... que, tan ... como, tanto/a/os/as ... como, and the irregular comparatives mejor, peor, mayor, menor.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['Madrid es más grande que Sevilla.', 'Juan es tan alto como yo.'],
    examplesNegative: ['*Madrid es más grande de Sevilla.'],
    commonErrors: [
      'Using "de" instead of "que" in comparisons ("*más alto de mí").',
      'Saying "más bueno" instead of the suppletive form "mejor" for quality ("better"); más bueno/más malo are correct only for moral character (es más bueno que el pan).',
      'Using "tan" before a noun where "tanto/a/os/as" is required ("*tan problemas como").',
    ],
  },
  {
    key: 'es-a2-diacritic-pairs',
    // Never examined by the ES sweep — its enumeration failed the pre-#673 id
    // check ('tu-tú' is not kebab-case). Re-audited 2026-08-20: tú/tu (19 of 48
    // sampled rows) and sé/se (18) took the pool, while mí/mi, sí/si, más/mas and
    // dé/de were ALL 0. A point about nine accent pairs was testing two of them.
    //
    // Declared as constructionVariants rather than the `coverageSpec` the audit
    // proposed: its axis would be one value per pair, which is a per-draft MUST
    // in everything but name, and a new axis id has to be threaded through
    // `renderCoverageBlock` and `legalAxesFor` by hand. Same call as
    // `es-b1-preterite-imperfect-meaning` (#677).
    //
    // ONE VARIANT PER PAIR, deliberately — grouping them by the accented
    // member's word class (pronoun / verb / adverb) would have kept the list at
    // seven and the A2 target at 30, but it would also have hidden exactly what
    // this audit found: mí/mi sitting at 0 behind a healthy tú/tu. The variant
    // floor raises the cell to 11 x 4 = 44, which is the target this point has
    // always needed and never had.
    constructionVariants: [
      {
        id: 'tu-pronoun-vs-tu-possessive',
        directive:
          'the pair tú (subject pronoun, accented) vs. tu (possessive, bare), with the sentence forcing one of them (Tú siempre olvidas tu paraguas)',
        share: 2,
      },
      {
        id: 'el-pronoun-vs-el-article',
        directive:
          'the pair él (pronoun, accented) vs. el (definite article, bare) — El coche es de él',
      },
      {
        id: 'mi-pronoun-vs-mi-possessive',
        directive:
          'the pair mí (prepositional pronoun, accented) vs. mi (possessive, bare) — A mí me encanta mi barrio',
      },
      {
        id: 'se-verb-vs-se-clitic',
        directive:
          'the pair sé (the verb saber or the imperative of ser, accented) vs. se (clitic, bare) — Sé que se acuesta tarde',
        share: 2,
      },
      {
        id: 'de-verb-vs-de-preposition',
        directive:
          'the pair dé (present subjunctive of dar, accented) vs. de (preposition, bare) — Espero que me dé el número de teléfono',
      },
      {
        id: 'te-noun-vs-te-clitic',
        directive:
          'the pair té (the drink, accented) vs. te (clitic, bare) — ¿Te apetece un té?',
      },
      {
        id: 'si-affirmative-vs-si-conditional',
        directive:
          "the pair sí (yes, or emphatic, accented) vs. si (if, bare), including assertive sí que and the rejoinder pero si (—No vendrá. —¡Sí que vendrá!; Si vienes, avísame)",
        share: 2,
      },
      {
        id: 'mas-adverb-vs-mas-conjunction',
        directive:
          "the pair más (more, accented) vs. the literary mas (= pero, bare) — Quería más tiempo, mas no lo tenía",
      },
      {
        id: 'aun-adverb-vs-aun-even',
        directive:
          "the pair aún (= todavía, accented) vs. aun (= incluso, bare) — Aún no ha llegado; Aun así, lo intentó",
        share: 2,
      },
      {
        id: 'solo-adjective-vs-solo-adverb',
        directive:
          "solo as an ADJECTIVE agreeing with its subject (volvió sola) against solo as the invariable adverb 'only' — the contrast is the agreement, not the optional accent (Octavia volvió sola y solo quería descansar)",
      },
      {
        id: 'accent-only-on-the-stressed-member',
        directive:
          'a sentence holding BOTH members of one pair, so the learner must accent the stressed one and leave the function word bare — the hypercorrection trap (*tú paraguas, *mí casa) this point exists to break',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Diacritic accent pairs (tú/tu, sé/se...)',
    description:
      'The written accent that separates otherwise identical words: tú/tu, él/el, mí/mi, sé/se, dé/de, té/te, sí/si, más/mas, and aún (= todavía) / aun (= incluso); the accented member is the stressed pronoun, verb, or adverb, the bare one the unstressed function word; also solo "alone" agreeing (volvió sola) vs. adverb solo/sólo "only" (accent optional), and assertive sí que (¡Sí que vendrá!) vs. rejoinder pero si (¡Pero si te oí!).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Tú siempre olvidas tu paraguas.',
      'Sé que se acuesta tarde.',
      'A mí me encanta mi barrio.',
      'Aún no he probado el té.',
      'Octavia volvió sola y solo quería descansar.',
      '—No vendrá. —¡Sí que vendrá!',
    ],
    examplesNegative: ['*Tu siempre olvidas tú paraguas.', '*Se que se acuesta tarde.'],
    commonErrors: [
      'Dropping the accent on the stressed member, writing "tu" for the pronoun tú or "se" for the verb sé.',
      'Hypercorrecting by accenting the unstressed member, producing "*tú paraguas" or "*mí casa".',
      'Writing aun for aún (= todavía) and vice versa, blurring "even" and "still".',
    ],
  },

  // ---------------------------------------------------------------------------
  // B1
  // ---------------------------------------------------------------------------
  {
    key: 'es-b1-present-subjunctive',
    // Measured 2026-08-19 (`audit:constructions`, ES sweep): 21/23 approved
    // clozes and 23/24 approved translations realized the volitional-trigger
    // frame alone, and every other construction this description names sat at
    // literally 0 — confirmed against all 148 approved rows by substring match,
    // not just the sample. Note the point already carried a person `coverageSpec`
    // with satisfied floors: an axis spec is no defence against construction
    // collapse, which is why the audit is deliberately spec-blind.
    //
    // Shares: the trigger frame is genuinely the commonest real usage, so it
    // keeps the plurality at 3/9 (~33%) rather than being levelled down to an
    // equal sixth. `indicative-after-a-lo-mejor` deliberately elicits the
    // INDICATIVE — the contrast is what stops learners over-applying the
    // subjunctive, and since #670 the validator is told which variant was
    // requested, so an indicative draft here is no longer judged off-point.
    constructionVariants: [
      {
        id: 'subj-after-trigger-verb',
        directive:
          'a que-clause in the subjunctive after a wish, doubt, emotion, or impersonal-judgement trigger (Quiero que vengas; Dudo que sea verdad; Me alegro de que estés aquí; Es importante que llegues a tiempo)',
        share: 3,
      },
      {
        id: 'subj-with-ojala',
        directive:
          'an independent wish introduced by ojalá (que) + present subjunctive (Ojalá que encuentres trabajo pronto; Ojalá haga sol mañana)',
      },
      {
        id: 'subj-with-quiza-tal-vez',
        directive:
          'quizá, quizás or tal vez followed by the present subjunctive to mark real uncertainty (Quizá venga mañana; Tal vez no sepan la respuesta)',
      },
      {
        id: 'indicative-after-a-lo-mejor',
        directive:
          'a lo mejor + the INDICATIVE, never the subjunctive — the exception that contrasts with quizá/tal vez (A lo mejor llueve esta tarde; A lo mejor no viene). The correct answer here is an indicative form.',
      },
      {
        id: 'noun-de-que-subj',
        directive:
          'an abstract noun + de que + present subjunctive (la esperanza de que llueva; el miedo de que se enteren; la posibilidad de que cierren)',
      },
      {
        id: 'fronted-el-hecho-de-que-subj',
        directive:
          'a fronted el hecho de que (or bare el que) clause in the subjunctive, placed before the main clause (El hecho de que no haya venido me molesta; El que digas eso me sorprende)',
      },
      {
        id: 'que-wish-command',
        directive:
          'an independent que-clause used as a wish or third-person command, with no main verb (¡Que te vaya bien!; Que entren de uno en uno; Que descanses)',
      },
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Present subjunctive',
    description:
      'Present subjunctive: forms (incl. inherited stem changes) after wish, doubt, emotion, and impersonal-judgement triggers (querer que, espero que, dudo que, es importante que), and in independent uses with ojalá (que) and quizá / tal vez — but a lo mejor takes the indicative (A lo mejor llueve). Also temer que, nouns + de que (la esperanza de que llueva), fronted el (hecho de) que, and que-wishes/commands (¡Que te vaya bien!; Que entre).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Espero que estés bien.',
      'Quiero que vengas a la fiesta.',
      'Ojalá que encuentres trabajo pronto.',
      'El hecho de que no haya venido me molesta.',
      'Que entren de uno en uno.',
      'Temo que sea demasiado tarde.',
    ],
    examplesNegative: ['*Espero que estás bien.'],
    commonErrors: [
      'Using the indicative after expressions that require subjunctive (querer que, esperar que).',
      'Forgetting the stem changes that carry over from the present indicative, or the extra nosotros/vosotros change of -ir stem-changers, e→i and o→u (sintamos, pidamos, durmamos).',
      'Failing to switch the e/o stem vowels in the yo form.',
      'Extending the subjunctive to a lo mejor ("*a lo mejor llueva" instead of "a lo mejor llueve"), which — unlike quizá / tal vez — takes the indicative.',
      'Using the subjunctive after quejarse de que or after me temo que meaning "I\'m afraid (= regret to say)", which take the indicative ("*me temo que sea tarde" instead of "me temo que es tarde").',
    ],
    prerequisiteKeys: ['es-a1-present-indicative-regular'],
    sentenceConstructionSuitable: true,
    conjugationSuitable: true,
  },
  {
    key: 'es-b1-conditional',
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Conditional simple',
    description:
      'Conditional simple: regular forms and the irregular stems shared with the future (tendría, haría, podría), used for polite requests (¿Podrías ayudarme?), modest opinions (yo diría que...), and advice (deberías + infinitive).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Yo diría que deberías consultar a un especialista antes de tomar esa decisión.',
      '¿Podrías ayudarme, por favor?',
    ],
    examplesNegative: ['*Deberías que consultes a un médico.'],
    commonErrors: [
      'Using the present or future tense instead of the conditional to soften a request (e.g. "¿Puedes ayudarme?" instead of "¿Podrías ayudarme?").',
      'Forgetting the irregular stems shared with the future (tendría, haría, podría).',
    ],
    sentenceConstructionSuitable: true,
    conjugationSuitable: true,
  },
  {
    key: 'es-b1-llevar-time-expressions',
    // Measured 2026-08-19 (`audit:constructions`): only llevar + gerund was
    // realized (4 rows); hace…que, hacía…que, tardar en, dentro de and the
    // completed-duration past were all at 0. The point teaches the CONTRAST
    // between still-ongoing and completed durations, and the pool only ever
    // showed the ongoing half.
    constructionVariants: [
      {
        id: 'llevar-period-gerund',
        directive:
          'llevar + a period + gerund for a still-ongoing duration (Llevo dos años estudiando alemán; Llevamos media hora esperando)',
        share: 2,
      },
      {
        id: 'hace-period-que-present',
        directive:
          'hace + a period + que + present indicative for a still-ongoing duration (Hace tres años que vivo aquí; Hace una semana que no llueve)',
      },
      {
        id: 'hacia-period-que-imperfect',
        directive:
          'the past-shifted hacía + a period + que + imperfect (Hacía años que no la veía; Hacía meses que no salíamos)',
      },
      {
        id: 'tardar-en-infinitive',
        directive:
          'tardar + en + infinitive for how long something takes (Tardé dos horas en llegar; El paquete tardó una semana en venir)',
      },
      {
        id: 'dentro-de-period',
        directive:
          'dentro de + a period for a point measured forward from now (Vuelvo dentro de dos semanas; El tren sale dentro de diez minutos)',
      },
      {
        id: 'past-tense-durante-period',
        directive:
          'a COMPLETED duration: a past tense + (durante) + a period, for something finished (Trabajé (durante) varios años en Madrid; Vivimos allí tres meses). Never llevar or hace…que + present here — those are only for still-ongoing events',
      },
    ],
    kind: 'grammar',
    name: 'Duration and time-span expressions',
    description:
      'Duration and time-span expressions: llevar + period + gerund (Llevo dos años estudiando), hace + period + que + present, its past form hacía + period + que + imperfect (Hacía años que no la veía), tardar + en + infinitive, and dentro de + period for time from now. Completed durations take a past tense + (durante) period (Trabajé (durante) años en Madrid) — llevar / hace…que + present only cover still-ongoing events (with a preterite: "ago").',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Llevo dos años estudiando español.',
      'Hace tres meses que vivo aquí.',
      'Tardamos casi tres horas en montar el armario nuevo.',
      'Dentro de dos semanas empezará el nuevo semestre.',
      'Hacía años que no veía a mi primo.',
      'Fue presidenta durante tres años.',
    ],
    examplesNegative: ['*He estudiado español por dos años.'],
    commonErrors: [
      'Calquing the English present perfect with "por" instead of using llevar or hace ... que.',
      'Mixing the gerund (llevo estudiando) with the infinitive ("*llevo estudiar").',
      'Mixing the tense pairs: for an ongoing state hace ... que takes the present (hace tres meses que vivo aquí) and hacía ... que the imperfect (hacía años que no la veía); hace ... que + preterite is correct but means "ago" (hace un año que lo vi).',
    ],
  },
  {
    key: 'es-b1-relative-clauses',
    kind: 'grammar',
    name: 'Relative clauses',
    description:
      'Restrictive relative clauses in the indicative: que vs quien (a quien for human objects: el chico a quien saludaste), donde with an expressed antecedent, and the restriction that proper names and tonic pronouns reject restrictive relatives. Also noun + que + infinitive (tengo cosas que hacer; but necesito algo para comer), and Verb–Subject order keeping que next to its antecedent (es el perro que compró mi amigo).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'El compañero a quien recomendé para el puesto empieza mañana.',
      'La vecina que me prestó el taladro se mudó la semana pasada.',
      'Volvimos al café donde nos conocimos hace diez años.',
      'Tengo muchas cosas que hacer antes del viaje.',
      'Así dice la carta que nos envió tu padre.',
    ],
    examplesNegative: [
      '*Juan que vive aquí es mi vecino.',
      '*Los hombres quienes dijeron eso mintieron.',
      '*Una chica hablando francés preguntó por ti.',
    ],
    commonErrors: [
      'Using "quien(es)" in a restrictive clause without a preceding preposition (e.g. "*los hombres quienes dijeron eso" instead of "que dijeron eso").',
      'Choosing "quien" for inanimate antecedents instead of "que".',
      'Attaching a restrictive relative clause directly after a proper name or tonic pronoun (e.g. "*Juan que vive aquí").',
      'Using a gerund to modify a noun, English-style ("*una chica hablando francés" instead of "una chica que habla francés").',
      'Keeping Subject-Verb order so the relative clause strands far from its antecedent ("*un señor compró la casa que había vivido en Florida" instead of "compró la casa un señor que había vivido en Florida").',
    ],
    sentenceConstructionSuitable: true,
  },
  {
    key: 'es-b1-nominalizers',
    // Measured 2026-08-19 (`audit:constructions`): article + que took 30 of 48
    // sampled rows and article + de 15. The ADJECTIVAL nominalizer (los viejos,
    // una rota, uno parecido) — the last sentence of the description, including
    // the un → uno shift — had 1 row per cell.
    //
    // Two of the audit's proposals are REJECTED. `gender-number-agreement` is
    // what the `number` coverageSpec below already floors, and it is a property
    // every nominalizer row realizes. `anti-calque-el-uno-de` names a
    // prohibition (*el uno de) that a correct draft cannot realize, and its
    // directive asked for an error-correction format these exercise types do not
    // have. The spec is KEPT; all three variants are number-free.
    //
    // Measured 2026-09-13 on prod: 15 of the 38 approved article + de rows
    // (39%) name `mi hermana` as the owner, and 11 more another person (`mi
    // madre`, `mi amigo`). The
    // frequency seed of that era was absorbed into the OMITTED noun (batería,
    // academia → "my phone battery", "my school bag") while the de-phrase stayed
    // free and collapsed onto "mine vs my sister's". Those rows predate the
    // variants, but the directive below then quoted `la de mi hermana` as its
    // own example, and a variant draft carries no seed at all. Each draft is a
    // separate call (`buildGenerationUserPrompt` runs per ordinal), so "vary
    // across drafts" would be inert — the directive instead forbids reusing its
    // examples and a family-member owner within the single draft it steers.
    constructionVariants: [
      {
        id: 'article-de-nominalizer',
        directive:
          'article + de standing in for an omitted noun, the article agreeing with that noun — what follows de may be a named person, a place, a time, or a material or flavour (Mi coche es más rápido que el de Marta; La de la esquina está cerrada; Prefiero los de ayer; Quiero el de chocolate); invent your own de-phrase rather than reusing these, and do not make it a family member',
        share: 3,
      },
      {
        id: 'article-que-nominalizer',
        directive:
          "article + que for 'the one(s) that', the article agreeing with the omitted noun (Prefiero el que compramos; La que está fuera es mía; los que llegaron tarde)",
        share: 3,
      },
      {
        id: 'adjective-nominalizer',
        directive:
          'a determiner + ADJECTIVE standing for a full noun phrase, with masculine un becoming uno (Los viejos ya no funcionan; Tengo una rota; Busco uno parecido)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        // el que/la de agree in number with the omitted noun (los que /
        // las de); gender is not an axis, number is the pinnable half. Pool
        // audit 2026-07-17: 100% singular across both cells.
        { name: 'number', floors: { singular: 8, plural: 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Nominalizers el de / el que ("the one...")',
    description:
      'Article + de standing for an omitted noun (mi coche y el de Juan, los de ayer) and article + que for "the one(s) that" (prefiero el que compramos, la que está fuera), agreeing in gender and number with the omitted noun; blocks the English calque *el uno de / *uno que. Adjectives also nominalize with a determiner (los viejos, una rota) — masculine un becomes uno (uno parecido).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Mi móvil es más viejo que el de mi madre.',
      'Estas galletas son las que compramos ayer.',
      'Los de la primera fila no ven bien.',
      'No quiero este bolso; prefiero uno parecido pero más barato.',
    ],
    examplesNegative: ['*Mi móvil es más viejo que el uno de mi madre.'],
    commonErrors: [
      'Calquing English "the one of", producing "*el uno de Juan" instead of "el de Juan".',
      'Failing to make the article agree with the omitted noun, producing "*el que compramos" for a feminine noun like camisa instead of "la que compramos".',
      'Using neuter lo de / lo que when a specific gendered noun is omitted, producing "*lo que está fuera" for "la que está fuera" when referring to la silla.',
    ],
    prerequisiteKeys: ['es-b1-relative-clauses'],
  },
  {
    key: 'es-b1-passive-se',
    kind: 'grammar',
    name: 'Passive and impersonal "se"',
    description:
      'The "se" construction for passive ("se venden libros") and impersonal generalisations ("se vive bien aquí"). With a human object impersonal se takes le/les (Se le nota cansada), and pronominal verbs use uno instead, since two se cannot co-occur (Uno se levanta temprano).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Se venden coches usados.',
      'En España se cena tarde.',
      'Se les ve contentos.',
      'Se tienen que resolver varios problemas.',
    ],
    examplesNegative: ['*Coches usados son vendidos aquí.'],
    commonErrors: [
      'Using the English-style "ser + past participle" passive where "se" is more idiomatic.',
      'Failing to make the verb agree with the plural noun in passive-se ("*se vende coches").',
      'Doubling se to make a pronominal verb impersonal ("*se se levanta temprano" instead of "uno se levanta temprano").',
    ],
    // Sub-inspection 2026-08-08 (prod, 100 approved rows read directly — this
    // point is invisible to the answer-frequency sweep because every answer IS
    // `se`). Result: collapsed. All 100 rows are passive se or impersonal se,
    // and 94 of them open with the same "En este/esta X …" locative frame.
    // The two remaining described sub-uses appear ZERO times: not one row uses
    // impersonal se with a human object (se le/les), and not one uses uno with
    // a pronominal verb. Butt & Benjamin 32.4 (passive se and its agreement),
    // 32.6.2-32.6.3 (impersonal se, always singular), 32.5 + 32.6.3 note 2
    // (the 'special' construction: human direct object takes le/les), 30.11
    // (uno is obligatory because two ses cannot co-occur).
    constructionVariants: [
      {
        id: 'passive-se-agreeing',
        directive:
          'passive se with the verb AGREEING with the thing acted on, which is the grammatical subject (Se venden coches usados; Se alquila una habitación)',
        share: 3,
      },
      {
        id: 'impersonal-se-singular',
        directive:
          'impersonal se for what people in general do, verb always SINGULAR and no noun subject (En España se cena tarde; Aquí se vive bien)',
      },
      {
        id: 'impersonal-se-human-object',
        directive:
          'impersonal se acting on a specific HUMAN object, which takes le/les (Se le nota cansada; Se les ve contentos)',
      },
      {
        id: 'uno-with-pronominal-verb',
        directive:
          'uno/una + an already pronominal verb, since two ses cannot co-occur (Uno se levanta temprano; Una se cansa de repetirlo)',
      },
    ],
  },
  {
    key: 'es-b1-impersonal-plural',
    kind: 'grammar',
    name: 'Impersonal third-person plural for unspecified agents',
    description:
      'Agentless third-person plural for unspecified people: dicen que... (people say), llaman a la puerta (someone is at the door), me robaron la cartera (my wallet was stolen) — the everyday alternative to a passive, used even when only one unknown person acted. Related generics: uno/una + 3sg verb (Uno nunca sabe; una for female speakers) and informal impersonal tú (Si lo piensas, es increíble); uno/se preferred in formal register.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Dicen que va a llover mañana.',
      'Me robaron la cartera en el metro.',
      'Te llaman por teléfono.',
      'Uno nunca sabe qué puede pasar.',
    ],
    examplesNegative: ['*Mi cartera fue robada en el metro.'],
    commonErrors: [
      'Forcing a ser-passive where Spanish prefers the impersonal plural, producing "*mi cartera fue robada" instead of "me robaron la cartera".',
      'Inserting ellos, which cancels the impersonal reading — "ellos dicen que..." points at specific people; the impersonal is bare "dicen que...".',
      'Using the singular for an unknown agent, producing "*llama a la puerta" instead of "llaman a la puerta" when the caller is unidentified.',
    ],
    // Pool audit 2026-08-08 (prod): 43/50 clozes answered `Dicen`, 49/50
    // translations were `Dicen que…`; the uno/una and impersonal-tú generics the
    // description promises appeared zero times. Butt & Benjamin 32.7.3
    // (impersonal 3pl), 32.7.1 (uno/una), 32.7.2 (impersonal tú), 32.2.3a
    // (active 3pl as the everyday alternative to a ser-passive).
    constructionVariants: [
      {
        id: 'hearsay-dicen-que',
        directive:
          'a hearsay report the speaker has not verified — bare 3pl reporting verb + que (Dicen que va a llover)',
        share: 3,
      },
      {
        id: 'unknown-agent-event',
        directive:
          'an event whose agent is unknown and unnamed — 3pl with no subject (Llaman a la puerta; Te llaman por teléfono)',
      },
      {
        id: 'adversity-experiencer',
        directive:
          'a mishap the speaker suffered, with the victim as a dative/accusative clitic — 3pl where English would use a passive (Me robaron la cartera en el metro)',
      },
      {
        id: 'uno-generic',
        directive:
          'the uno/una + 3sg generic for a truth about people in general (Uno nunca sabe qué puede pasar); use una when the speaker is female',
      },
      {
        id: 'impersonal-tu',
        directive:
          'informal impersonal tú addressing people in general, not the listener (Si lo piensas, es increíble)',
      },
    ],
    prerequisiteKeys: ['es-b1-passive-se'],
  },
  {
    key: 'es-b1-reciprocal-se',
    coverageSpec: {
      axes: [
        // nos vs se reciprocals (commonError '*mi hermano y yo me ayudamos'
        // → nos ayudamos); reciprocals need plural subjects, so partial
        // floors — 1pl/3pl only.
        { name: 'person', floors: { '1pl': 8, '3pl': 8 } },
      ],
    },
    kind: 'grammar',
    name: 'Reciprocal se (each other)',
    description:
      'Plural reflexive pronouns nos/os/se with a reciprocal "each other" reading (nos escribimos, se quieren, ¿os conocéis?), disambiguated from the plain reflexive reading with el uno al otro / la una a la otra or entre sí when needed (se miraron el uno al otro).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Nos escribimos todas las semanas.',
      'Mis padres se conocieron en la universidad.',
      'Las hermanas se ayudan la una a la otra.',
    ],
    examplesNegative: ['*Mis padres conocieron en la universidad.', '*Mi hermano y yo me ayudamos.'],
    commonErrors: [
      'Dropping the pronoun, producing "*mis padres conocieron en 1990" instead of "mis padres se conocieron en 1990".',
      'Calquing English "each other" as an object phrase without se, producing "*ellos quieren el uno al otro" instead of "se quieren (el uno al otro)".',
      'Using a singular pronoun with a plural reciprocal subject, producing "*mi hermano y yo me ayudamos" instead of "nos ayudamos".',
    ],
    prerequisiteKeys: ['es-a2-reflexive-verbs'],
  },
  {
    key: 'es-b1-futuro-simple',
    // Measured 2026-08-19 (`audit:constructions`): the future of probability —
    // half of what the description claims, and the reading behind the point's
    // own examplesPositive "¿Qué hora es? — Serán las once" — was 0 of 24. The
    // pool taught the tense only as a statement about the future.
    //
    // The `person` coverageSpec below is KEPT: regular/irregular stems and the
    // epistemic reading are all orthogonal to person.
    constructionVariants: [
      {
        id: 'futuro-simple-regular',
        directive:
          'the regular future — the whole infinitive plus -é/-ás/-á/-emos/-éis/-án, accents included (Mañana hablaré con mi jefe; Comeremos a las dos)',
        share: 3,
      },
      {
        id: 'futuro-simple-irregular',
        directive:
          'an irregular future stem: tendr-, saldr-, sabr-, podr-, har-, dir-, pondr-, vendr-, querr-, valdr-, cabr-, habr-, or a compound that keeps it — mantendr-, obtendr-, propondr-, deshar- (El lunes tendremos una reunión; ¿Cuánto valdrá el piso?; No cabremos todos en el coche)',
        share: 3,
      },
      {
        id: 'futuro-probabilidad',
        directive:
          'the EPISTEMIC future — a guess about the PRESENT, not a statement about the future (¿Qué hora es? — Serán las once; No contesta, estará durmiendo)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Future simple',
    description:
      'Futuro imperfecto: regular endings on the infinitive (hablaré, comerás) and the irregular stems tendr-, saldr-, sabr-, podr-, har-, dir-, valdr-, cabr-, habr-, kept by compounds (mantendré, propondré); absolute future statements and the future of probability (Serán las once).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['Mañana iré al médico a primera hora.', '¿Qué hora es? — Serán las once.'],
    examplesNegative: ['*Mañana teneré una reunión importante.'],
    commonErrors: [
      'Regularising irregular stems ("*teneré", "*saliré", "*valeré", "*caberé" instead of "tendré", "saldré", "valdré", "cabré"), including in compounds ("*manteneré" instead of "mantendré").',
      'Reaching for ir a + infinitive in formal writing where the simple future is expected.',
      'Missing the written accent on the endings ("*hablare" instead of "hablaré").',
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    conjugationSuitable: true,
  },
  {
    key: 'es-b1-pluperfect',
    kind: 'grammar',
    name: 'Pluperfect (past perfect)',
    description:
      'Pluperfect: había + past participle for an event completed before another past reference point (Cuando llegamos ya se había ido), contrasted with the simple preterite for the later event.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Cuando llegamos a la estación, el tren ya había salido.',
      'Nos dimos cuenta de que ya habíamos visto esa película.',
    ],
    examplesNegative: ['*Cuando llegamos a la estación, el tren ya salió antes.'],
    commonErrors: [
      'Using the simple preterite for the earlier of two past events instead of the pluperfect ("*el tren ya salió" instead of "ya había salido").',
      'Forming the pluperfect with "ser" or "estar" instead of "haber".',
      'Inflecting the past participle for gender or number after haber ("*había salida").',
    ],
    prerequisiteKeys: ['es-a2-preterito-perfecto'],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
  },
  {
    key: 'es-b1-past-narration',
    // Measured 2026-08-19 (`audit:constructions`): al + infinitivo, the third
    // construction the description names and the subject of the point's third
    // commonError, had 1 row across 46 classified. The translation cell also
    // ran 13 of 22 on the conato pattern, so its two cells collapsed onto
    // different single constructions rather than the same one.
    constructionVariants: [
      {
        id: 'imperfecto-indefinido-interplay',
        directive:
          'the imperfecto carrying the background and the indefinido the event that interrupts or advances it, in the same sentence (Iba por la calle cuando de repente me encontré con Ana)',
        share: 3,
      },
      {
        id: 'conato-iba-a-infinitive-interrupted',
        directive:
          'the conato: iba a + infinitive for an intention cut short by a preterite event — the imperfect of ir, never the preterite (Iba a salir de casa cuando sonó el teléfono)',
        share: 2,
      },
      {
        id: 'al-infinitivo-simultaneous',
        directive:
          "al + infinitive for 'on/when doing X' where a finite cuando-clause would be less idiomatic, with a main clause in the indefinido (Al llegar a la oficina, vi que las luces estaban encendidas)",
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Past narration: imperfecto/indefinido interplay',
    description:
      'Narrating in the past: imperfecto for background and indefinido for foregrounded events (Iba por la calle y me encontré con Ana), conato with iba a + infinitive interrupted by a preterite (Iba a salir cuando sonó el teléfono), and al + infinitivo for "on/when doing X" (Al llegar, lo vi).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Iba por la calle cuando de repente me encontré con Ana.',
      'Iba a salir de casa cuando sonó el teléfono.',
      'Al llegar a la oficina, vi que las luces ya estaban encendidas.',
    ],
    examplesNegative: ['*Iba por la calle cuando de repente me encontraba con Ana.'],
    commonErrors: [
      'Using the imperfect for a punctual, plot-advancing event instead of the indefinido ("*me encontraba con Ana" instead of "me encontré con Ana").',
      'Using the preterite of ir a + infinitive instead of the imperfect for an interrupted intention ("*fui a salir cuando sonó" instead of "iba a salir cuando sonó").',
      'Using a finite clause instead of al + infinitivo when the subjects match ("*cuando llegué, lo vi" instead of the more idiomatic "al llegar, lo vi").',
    ],
  },
  {
    key: 'es-b1-preterite-imperfect-meaning',
    // Measured 2026-08-19 (`audit:constructions`): 25 of 48 sampled rows were
    // saber (supe/sabía). tener and estar — both named in the description —
    // were 0 of 48, and conocer, the pair every course opens this point with,
    // had 3 rows per cell.
    //
    // The audit proposed a `coverageSpec` on a new `verb` axis. Declared as
    // constructionVariants instead: each verb here is a distinct MEANING
    // contrast this point exists to teach rather than lexical variety, the
    // variants need no new coverage axis (a new axis name has to be threaded
    // through `renderCoverageBlock` and `legalAxesFor` by hand), and the
    // variant directive is a per-draft MUST where a floor is only a deficit
    // signal. conocer and saber keep the larger shares as the canonical pair.
    constructionVariants: [
      {
        id: 'conocer-pret-vs-imperf',
        directive:
          'conocer: conocí = met for the first time, conocía = already knew (Conocí a mi mejor amiga en 2015; No conocía a nadie en la fiesta)',
        share: 2,
      },
      {
        id: 'saber-pret-vs-imperf',
        directive:
          'saber: supe = found out at a moment, sabía = knew as an ongoing state (Lo supe ayer por tu hermana; No sabía que vivías aquí)',
        share: 2,
      },
      {
        id: 'poder-pret-vs-imperf',
        directive:
          'poder: pude = managed to on a specific occasion, podía = was able to / had the capacity (Al final pude abrir la puerta; De joven podía correr diez kilómetros)',
      },
      {
        id: 'querer-neg-pret-vs-imperf',
        directive:
          'negated querer: no quise = refused, an acted-on decision, vs. no quería = did not want to, an unacted desire (No quiso firmar el contrato; No quería molestarte, por eso no llamé)',
      },
      {
        id: 'tener-pret-vs-imperf',
        directive:
          'tener: tuve = got, received, or had to at a moment, tenía = had as a standing state (Tuve una noticia estupenda ayer; Tenía dos hermanos mayores)',
      },
      {
        id: 'estar-pret-vs-imperf',
        directive:
          'estar: estuvo = a state finally reached, typical after hasta que / una vez que, vs. estaba = was, ongoing (No descansó hasta que estuvo delante de mí; Estaba muy cansada aquella tarde)',
      },
    ],
    kind: 'grammar',
    name: 'Meaning-changing preterite vs. imperfect',
    description:
      'State verbs whose English translation shifts with the past-tense choice: conocí (met) / conocía (knew), supe (found out) / sabía (knew), pude (managed) / podía (was able to), no quise (refused) / no quería (did not want to), tuve (got, received) / tenía (had), estuvo (a state finally reached, after hasta que / una vez que) / estaba (was).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Conocí a mi mejor amiga en 2015.',
      'No sabía que vivías aquí; lo supe ayer.',
      'Quise ayudarla, pero no pude.',
      'No descansó hasta que estuvo delante de mí.',
    ],
    examplesNegative: ['*Conocía a mi mejor amiga en una fiesta en 2015.'],
    commonErrors: [
      'Using the imperfect for the first encounter or the moment of finding out, producing "*conocía a Juan en la fiesta" instead of "conocí a Juan en la fiesta".',
      'Using the preterite for an ongoing state, producing "*supe la respuesta durante años" instead of "sabía la respuesta".',
      'Missing that no quise means refusal, rendering every "did not want to" as "no quise" even where "no quería" (an unacted desire) is meant.',
    ],
    prerequisiteKeys: ['es-b1-past-narration'],
  },
  {
    key: 'es-b1-imperative-negative-pronouns',
    // Every cloze on this point MUST hand the learner the verb as a
    // parenthetical infinitive — the target is the mood + clitic placement, so
    // the lexeme is never what is being tested. Enforced deterministically by
    // `applyDeterministicChecks`, NOT left to the validator's "does the stem
    // entail the verb?" call, which is the judgment that failed at the margin
    // (see `requiresLexemeHint` on the GrammarPoint type for the row).
    // The affirmative half already does this in 92% of approved rows because
    // the accented form (`Dáselas`) is unguessable without it; the negative
    // half had no forcing function and sat at 31%.
    requiresLexemeHint: true,
    // NO coverageSpec — deliberately. This point carried a polarity axis
    // (affirmative 8 / negative 10, added 2026-07-17) until the
    // constructionVariants below were authored on 2026-08-08. The two
    // mechanisms cannot coexist HERE, because every one of these four variants
    // hard-codes a polarity: `renderCoverageBlock` emits "The target sentence
    // MUST be <polarity>" for every ordinal on a spec'd cell, the variant
    // directive emits its own "MUST use the following sub-construction",
    // and the two are concatenated into the same per-draft user prompt
    // (packages/ai/src/generation-prompts.ts) from two seeders that never
    // consult each other — `pickVariantSeeds` reads variant coverage,
    // `coverageTargets` come from the coverageSpec deficit. Drafts would carry
    // a self-contradictory MUST/MUST pair and the model would silently drop
    // one, corrupting that mechanism's measured coverage.
    // The variants subsume the floors the spec existed to enforce: at the B1
    // cloze target of 50 the rotation yields ~33 negative / ~17 affirmative,
    // far above the old 10 / 8. Do NOT restore the spec while these variants
    // stand. (A coverageSpec on an axis NO variant encodes — person, number —
    // remains fine; the defect is the overlap, not the coexistence.)
    kind: 'grammar',
    name: 'Negative imperative and clitic pronoun placement',
    description:
      'Negative imperative formed with the present subjunctive plus proclitic pronouns (No te vayas, No me lo digas), contrasted with enclisis on the affirmative imperative, including multi-clitic forms with a written accent (díselo, dámelas).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['No te vayas todavía.', 'Díselo a tu hermana, no se lo ocultes.'],
    examplesNegative: ['*No vete todavía.'],
    commonErrors: [
      'Attaching the pronoun to a negative imperative instead of placing it before the verb ("*no vete" instead of "no te vayas").',
      'Using the plain affirmative imperative form after "no" instead of switching to the subjunctive ("*no ven" instead of "no vengas").',
      'Dropping the written accent when two pronouns are added to an affirmative imperative ("*diselo" instead of "díselo").',
    ],
    // Butt & Benjamin 21.3 (negative imperative = present subjunctive), 21.4 +
    // 14.3.2 (proclisis after no, enclisis on the affirmative), 14.5 + 21.4
    // (two-clitic clusters and the written accent they force), 14.9.1 (le → se
    // before lo/la). Splits are by clitic count as well as polarity because the
    // one- vs. two-clitic contrast is what carries the accent rule.
    // The negative half takes share 3, matching both the point's headline and
    // the direction of the polarity coverageSpec above; the affirmative floor
    // of 8 stays comfortably reachable (B1 cloze target 50 × 1/3 ≈ 16).
    constructionVariants: [
      {
        id: 'negative-single-clitic',
        directive:
          'no + present subjunctive with ONE proclitic pronoun before the verb (No te vayas todavía; No lo toques)',
        share: 3,
      },
      {
        id: 'negative-double-clitic',
        directive:
          'no + present subjunctive with TWO proclitics in the order indirect-then-direct (No me lo digas; No se lo ocultes a tu hermana)',
      },
      {
        id: 'affirmative-single-enclitic',
        directive:
          'affirmative tú imperative with exactly ONE pronoun attached to the end (Llámame mañana; Siéntate aquí)',
      },
      {
        id: 'affirmative-double-enclitic-accent',
        directive:
          'affirmative imperative with TWO enclitics, which forces a written accent on the stressed syllable (Díselo; Dámelas)',
      },
    ],
    prerequisiteKeys: ['es-a2-imperative-affirmative'],
  },
  {
    key: 'es-b1-subjunctive-adverbial',
    // Measured 2026-08-19 (`audit:constructions`): antes de que took 29 of 48
    // sampled rows. sin que — the last construction the description names, with
    // its own commonError about the sin/sin que subject split — was 0, and
    // después de que 0.
    constructionVariants: [
      {
        id: 'cuando-future-subjunctive',
        directive:
          'cuando + present subjunctive for an event still to come, never the future indicative (Te llamaré cuando llegue a casa; Cuando termines, avísame)',
        share: 3,
      },
      {
        id: 'antes-de-que-subjunctive',
        directive:
          'antes de que + subjunctive, which takes the subjunctive whatever the time reference (Llámame antes de que salgas; Terminó antes de que llegáramos)',
        share: 2,
      },
      {
        id: 'despues-de-que-subjunctive',
        directive:
          'después de que + subjunctive with future reference (Te escribiré después de que termine la reunión)',
      },
      {
        id: 'para-que-subjunctive',
        directive:
          'para que + subjunctive for purpose, requiring TWO different subjects — with one subject Spanish uses para + infinitive instead (Te lo explico para que lo entiendas)',
        share: 2,
      },
      {
        id: 'sin-que-subjunctive',
        directive:
          "sin que + subjunctive for 'without someone doing something', again with two different subjects — same-subject sentences take sin + infinitive (Salió sin que nadie lo viera)",
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Subjunctive in adverbial clauses',
    description:
      'Subjunctive in temporal clauses with future reference (cuando llegues, not *cuando llegarás), antes de que and después de que + subjunctive, purpose clauses with para que + subjunctive, and sin que + subjunctive for "without (someone) doing" (Salió sin que nadie lo viera).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['Te llamaré cuando llegue a casa.', 'Te lo explico para que lo entiendas.', 'Salió sin que nadie lo viera.'],
    examplesNegative: ['*Te llamaré cuando llegaré a casa.', '*Salió sin que nadie lo vio.'],
    commonErrors: [
      'Using the future indicative after "cuando" with future reference instead of the present subjunctive ("*cuando llegaré" instead of "cuando llegue").',
      'Using the indicative after "antes de que", which always requires the subjunctive.',
      'Using "para" + infinitive instead of "para que" + subjunctive when the clauses have different subjects.',
      'Using the indicative after "sin que" ("*sin que nadie lo vio"), or using "sin que" at all when the subjects match, where "sin" + infinitive is required (salí sin despedirme).',
    ],
    prerequisiteKeys: ['es-b1-present-subjunctive'],
  },
  {
    key: 'es-b1-influence-verbs-infinitive',
    kind: 'grammar',
    name: 'Dejar, permitir, hacer + infinitive',
    description:
      'Influence and causation with an object clitic + infinitive: dejar (no me dejan salir), permitir (le permitieron entrar), prohibir (le prohibieron fumar), and causative hacer (me hizo llorar). With an intransitive infinitive dejar/hacer take lo/la (la hice bajar, lo dejaron ir), le/les when it has its own object (le dejaron comprar un helado); interchangeable with que + subjunctive (le permitieron que entrara), never que + indicative.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Mis padres no me dejan salir entre semana.',
      'El médico le prohibió fumar.',
      'Esa película siempre me hace llorar.',
    ],
    examplesNegative: ['*Mis padres no dejan que salgo.', '*Me hace a llorar.'],
    commonErrors: [
      'Using que + indicative after an influence verb, producing "*no dejan que salgo" instead of "no dejan que salga" or "no me dejan salir".',
      'Inserting a before the infinitive after hacer, producing "*me hace a llorar" instead of "me hace llorar".',
      'Dropping the clitic when a specific person is meant: "mis padres no dejan salir" makes the permission generic (nobody may go out), not "mis padres no me dejan salir" (they don\'t let me go out).',
    ],
    prerequisiteKeys: ['es-b1-present-subjunctive'],
  },
  {
    key: 'es-b1-reported-speech',
    kind: 'grammar',
    name: 'Reported speech: backshift, no-shift, and reported commands',
    description:
      'Indirect statements shifting present to imperfect under a past-tense reporting verb (Dijo que tenía sueño), and reported commands with que + present subjunctive (Dice que te sientes; after a past verb, imperfect: Dijo que te sentaras). A present-zone reporting verb takes no shift — notably the perfect, which counts as a present (Juan ha dicho que viene) — but after a past one Spanish normally shifts even when the statement still holds.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Dijo que tenía mucho sueño.',
      'El profesor dice que hagamos los deberes.',
      'Juan ha dicho que viene.',
    ],
    examplesNegative: ['*Dijo que tiene mucho sueño.', '*Ha dicho que venía.'],
    commonErrors: [
      'Keeping the present tense in the reported clause after a past-tense reporting verb ("*dijo que tiene sueño" instead of "dijo que tenía sueño") — Spanish is stricter than English here, and keeps the shift even when the reported fact is still true.',
      'Over-applying the shift to a present-zone reporting verb, backshifting after the perfect ("*ha dicho que venía" instead of "ha dicho que viene" when he is still on his way).',
      'Reporting a command with the infinitive instead of que + present subjunctive ("*dice hacer los deberes" instead of "dice que hagamos los deberes").',
      'Using the indicative for a reported command instead of switching to the subjunctive ("*dice que vienes" instead of "dice que vengas" when relaying an order).',
    ],
    // Butt & Benjamin 17.8 (past-with-past agreement is stricter than English:
    // "?Juan dijo que viene" is careless even when the arrival is still
    // awaited; the present is licensed by the PERFECT — "Juan ha dicho que
    // viene"), 20.8a + 20.8d (present and perfect reporting verbs both take the
    // present subjunctive for a relayed order), 37.4.1 (que is obligatory, and
    // covers the English personal infinitive "he told me to come").
    // Splits are by reporting-verb tense zone, which is what actually licenses
    // or forbids the shift, crossed with statement vs. order. Backshift keeps
    // share 3 — it is the point's headline — while the two present-zone
    // constructions, previously 1/99 and 0/99 of the approved pool, get a
    // floor they can reach (~17 and ~8 at the B1 target of 50). It is no
    // longer the point's NAME: leaving "present-to-past" in the title made the
    // validator veto the other two variants outright (see the 2026-08-18
    // follow-up in the changelog above).
    // Reported QUESTIONS are not a variant here: es-b1-indirect-questions owns
    // them (book ledger 37.4.5), and past commands + future/preterite backshift
    // belong to es-b2-reported-speech-backshift.
    constructionVariants: [
      {
        id: 'past-report-imperfect-backshift',
        directive:
          'a past-tense reporting verb (dijo/dijeron/contó/comentó/aseguró) + que + a reported present that must shift to the IMPERFECT (Dijo que tenía mucho sueño; Nos contó que el piso no estaba libre)',
        share: 3,
      },
      {
        id: 'present-report-command-subjunctive',
        directive:
          'a relayed ORDER or request rather than a statement: a present-zone reporting verb (dice/dicen/pide/ha dicho) + que + PRESENT SUBJUNCTIVE (El profesor dice que hagamos los deberes; Mi madre dice que no salgas todavía) — never the indicative, never a bare infinitive',
        share: 2,
      },
      {
        id: 'perfect-report-present-retained',
        directive:
          'a PERFECT reporting verb (ha dicho / ha comentado / ha avisado), which counts as a present tense, so the reported present is KEPT and not shifted, the event being still pending or still true (Juan ha dicho que viene; Ha dicho que está en casa)',
      },
    ],
  },
  {
    key: 'es-b1-deber-obligation-probability',
    // Measured 2026-08-19 (`audit:constructions`): 39 of 48 sampled rows were
    // deber de + infinitivo (probability) and only 5 were plain deber
    // (obligation) — the pool inverted the very contrast this point is named
    // for, and the commonError it exists to prevent is using deber de FOR
    // obligation. Softened deberías had 1 row and epistemic poder 0.
    constructionVariants: [
      {
        id: 'deber-infinitivo-obligation',
        directive:
          'plain deber + infinitive for an OBLIGATION or duty, with no de (Debes terminar el informe antes del viernes; Los pasajeros deben abrocharse el cinturón)',
        share: 3,
      },
      {
        id: 'deber-de-infinitivo-probability',
        directive:
          'deber de + infinitive for PROBABILITY or conjecture about a present fact (Deben de ser las cinco ya; Debe de estar enfermo, no ha venido)',
        share: 3,
      },
      {
        id: 'deberias-softened-advice',
        directive:
          'the conditional deberías/debería + infinitive for softened advice rather than a flat obligation (Deberías descansar más si estás cansado)',
        share: 2,
      },
      {
        id: 'modal-haber-participle-past',
        directive:
          'a modal — deber, deber de, poder — + haber + participle for PAST reference (Debería haberlo hecho la semana pasada; Deben de haber salido ya)',
        share: 2,
      },
      {
        id: 'poder-epistemic-probability',
        directive:
          'epistemic poder/podría + infinitive for speculation about what may be the case (No contesta; podría estar durmiendo todavía)',
      },
    ],
    kind: 'grammar',
    name: 'Deber + infinitivo vs. deber de + infinitivo',
    description:
      'The contrast between deber + infinitive for obligation (Debes terminar el informe) and deber de + infinitive for probability or conjecture (Deben de ser las cinco), plus deberías for softened advice. Epistemic poder also speculates (Podría ser tu tía), and modal + haber + participle covers past reference (Debería haberlo hecho / Lo debería haber hecho).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Debes terminar el informe antes del viernes.',
      'Deben de ser las cinco ya.',
      'No contesta; podría estar durmiendo todavía.',
      'Debería haberlo hecho la semana pasada.',
    ],
    examplesNegative: ['*Debes de terminar el informe antes del viernes.'],
    commonErrors: [
      'Using "deber de" for obligation instead of plain "deber" ("*debes de terminar" instead of "debes terminar").',
      'Over-correcting the distinction: plain deber for probability (debe ser tarde) is widespread and accepted, although deber de is preferred for conjecture — only deber de for obligation is non-standard.',
      'Missing the register difference in advice: the conditional deberías softens it ("deberías hacer ejercicio"), while the plain present debes is a firmer, more direct recommendation ("debes hacer ejercicio").',
    ],
  },
  {
    key: 'es-b1-aspectual-periphrases',
    // Measured 2026-08-19: seguir + gerundio (8) and estar a punto de (7) took
    // the pool; ponerse a, quedarse/acabar + gerundio and resultative tener +
    // participle were 0 and dejar de had 1.
    constructionVariants: [
      {
        id: 'dejar-de-infinitivo',
        directive:
          'dejar de + infinitive for stopping an action (Dejé de fumar hace un año; No dejes de llamarme)',
      },
      {
        id: 'ponerse-a-infinitivo',
        directive:
          'ponerse a + infinitive for suddenly starting an action (Se puso a llover; Se puso a gritar sin motivo)',
      },
      {
        id: 'estar-a-punto-de-infinitivo',
        directive:
          'estar a punto de + infinitive for something about to happen (Estaba a punto de salir cuando llamaste)',
      },
      {
        id: 'seguir-gerundio',
        directive:
          'seguir (or continuar) + gerundio for an action still going on (Sigo estudiando alemán; Continúa lloviendo)',
      },
      {
        id: 'quedarse-acabar-gerundio',
        directive:
          'quedarse or acabar + gerundio for how something ended up (Me quedé ayudándolos hasta tarde; Acabó cediendo)',
      },
      {
        id: 'tener-participle-agreement',
        directive:
          'resultative tener + a past participle AGREEING with the object (Ya tengo compradas las entradas; Tenemos hechos los deberes)',
      },
    ],
    kind: 'grammar',
    name: 'Aspectual periphrases: dejar de, ponerse a, estar a punto de, seguir + gerundio',
    description:
      'Aspectual periphrases dejar de + infinitivo (to stop doing), ponerse a + infinitivo (to start doing), estar a punto de + infinitivo (to be about to; also estar para + infinitivo), and seguir + gerundio (to keep on doing). Also quedarse/acabar + gerundio (Me quedé ayudándolos; Acabó cediendo) and resultative tener + agreeing participle (Ya tengo compradas las entradas).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Dejé de fumar hace dos años.',
      'Se puso a llorar en cuanto se enteró de la noticia.',
      'Estábamos a punto de salir cuando empezó a llover.',
      'Sigue trabajando en la misma empresa desde 2010.',
      'Acabarás haciendo lo que ella diga.',
      'Ya tengo compradas las entradas para el concierto.',
    ],
    examplesNegative: ['*Dejé fumar hace dos años.'],
    commonErrors: [
      'Dropping the preposition "de" after "dejar" ("*dejé fumar" instead of "dejé de fumar").',
      'Following "seguir" with the bare infinitive instead of the gerund ("*sigue trabajar" instead of "sigue trabajando").',
      'Confusing the inceptive "ponerse a + infinitivo" (to start doing) with "volver a + infinitivo" (to do again), producing the wrong aspectual meaning.',
      'Leaving the participle invariable in resultative tener + participle ("*tengo comprado las entradas" instead of "tengo compradas las entradas").',
    ],
  },
  {
    key: 'es-b1-verb-preposition-regime',
    // Measured 2026-08-19 (`audit:constructions`): 34 of 48 sampled rows were a
    // verb + preposition pair. The adjective and noun regimes the description
    // also names were 0 of 48, as was the preposition retained before a
    // que-clause — the queísmo commonError this point is largely written for.
    //
    // The axis is the CATEGORY that governs the preposition, and the two
    // complement shapes are split from it: `verb-prep-regime` takes a noun
    // complement, `prep-infinitive-not-gerund` is where the complement is a
    // verb. Without that split the two overlap on every row like "se negó a
    // firmar" and the classifier can only label one of them. `dequeismo` (from
    // the audit's enumeration) is REJECTED as a variant: it names an error to
    // avoid rather than a construction a draft can realize; it rides in the
    // `prep-retained-before-que` directive instead.
    constructionVariants: [
      {
        id: 'verb-prep-regime',
        directive:
          'the fixed prepositional regime of a verb with a NOUN complement — hablar de, pensar en, soñar con, depender de, casarse con, saber/oler a, contar con (Siempre habla de sus viajes; Anoche soñé con mi antiguo colegio). Not jugar a, which has its own variant',
        share: 3,
      },
      {
        id: 'jugar-a-article-contraction',
        directive:
          'jugar a + the definite article before a game or sport, contracted to al in the masculine singular (De pequeños jugábamos al ajedrez; Juegan al fútbol en el patio)',
      },
      {
        id: 'adj-prep-regime',
        directive:
          'the fixed prepositional regime of an ADJECTIVE (amable con, harto de, capaz de, responsable de, contento con): Es muy amable con los clientes; Estoy harto de este ruido',
        share: 2,
      },
      {
        id: 'noun-prep-regime',
        directive:
          'the fixed prepositional regime of a NOUN (miedo a, amor por/hacia, ganas de, interés en): Le tiene miedo a la oscuridad; Siente un gran amor por los animales',
      },
      {
        id: 'prep-infinitive-not-gerund',
        directive:
          'an INFINITIVE (never a gerund) as the complement of a governed preposition, including the double complementation of invitar a (Se negó a firmar el contrato; Estoy harto de esperar; Me invitó a cenar el sábado)',
        share: 2,
      },
      {
        id: 'prep-retained-before-que',
        directive:
          'the governed preposition retained before a que-clause, the form queísmo drops (Me di cuenta de que había cometido un error; Estoy seguro de que vendrá). Never insert a spurious de after a verb of saying (dice que, not *dice de que)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Verb + preposition regime',
    description:
      'Fixed prepositional regime of verbs (hablar de, pensar en, soñar con, depender de, jugar a + article, casarse con, saber/oler a, negarse a, ayudar a), adjectives (amable con, harto de), and nouns (miedo a, amor por/hacia); after any preposition the infinitive, never the gerund; the regime preposition is kept before que-clauses (darse cuenta de que); double complementation with invitar a + infinitivo.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Siempre habla de sus viajes por Sudamérica.',
      'No dejo de pensar en el examen de mañana.',
      'Anoche soñé con mi antiguo colegio.',
      'Me invitó a cenar el sábado.',
      'De pequeños jugábamos al ajedrez después de clase.',
      'Esta sopa sabe a ajo.',
    ],
    examplesNegative: [
      '*Pienso de ti todo el día.',
      '*Me di cuenta que era tarde.',
      '*Los niños juegan fútbol en el patio.',
    ],
    commonErrors: [
      '"pensar en" = have someone/something in mind; "pensar de" = hold an opinion about ("¿Qué piensas de la película?") — do not use "pensar de" for "think about" in the first sense ("*Pienso de ti todo el día").',
      'Using "de" instead of "con" after "soñar" ("*soñé de mi antiguo colegio" instead of "soñé con mi antiguo colegio").',
      'Omitting the "a" before the infinitive after "invitar" ("*me invitó cenar" instead of "me invitó a cenar").',
      'Dropping the governed preposition before a que-clause — queísmo ("*me di cuenta que llovía" instead of "me di cuenta de que llovía") — or adding a spurious de after verbs of saying — dequeísmo ("*dice de que no viene" instead of "dice que no viene").',
      'Using the gerund after a preposition instead of the infinitive ("*estoy harto de diciéndotelo" instead of "estoy harto de decírtelo").',
    ],
  },
  {
    key: 'es-b1-discourse-connectors',
    // Measured 2026-08-19: only aunque + indicative appeared (6 rows); sin
    // embargo, o sea que / así que, fronted causal como and causal por +
    // infinitivo were all 0. The additive/dismissive/emphatic/contrastive
    // families the description also lists are deliberately NOT variants: they
    // are lexical choices within one adverbial-connector pattern rather than
    // distinct structures, so they vary inside the directives instead.
    constructionVariants: [
      {
        id: 'sin-embargo-adversative',
        directive:
          'adversative sin embargo joining two clauses, or opening the second sentence (Es caro; sin embargo, vale la pena). Other adverbial connectors of the same shape may stand in: no obstante, en cambio, por otra parte',
      },
      {
        id: 'o-sea-que-resumptive',
        directive:
          'resumptive o sea que or así (es) que drawing a conclusion from what precedes (No contestó, o sea que no le interesa; Llovía, así que nos quedamos en casa)',
      },
      {
        id: 'fronted-causal-como',
        directive:
          'causal como opening the sentence, with the reason BEFORE the main clause (Como no venías, empecé sin ti; Como hacía frío, cerramos la ventana). Never porque in this fronted position',
      },
      {
        id: 'causal-por-infinitivo',
        directive:
          'causal por + infinitive giving the reason for something (Lo hizo por no molestarte; Lo suspendieron por no estudiar)',
      },
      {
        id: 'aunque-indicative-known-fact',
        directive:
          'concessive aunque + INDICATIVE, where the speaker treats the fact as known and true (Aunque llueve, salgo; Aunque es caro, lo compro)',
      },
    ],
    kind: 'grammar',
    name: 'Discourse connectors: sin embargo, o sea que, causal como, por + infinitivo, aunque + indicative',
    description:
      'Sin embargo (however); resumptive o sea que / así (es) que (so); fronted causal como (Como no venías, empecé…); causal por + infinitivo (Lo hizo por no molestarte); concessive aunque + indicative for a known fact (Aunque llueve, salgo). Also additive además / es más, dismissive de todas formas / de todos modos, emphatic en realidad / de hecho with explanatory es que + clause, and contrastive en cambio / por otra parte.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Estudió mucho; sin embargo, suspendió el examen.',
      'Como no venías, empecé a cenar sin ti.',
      'Lo hizo por no molestarte.',
      'Aunque llueve, vamos a salir igualmente.',
      'De todas formas, llámame mañana.',
      '¿Por qué no viniste? — Es que no dormí en casa.',
    ],
    examplesNegative: ['*Empecé a cenar sin ti como no venías.'],
    commonErrors: [
      'Placing causal "como" after the main clause instead of fronting it at the head of the sentence ("*empecé a cenar como no venías" instead of "como no venías, empecé a cenar").',
      'Missing the mood contrast after "aunque": the indicative concedes a known fact ("aunque llueve, salimos" = although it is raining), the subjunctive an unrealized one ("aunque llueva" = even if it rains); with a known fact the subjunctive is not wrong but discounts it (aunque sea tu padre, no tiene derecho).',
      'Confusing the resumptive "o sea que" ("so"/"in other words") with the causal "porque" ("because"), reversing cause and consequence.',
    ],
  },
  {
    key: 'es-b1-superlatives-comparisons',
    // Measured 2026-08-19 (`audit:constructions`): 39 of 48 sampled rows were
    // the relative superlative el más/menos … de. The elative -ísimo — half of
    // this point's own title, and the source of its riquísimo spelling
    // commonError — appeared once, and never on an adverb; igual de … que
    // appeared once.
    constructionVariants: [
      {
        id: 'relative-superlative-de',
        directive:
          'the relative superlative el/la/los/las + más/menos + adjective + de, ranking something within a group (Es el restaurante más caro de la ciudad; Son los días más largos del año)',
        share: 3,
      },
      {
        id: 'elative-isimo-adjective',
        directive:
          'the elative suffix -ísimo/-ísima/-ísimos/-ísimas on an adjective, with no muy and no comparison — including a base whose spelling changes (rico → riquísimo, largo → larguísimo, fácil → facilísimo)',
        share: 2,
      },
      {
        id: 'elative-isimo-adverb',
        directive:
          'the elative on an ADVERB: -ísima- infixed inside a -mente adverb (clarísimamente, rapidísimamente) or an irregular form such as lejísimos or cerquísima (Vive lejísimos del centro)',
      },
      {
        id: 'equality-igual-de-que',
        directive:
          'the equality comparison igual de + adjective + que (Es igual de alto que su hermano; Este piso es igual de caro que el otro)',
        share: 2,
      },
      {
        id: 'quantity-comparison-mas-menos-de',
        directive:
          'más/menos de before a bare quantity or numeral, where que would be wrong (Tiene más de cien libros en casa; Costó menos de veinte euros)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Superlatives and comparisons: el más/menos…de, -ísimo, igual de…que, más/menos de',
    description:
      'Relative superlative el más/menos + adjective + de (el restaurante más caro de la ciudad); elative suffix -ísimo (buenísimo, riquísimo), which also intensifies adverbs — -mente adverbs infix -ísima- (clarísimamente) and lejos/cerca give lejísimos/cerquísima; equality igual de + adjective + que; and más/menos de before a quantity (más de cien euros).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Es el restaurante más caro de la ciudad.',
      'Esta sopa está riquísima.',
      'Es igual de alto que su hermano.',
      'Tiene más de cien libros en casa.',
      'Vive lejísimos del centro.',
    ],
    examplesNegative: ['*Es el restaurante más caro que la ciudad.'],
    commonErrors: [
      'Using "que" instead of "de" after a relative superlative ("*el más caro que la ciudad" instead of "el más caro de la ciudad").',
      'Forgetting the spelling change that adds "qu" before -ísimo on adjectives ending in -co ("*ricísimo" instead of "riquísimo").',
      'Using "más/menos que" before a bare quantity instead of "más/menos de" ("*tiene más que cien libros" instead of "tiene más de cien libros").',
    ],
  },
  {
    key: 'es-b1-que-vs-cual',
    kind: 'grammar',
    name: 'Qué vs. cuál/cuáles',
    description:
      'Qué asks for a definition or category (¿Qué es la democracia?), while cuál/cuáles selects from a set (¿Cuál prefieres?) and, with ser + a noun phrase, asks for a specific datum where English uses "what" (¿Cuál es tu nombre?, not *¿Qué es tu nombre?); in European Spanish cuál is not used directly before a noun (¿qué libro…?, not *¿cuál libro…?); prepositions precede the interrogative. With a motion verb dónde and adónde are both correct.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      '¿Qué es la democracia?',
      '¿Cuál de estos dos prefieres?',
      '¿Cuál es tu número de teléfono?',
      '¿Cuál es la contraseña del wifi?',
      '¿Qué libro estás leyendo?',
      '¿Con quién vas al cine?',
    ],
    examplesNegative: ['*¿Cuál libro estás leyendo?', '*¿Qué es tu nombre?'],
    commonErrors: [
      'Using "cuál" directly before a noun in standard European Spanish instead of "qué" ("*¿cuál libro quieres?" instead of "¿qué libro quieres?").',
      'Calquing English "what" in a datum question with ser + a noun phrase ("*¿Qué es tu nombre?" instead of "¿Cuál es tu nombre?") — the qué/cuál split does not follow the English what/which split here.',
      'Stranding the preposition at the end of the question, as in English, instead of fronting it with the interrogative ("*¿Quién vas al cine con?" instead of "¿Con quién vas al cine?").',
      'Using "cuál" instead of "qué" when asking for the definition of an abstract concept ("*¿Cuál es el amor?" instead of "¿Qué es el amor?").',
    ],
    // Butt & Benjamin 28.3.1 (cuál = 'which one of a set'), 28.3.3 (cuál is not
    // adjectival in European Spanish), 28.4.1b (qué before a noun), 28.2 +
    // 28.5 (preposition fronted with the interrogative), 28.3.2 (¿cuál es…? is
    // the usual 'what is…?').
    // Uniform shares deliberately: this is a two-way contrast point, and
    // weighting either qué member to 3 would push cuál — the marked, harder
    // member the point is named for — down to ~14% of the pool.
    //
    // No `adonde-direction` variant (dropped 2026-09-13a). B&B 28.9: adónde is
    // OPTIONAL with verbs of motion (¿adónde/dónde van ustedes?), so no item
    // can make dónde wrong — its clozes offered Dónde as a "distractor" that is
    // also correct, and its translations drifted onto English going-to FUTURES
    // ("Where are you going to buy…?") where there is no motion at all and
    // dónde is the only natural answer. The evaluator then anchored on the
    // reference and told a learner "Spanish requires adónde".
    constructionVariants: [
      {
        id: 'que-definition-of-concept',
        directive:
          'qué asking what kind of thing something is, i.e. for a definition or category (¿Qué es la democracia?)',
      },
      {
        id: 'cual-selection-from-set',
        directive:
          'cuál/cuáles as a pronoun selecting one member of a known set (¿Cuál de estos dos prefieres?; ¿Cuáles te llevas?)',
      },
      {
        id: 'cual-ser-noun-phrase',
        directive:
          'cuál + ser + a noun phrase asking for a specific datum — name, address, phone number, capital, favourite (¿Cuál es tu nombre?; ¿Cuál es la capital de Perú?) — where English says "what", NOT a definition question',
      },
      {
        id: 'que-before-noun',
        directive:
          'qué used adjectivally, directly before a noun, where European Spanish forbids cuál (¿Qué libro estás leyendo?)',
      },
      {
        id: 'fronted-preposition',
        directive:
          'a preposition fronted with the interrogative, never stranded at the end (¿Con quién vas al cine?; ¿De qué habláis?)',
      },
    ],
  },
  {
    key: 'es-b1-ser-estar-uses',
    // Measured 2026-08-19 (`audit:constructions`): estar a + price/date and
    // estar de + occupation took 23 of 24 sampled rows. Impersonal ser for the
    // time of day — the FIRST use the description names — had 1, and estar con
    // and the parecer contrast 0.
    constructionVariants: [
      {
        id: 'impersonal-ser-time',
        directive:
          'impersonal ser for the time or the period of the day, with no subject at all (Ya es tarde; Es de noche cuando salgo del trabajo)',
        share: 3,
      },
      {
        id: 'estar-de-occupation',
        directive:
          'estar de + noun for a TEMPORARY occupation or role, which ser would make permanent (Está de camarero este verano; Estuvo de becario un año)',
        share: 2,
      },
      {
        id: 'estar-a-price-date',
        directive:
          'estar a + a fluctuating price or the date (Estamos a quince de mayo; Los tomates están a tres euros el kilo)',
        share: 2,
      },
      {
        id: 'estar-con-ailment-accompaniment',
        directive:
          'estar con + noun for a current ailment or for who someone is with (Está con tos desde el lunes; Estoy con mis padres esta semana)',
        share: 2,
      },
      {
        id: 'parecer-adj-vs-parece-que',
        directive:
          'parecer + adjective agreeing with its subject, or impersonal parece que + indicative — the two being different structures (Parece cansado; Parece que va a llover)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Ser/estar special uses: impersonal time, estar de + occupation, estar a + price/date',
    description:
      'Impersonal ser for time of day (Es tarde, Es de noche); estar de + noun for a temporary occupation (Está de camarero); estar a + a fluctuating price or the date (Estamos a quince, Están a tres euros el kilo); estar con + noun for a current ailment or accompaniment (Está con tos); and parecer + adjective vs. impersonal parece que + indicative.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Ya es de noche; deberíamos volver a casa.',
      'Mi hermano está de camarero este verano.',
      'Hoy estamos a quince de mayo.',
      'Parece que va a llover esta tarde.',
      'No viene hoy; está en cama con gripe.',
    ],
    examplesNegative: ['*Está tarde para llamarla.'],
    commonErrors: [
      'Using "estar" instead of "ser" for the impersonal time-of-day construction ("*está tarde" instead of "es tarde").',
      'Omitting "de" after "estar" when naming a temporary job or role ("*está camarero" instead of "está de camarero").',
      'Using "ser" instead of "estar" to state today\'s date ("*somos a quince" instead of "estamos a quince").',
    ],
  },
  {
    key: 'es-b1-ser-location-events',
    // Measured 2026-08-19 (`audit:constructions`): 48 of 48 sampled rows were
    // the LOCATION of an event. Ser for the TIME of an event — half of what the
    // description claims, and its own commonError (*el examen está a las diez) —
    // was 0 of 48.
    constructionVariants: [
      {
        id: 'ser-event-location',
        directive:
          'ser for WHERE an event takes place (La reunión es en la sala 2; La fiesta es en casa de Marta)',
        share: 3,
      },
      {
        id: 'ser-event-time',
        directive:
          'ser for WHEN an event takes place — clock time, day or date (El examen es a las diez; La boda es el sábado)',
        share: 3,
      },
      {
        id: 'estar-physical-location-contrast',
        directive:
          'the contrast itself in one sentence: ser for the event, estar for the physical thing or person (¿Dónde es el concierto? — Es en el teatro, que está en el centro)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Ser for the location of events',
    description:
      'Events (parties, meetings, classes, concerts) take ser — not estar — for where and when they happen (La reunión es en la sala 2; El examen es a las diez), while people and things keep estar for location (La sala 2 está en la primera planta): "to take place" versus "to be located".',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'La fiesta es en casa de Marta.',
      '¿Dónde es el concierto? — Es en el teatro, que está en el centro.',
    ],
    examplesNegative: ['*La fiesta está en casa de Marta.', '*El examen está a las diez.'],
    commonErrors: [
      'Extending the "estar for location" rule to events, producing "*la reunión está en la sala 2" instead of "la reunión es en la sala 2".',
      'Using estar for the time of an event, producing "*el examen está a las diez" instead of "el examen es a las diez".',
      'Overcorrecting and using ser for the location of physical things or people, producing "*el teatro es en el centro" instead of "el teatro está en el centro".',
    ],
    prerequisiteKeys: ['es-a1-ser-estar-basic'],
  },
  {
    key: 'es-b1-indirect-questions',
    // Measured 2026-08-19 (`audit:constructions`): 13 of 21 classified rows were
    // an indirect wh-question with a finite clause. The si + INFINITIVE pattern
    // (No sé si ir a la fiesta) was 0 of 21 — one of this point's own
    // examplesPositive — and si + finite clause had 2.
    constructionVariants: [
      {
        id: 'indirect-wh-finite',
        directive:
          'an indirect wh-question — qué, cuándo, dónde, cómo, all keeping the written accent — followed by a FINITE clause (Pregúntale dónde está la parada; No sabía cuándo empezaba la película)',
        share: 3,
      },
      {
        id: 'indirect-wh-infinitive',
        directive:
          'an indirect wh-question followed by a BARE INFINITIVE, possible only when both subjects are the same, with the question word before the infinitive (No sé qué hacer con tanto tiempo libre)',
        share: 2,
      },
      {
        id: 'indirect-yn-si-finite',
        directive:
          'an indirect YES/NO question introduced by si — never que — with a finite clause (No sé si tiene tiempo esta tarde; Pregunta si vienen mañana)',
        share: 3,
      },
      {
        id: 'indirect-yn-si-infinitive',
        directive:
          'an indirect yes/no question with si + a BARE INFINITIVE, both subjects the same (No sé si ir a la fiesta esta noche; Dudaba si aceptar la oferta)',
        share: 3,
      },
    ],
    kind: 'grammar',
    name: 'Indirect questions: si, qué, cuándo, dónde + clause or infinitivo',
    description:
      'Reported yes/no questions with si (No sé si voy) and indirect wh-questions with qué/cuándo/dónde, either followed by a finite clause or, with same-subject reference, a bare infinitive (No sé si ir; No sé qué hacer, Pregúntale dónde está).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'No sé si ir a la fiesta esta noche.',
      'No sé qué hacer con tanto tiempo libre.',
      'Pregúntale dónde está la parada del autobús.',
      'No sabía cuándo empezaba la película.',
    ],
    examplesNegative: ['*No sé hacer qué con tanto tiempo libre.'],
    commonErrors: [
      'Putting the interrogative word after the infinitive instead of before it in an indirect question ("*no sé hacer qué" instead of "no sé qué hacer").',
      'Dropping the written accent on "qué" in an indirect question, which collapses it into the unrelated "tener que" construction ("no sabía que hacer" read as an obligation, instead of the correctly accented "no sabía qué hacer").',
      'Using "que" instead of "si" to introduce an indirect yes/no question ("*no sé que voy a la fiesta" instead of "no sé si voy a la fiesta").',
    ],
  },
  {
    key: 'es-b1-collective-agreement',
    // Measured 2026-09-13 on prod (100 approved rows, 50 cloze + 50
    // translation): the pool realizes ONE of the two constructions the
    // description names. Every cloze `correctAnswer` is a 3rd-person SINGULAR
    // verb and not one row in either cell contains `mayoría` / `mayor parte` /
    // `la mitad de` / `un grupo de` — the "collective + de + plural noun takes
    // plural agreement" half (`La mayoría de los vecinos creen`) is at 0/100.
    // Worse than a gap: the pool actively trains "collective => singular" as an
    // unconditional rule, which is exactly the wrong generalization.
    //
    // The subject frame had also collapsed lexically — `todo el mundo` in 31/50
    // clozes and 48/50 translations. `audit:collapse` reported the translation
    // cell on the answer-surface signal twice (2026-08-11 baseline and the
    // 2026-08-14 post-repass run, `todo el` at 96%); it is not in
    // collapse-dismissals.ts, so it was never adjudicated, just not acted on.
    // Frequency seeding could not fix it: the lemma is absorbed into the
    // complement (`academia`, `sindicato`) while the SUBJECT frame stays free —
    // the collapse mode documented on `seedKindFor`.
    //
    // Variants own the frame, so the point loses frequency seeding. The split
    // is structural, not lexical: a universal-quantifier subject, a lexical
    // collective DP, predicate-adjective agreement (commonErrors #3, 0 rows
    // today — every approved answer is a verb), and the missing partitive.
    constructionVariants: [
      {
        id: 'lexical-collective-singular',
        directive:
          'a LEXICAL collective noun as subject taking a SINGULAR verb — vary which one across drafts (la gente, el público, la familia, el equipo, la clase, la policía, el gobierno, la empresa): La gente dice que el barrio ha cambiado mucho; La policía busca a los ladrones del banco',
        share: 3,
      },
      {
        id: 'todo-el-mundo-singular',
        directive:
          'the universal-quantifier subject todo el mundo taking a SINGULAR verb, where English forces a plural (Todo el mundo sabe la respuesta; Todo el mundo quiere vivir mejor)',
        share: 2,
      },
      {
        id: 'collective-predicate-adjective-singular',
        directive:
          'a singular collective subject whose PREDICATE ADJECTIVE or participle must also be singular — the agreement under test is on the adjective, not only on the verb (La gente está cansada de esperar; Toda la clase quedó sorprendida con la noticia)',
        share: 1,
      },
      {
        id: 'partitive-de-plural-agreement',
        directive:
          'collective + de + PLURAL noun taking PLURAL agreement, the opposite half of this point — la mayoría de los vecinos, un grupo de estudiantes, la mitad de los socios, la mayoría de nosotros (La mayoría de los vecinos creen que es buena idea; Un grupo de turistas esperaban en la puerta)',
        share: 2,
        // Translation only. Plural is the usual agreement here but the SINGULAR
        // is equally correct (RAE DPD, concordancia ad sensum), so the two are
        // free alternants in the same slot and no cloze blank can force the
        // plural — the `past-counterfactual-hubiera-result` failure mode
        // (2026-08-25: 2/29 approved in cloze, all 27 others flagged
        // `ambiguous` naming the free competitor, vs 27/30 as a translation
        // where the English source cues it). An English source sentence does
        // cue this one. The cloze cell keeps the three singular variants, and
        // its target is unchanged.
        appliesTo: [ExerciseType.TRANSLATION],
      },
    ],
    kind: 'grammar',
    name: 'Number agreement with collective nouns',
    description:
      'Singular verb after collective nouns where English uses a plural: la gente dice, todo el mundo sabe, la policía busca, el equipo juega. After collective + de + plural noun (la mayoría de los vecinos), plural agreement is usual (creen).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'La gente dice que el barrio ha cambiado mucho.',
      'Todo el mundo sabe la respuesta.',
      'La policía busca a los ladrones del banco.',
      'La mayoría de los vecinos creen que es buena idea.',
    ],
    examplesNegative: ['*La gente dicen que es verdad.'],
    commonErrors: [
      'Using a plural verb with gente ("*la gente dicen" instead of "la gente dice").',
      'Using a plural verb with todo el mundo ("*todo el mundo saben" instead of "todo el mundo sabe").',
      'Making the predicate adjective plural with a singular collective ("*la gente están cansados" instead of "la gente está cansada").',
    ],
  },
  {
    key: 'es-b1-adjective-de-infinitive',
    kind: 'grammar',
    name: 'Fácil/difícil de + infinitive',
    description:
      'Adjective + de + infinitive when the sentence subject is the understood object of the infinitive (Este libro es fácil de leer; Su conducta es difícil de comprender), vs. the impersonal pattern es + adjective + infinitive with the object expressed after the verb and no de (Es difícil comprender su conducta). Works with fácil, difícil, imposible, duro, complicado.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Este libro es fácil de leer.',
      'Su conducta es difícil de comprender.',
      'Es difícil comprender su conducta.',
      'Esa mancha es imposible de quitar.',
    ],
    examplesNegative: ['*Es difícil de encontrar trabajo aquí.'],
    commonErrors: [
      'Inserting de in the impersonal pattern ("*es difícil de encontrar trabajo" instead of "es difícil encontrar trabajo").',
      'Omitting de when the subject is the understood object ("*este libro es fácil leer" instead of "este libro es fácil de leer").',
      'Adding a redundant object pronoun after the infinitive ("*su conducta es difícil de comprenderla" instead of "su conducta es difícil de comprender").',
    ],
  },

  // ---------------------------------------------------------------------------
  // B2
  // ---------------------------------------------------------------------------
  {
    key: 'es-b2-past-subjunctive',
    // Measured 2026-08-19 (`audit:constructions`): 21 of 24 sampled rows were a
    // past-tense trigger + que-clause. The counterfactual si-clause — one of the
    // three uses in the description's single sentence — had 1 row, and the
    // polite request 2.
    //
    // The `person` coverageSpec below is KEPT: all three uses are person-free.
    constructionVariants: [
      {
        id: 'past-tense-trigger-subjunctive',
        directive:
          'a PAST-tense main verb forcing the imperfect subjunctive in a que-clause (Esperaba que vinieras a la fiesta; Me pidieron que esperara fuera)',
        share: 3,
      },
      {
        id: 'counterfactual-si-clause',
        directive:
          'a counterfactual si + imperfect subjunctive paired with a simple CONDITIONAL main clause (Si tuviera tiempo, viajaría más; Si fuéramos ricos, no trabajaríamos)',
        share: 3,
      },
      {
        id: 'polite-request-subjunctive',
        directive:
          'the imperfect subjunctive standing alone as a polite request or wish — no si-clause, no past trigger (Quisiera reservar una mesa para dos; ¿Pudiera usted ayudarme?)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Past (imperfect) subjunctive',
    description:
      'Imperfect subjunctive in -ra (hablara/comiera) or the equivalent -se form (hablase/comiese), interchangeable except where -ra replaces the conditional, after past-tense triggers, polite requests, and counterfactual "si" clauses.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['Si tuviera tiempo, viajaría más.', 'Esperaba que vinieras.'],
    examplesNegative: ['*Si tengo tiempo, viajaría más.'],
    commonErrors: [
      'Using present subjunctive after a past-tense main verb for an event that is itself past ("*Me alegré de que vengas").',
      'Mixing the -ara and -iera stems incorrectly across conjugations.',
      'Pairing a counterfactual conditional with the indicative in the if-clause.',
    ],
    prerequisiteKeys: ['es-b1-present-subjunctive'],
    sentenceConstructionSuitable: true,
  },
  {
    key: 'es-b2-compound-tenses',
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Future perfect',
    description:
      'Future perfect: habré + past participle for actions completed before a future reference point (Cuando lleguemos ya se habrá ido) and for probability about the recent past (Habrá tenido problemas).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['Para mañana habré llegado.', 'Ya habrá llegado a casa a estas horas.'],
    examplesNegative: ['*Cuando lleguemos, ya se irá.'],
    commonErrors: [
      'Using the simple future where anteriority to another future event is required (e.g. "*cuando lleguemos, ya se irá" instead of "ya se habrá ido").',
      'Forming the future perfect with "ser" or "estar" instead of "haber".',
      'Inflecting the past participle for gender or number when used with haber (e.g. "*habrá llegada").',
    ],
    prerequisiteKeys: ['es-a2-preterito-perfecto'],
  },
  {
    key: 'es-b2-conditional-perfect',
    // Measured 2026-08-19 (`audit:constructions`): 48 of 48 sampled rows paired
    // the conditional perfect with a si + pluperfect-subjunctive clause. Both
    // uses the description names in its own first line — the standalone
    // hypothetical past and the reported future-in-the-past — were 0 of 48, so
    // the pool taught the form only as one half of another point's construction
    // (`es-b2-complex-conditionals`).
    //
    // The `person` coverageSpec below is KEPT: no variant here pins a person.
    constructionVariants: [
      {
        id: 'conditional-perfect-standalone',
        directive:
          'a STANDALONE habría + participle for a hypothetical past, with no si-clause anywhere in the sentence (Yo habría actuado de otra manera; Nadie lo habría imaginado)',
        share: 3,
      },
      {
        id: 'conditional-perfect-si-pluperfect-subjunctive',
        directive:
          'habría + participle as the result of a si + pluperfect subjunctive counterfactual (Si me lo hubieras dicho, te habría ayudado)',
        share: 2,
      },
      {
        id: 'conditional-perfect-reported-future-in-past',
        directive:
          'habría + participle as a reported future-in-the-past — what someone said would have happened by some point (Dijo que el paquete habría llegado antes del viernes)',
        share: 2,
      },
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Conditional perfect',
    description:
      '"Habría + participle" for hypothetical past actions and reported future-in-the-past, often paired with si + pluperfect subjunctive.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Yo habría actuado de otra manera.',
      'Si me lo hubieras dicho, te habría ayudado.',
    ],
    examplesNegative: ['*Yo habré actuado de otra manera.'],
    commonErrors: [
      'Using future perfect (habré) where conditional perfect (habría) is required.',
      'Pairing conditional perfect with the indicative pluperfect in counterfactuals.',
    ],
    prerequisiteKeys: ['es-b1-conditional', 'es-b2-compound-tenses'],
  },
  {
    key: 'es-b2-conditional-conjecture',
    kind: 'grammar',
    name: 'Conditional for conjecture about the past',
    description:
      'The conditional simple to guess about a past situation (Serían las seis cuando llegó; Tendría unos treinta años), completing the probability system: future for present guesses (Serán las once), future perfect for the recent past (Habrá salido), conditional for a remote past.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Serían las seis cuando llegó.',
      'No sé cuántos años tenía entonces; tendría unos treinta.',
    ],
    examplesNegative: ['*Serán las seis cuando llegó.'],
    commonErrors: [
      'Using the future of probability with a past reference point, producing "*serán las seis cuando llegó" instead of "serían las seis cuando llegó".',
      'Never producing the conjectural conditional, falling back on "probablemente eran las seis" where "serían las seis" is the idiomatic guess.',
      'Reading conjectural serían/tendría as a literal conditional ("would be") and mistranslating the guess.',
    ],
    prerequisiteKeys: ['es-b1-conditional', 'es-b1-futuro-simple'],
  },
  {
    key: 'es-b2-reported-speech-backshift',
    // Measured 2026-08-19 (`audit:constructions`): the future→conditional shift
    // took 14 of 23 classified rows. The reported COMMAND (Me pidió que la
    // ayudara) — one of the point's own examplesPositive and the target of its
    // third commonError — was 0, and the reported yes/no question 0.
    //
    // `deictic-shift` is REJECTED as a variant: a deictic shift rides ON a tense
    // backshift rather than replacing one, so a row is always both and the
    // single label could only record one of them. Every directive below asks for
    // the deictic shift where the sentence needs it, which also covers the
    // próximo/siguiente commonError.
    constructionVariants: [
      {
        id: 'future-to-conditional',
        directive:
          'a reported clause whose FUTURE becomes a conditional, with any time deictic shifted too (Dijo que vendría a la fiesta; Prometió que me llamaría al día siguiente)',
        share: 3,
      },
      {
        id: 'preterite-perfect-to-pluperfect',
        directive:
          'a reported clause whose preterite or present perfect becomes a PLUPERFECT (Aseguró que ya había terminado el informe; Contó que había estado allí aquel día)',
        share: 2,
      },
      {
        id: 'command-to-imperfect-subjunctive',
        directive:
          'a reported COMMAND, where the imperative becomes an imperfect subjunctive after pedir/ordenar/rogar + que (Me pidió que la ayudara con la mudanza; El médico le ordenó que descansara)',
        share: 3,
      },
      {
        id: 'reported-question-si',
        directive:
          'a reported YES/NO question introduced by si, with the embedded verb fully backshifted (Me preguntó si había terminado el trabajo; Quiso saber si vendríamos)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Reported speech — full backshift',
    description:
      'Completes B1 reporting: future shifts to conditional (Dijo que vendría), preterite/perfect to pluperfect (Dijo que había llegado), commands to the imperfect subjunctive (Me pidió que la ayudara); plus deictic shifts (hoy → aquel día) and reported questions (Me preguntó si...).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Dijo que vendría a la fiesta.',
      'Aseguró que ya había terminado el informe.',
      'Me pidió que la ayudara con la mudanza.',
      'Dijo que me llamaría al día siguiente.',
    ],
    examplesNegative: ['*Me dijo que vendrá, pero al final no vino.'],
    commonErrors: [
      'Keeping the future once the event is no longer ahead of the speaker, producing "*dijo que vendrá, pero no vino" instead of "dijo que vendría" ("dijo que vendrá" is possible only while the event is still to come).',
      'Failing to backshift a preterite or perfect to the pluperfect, producing "dijo que llegó" where careful style wants "dijo que había llegado".',
      'Defaulting to the present subjunctive in a reported past command ("me pidió que la ayude") — the imperfect subjunctive "me pidió que la ayudara" is the default; the present is accepted only while the request still applies (common in the media and Latin America).',
      'Using próximo for narrative "next" ("*el próximo día" in a past narrative instead of "al día siguiente") — próximo / que viene count from now, siguiente from the narrative anchor.',
    ],
    prerequisiteKeys: ['es-b1-reported-speech', 'es-b2-past-subjunctive'],
  },
  {
    key: 'es-b2-complex-conditionals',
    // Measured 2026-08-19 (`audit:constructions`): 48 of 48 sampled rows put the
    // conditional perfect in the result clause. The hubiera + participle variant
    // the description explicitly licenses there was 0 of 48.
    //
    // The audit's `hubiese-result-clause-exclusion` is REJECTED: *hubiese in the
    // result clause is a prohibition, not something a correct draft can realize,
    // and its own directive asked for an error-correction format these exercise
    // types do not have. The -ra-only restriction rides in the variant
    // directive instead.
    //
    // The `person` coverageSpec below is KEPT: both variants are person-free.
    constructionVariants: [
      {
        id: 'past-counterfactual-standard',
        directive:
          'si + pluperfect subjunctive with the CONDITIONAL PERFECT (habría + participle) in the result clause (Si hubiera estudiado, habría aprobado; Si hubieras venido, te habrías divertido). hubiera + participle is EQUALLY correct in that result clause, so whenever the answer contains the conditional perfect, acceptableAnswers MUST also list the same answer with the -ra form (habría aprobado → hubiera aprobado; habríamos → hubiéramos) — never hubiese — and the -ra form must never appear among the wrong options',
        // 2026-10-10: the Sonnet 5.5 validator (#772) flags every result-clause
        // blank keyed only to habría as `ambiguous` — rightly: hubiera +
        // participle is a valid result-clause alternant this point teaches
        // (see the variant below). First nightly run: 0/11 cloze approved,
        // 10 flagged. Unlike the hubiera-result variant (habría always fits
        // there, so that one is translation-only), here the cure is to
        // enumerate: the rival set is closed at two interchangeable forms.
        share: 3,
      },
      {
        id: 'past-counterfactual-hubiera-result',
        directive:
          'si + pluperfect subjunctive with hubiera + participle in the RESULT clause instead of habría — the -ra form only, never hubiese there (Si lo hubiera sabido, hubiera venido antes)',
        share: 2,
        // Translation only. `habría + participle` is equally correct in the
        // result clause of any past counterfactual, so a cloze blank there can
        // never force the hubiera form — prod 2026-08-25 ran 29 cloze drafts
        // for 2 approvals, the other 27 flagged `ambiguous` naming habría as
        // the competitor, while the same variant took 27/30 as a translation
        // (where the English source cues it). The cloze cell keeps drilling
        // `past-counterfactual-standard`.
        appliesTo: [ExerciseType.TRANSLATION],
      },
    ],
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Complex conditional sentences',
    description:
      'Counterfactual past conditionals: "si + pluperfect subjunctive, conditional perfect" (Si hubiera sabido, habría venido). In the result clause hubiera + participle can replace habría (Si lo hubiera sabido, hubiera venido) — only the -ra form, never -se. A present result takes the simple conditional (Si hubieras estudiado, ahora tendrías trabajo).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Si hubiera estudiado, habría aprobado.',
      'Si hubieras venido, te habrías divertido.',
      'Si lo hubiera sabido, hubiera venido antes.',
    ],
    examplesNegative: ['*Si había estudiado, había aprobado.'],
    commonErrors: [
      'Using indicative pluperfect ("había") in the if-clause of counterfactual past conditionals.',
      'Using the simple conditional in the result clause when the result is also past ("*si hubiera estudiado, aprobaría el examen el lunes pasado"); the simple conditional is correct only for a present result (si hubieras estudiado, ahora tendrías trabajo).',
      'Using the -se form in the result clause ("*si lo hubiera sabido, hubiese venido") — only hubiera can replace habría there, never hubiese.',
    ],
    prerequisiteKeys: ['es-b2-past-subjunctive', 'es-b2-conditional-perfect'],
  },
  {
    key: 'es-b2-remote-conditionals',
    coverageSpec: {
      axes: [
        { name: 'person', floors: { '1sg': 15, '2sg': 15, '3sg': 15, '1pl': 15, '3pl': 15 } },
      ],
    },
    kind: 'grammar',
    name: 'Remote conditional sentences',
    description:
      'Hypothetical conditionals: "si + imperfect subjunctive, conditional simple" (Si tuviera dinero, lo compraría) for unlikely or contrary-to-fact conditions; -ra and -se forms are interchangeable after si; includes "if I were you" (Si yo fuera tú / Yo que tú, + conditional).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Yo iría contigo si pudiera.',
      'Si fuera millonario, te compraría un yate.',
      'Si pagaras ahora, costaría menos.',
      'Si yo fuera tú, me callaría.',
    ],
    examplesNegative: ['*Si tendría dinero, lo compraría.', '*Si tenía dinero, lo compraría.'],
    commonErrors: [
      'Using the imperfect indicative in the if-clause by transfer from English/French ("*si tenía dinero, lo compraría" instead of "si tuviera dinero") — si + imperfect indicative is fine for a past or habitual open condition (si llovía, nos quedábamos en casa), but with a conditional main clause only as a reported open condition (Dijo que me pagaría si había terminado).',
      'Using the conditional in the if-clause ("*si estaría" instead of "si estuviera") — a regional/sub-standard pattern learners should not imitate.',
      'Using the present subjunctive after si ("*si tenga tiempo, viajaría" instead of "si tuviera tiempo").',
    ],
    prerequisiteKeys: ['es-b1-conditional', 'es-b2-past-subjunctive'],
  },
  {
    key: 'es-b2-nuanced-ser-estar',
    // Measured 2026-08-19 (`audit:constructions`): 24 of 24 sampled rows were the
    // meaning-shifting adjective contrast (ser listo / estar listo). Resultant-
    // state estar + participle — half of what the description claims, and the
    // subject of two of the three commonErrors — was 0.
    constructionVariants: [
      {
        id: 'ser-estar-meaning-shift-adjectives',
        directive:
          'an adjective whose meaning flips with ser vs. estar — listo, aburrido, malo, bueno, rico, seguro, verde, vivo — with the context fixing which reading is meant (María es muy lista, pero todavía no está lista; Esta sopa está riquísima aunque su familia no es rica)',
        share: 3,
      },
      {
        id: 'resultant-state-estar-past-participle',
        directive:
          'estar + PAST PARTICIPLE for the state left by an earlier action, the participle agreeing with the subject — including posture, where English uses an -ing form (La puerta está cerrada; Cuando llegué, María estaba sentada en el sofá)',
        share: 3,
      },
      {
        id: 'ser-with-state-like-adjectives',
        directive:
          'ser with an adjective that looks temporary but is treated as inherent in Spanish — feliz, inocente, culpable, consciente (El acusado insistió en que era inocente; Es muy feliz con su vida)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Nuanced ser vs. estar',
    description:
      'Adjectives that change meaning with ser vs. estar (ser listo / estar listo, ser aburrido / estar aburrido) and resultant-state estar with past participles.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'María es muy lista. (clever)',
      'María está lista. (ready)',
      'La puerta está cerrada.',
      'Cuando llegué, María estaba sentada en el sofá.',
      'El acusado insistió en que era inocente.',
    ],
    examplesNegative: ['*María es lista para salir.'],
    commonErrors: [
      'Treating ser/estar as interchangeable for adjectives that flip meaning.',
      'Using ser with resultant-state past participles ("*la puerta es cerrada").',
      'Rendering English "-ing" posture verbs with the gerund ("*estaba sentándose en el sofá" for "she was sitting") — the state takes estar + participle: estaba sentada, está acostada, estaba apoyado.',
      'Defaulting to estar with state-like adjectives that prefer ser (feliz, pobre, inocente, culpable, consciente): "El acusado dijo que era inocente", despite the state-like feel.',
    ],
    prerequisiteKeys: ['es-a1-ser-estar-basic'],
  },
  {
    key: 'es-b2-relative-clauses-advanced',
    // Measured 2026-08-19 (`audit:constructions`): preposition + article + que
    // took 26 of 46 classified rows. donde was 2 across both cells, the
    // explicativa 4 (all in translation, 0 in cloze), and the
    // indicative/subjunctive antecedent contrast — one of the point's four
    // commonErrors — 4.
    //
    // `lo-que-relative` is declared here AND on `es-b2-lo-nominalizer`;
    // both descriptions claim it, and variant ids are point-scoped. The rows
    // differ by which point frames them, and the dedup index prevents identical
    // sentences from landing in both pools.
    constructionVariants: [
      {
        id: 'prep-article-que-relative',
        directive:
          'a relative clause introduced by a preposition + gendered article + que — de la que, en el que, con los que, a las que — with the preposition FRONTED, never stranded (Esa es la casa de la que te hablé el otro día)',
        share: 3,
      },
      {
        id: 'explicativa-comma-relative',
        directive:
          'a NON-RESTRICTIVE (explicativa) relative clause set off by commas, adding parenthetical information about an already-identified antecedent (Mi vecina, que es médica, trabaja en el hospital central)',
        share: 2,
      },
      {
        id: 'quien-relative',
        directive:
          'quien or quienes as the relative pronoun, with an explicit antecedent or as a free relative (No conozco a nadie con quien pueda compartir esto; Quien avisa no es traidor)',
        share: 2,
      },
      {
        id: 'donde-relative',
        directive:
          'donde introducing a relative clause of place, real or figurative (Quiero mudarme a una ciudad donde haya menos tráfico; el punto donde se cruzan las dos calles)',
        share: 2,
      },
      {
        id: 'lo-que-relative',
        directive:
          'lo que as a neuter free relative standing for an idea or an unspecified thing rather than a noun (No entendí nada de lo que dijeron en la reunión)',
        share: 2,
      },
      {
        id: 'indicative-vs-subjunctive-relative',
        directive:
          'the antecedent-specificity contrast as the tested thing: INDICATIVE for an antecedent the speaker has in mind, SUBJUNCTIVE for one that is merely hypothetical (Busco el piso que tiene terraza / Busco un piso que tenga terraza)',
        share: 2,
      },
      {
        id: 'cuando-nonrestrictive-relative',
        directive:
          'relative cuando in a NON-RESTRICTIVE clause referring to a known time, where a restrictive clause would need (en) que instead (Recuerdo aquel verano, cuando todo parecía más sencillo)',
      },
    ],
    kind: 'grammar',
    name: 'Advanced relative clauses',
    description:
      'Explicativas set off by commas (mi vecina, que es médica,); el/la/los/las que after a preposition (la casa de la que te hablé); quien(es) with or without an antecedent; donde relatives; lo que; and the indicative/subjunctive contrast (busco un piso que tiene/tenga terraza).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Mi vecina, que es médica, trabaja en el hospital central.',
      'Esa es la casa de la que te hablé el otro día.',
      'No conozco a nadie con quien pueda compartir esto.',
      'No entendí nada de lo que dijeron en la reunión.',
      'Quiero mudarme a una ciudad donde haya menos tráfico.',
      'Busco un piso que tenga terraza y esté bien comunicado.',
    ],
    examplesNegative: ['*La casa que te hablé es muy bonita.'],
    commonErrors: [
      'Stranding the preposition instead of fronting it with the relative pronoun ("*la casa que te hablé" instead of "la casa de la que te hablé"), calquing English relative clauses.',
      'Using the indicative in a relative clause whose antecedent is not yet identified ("*busco un piso que tiene terraza" instead of "que tenga terraza" when no specific flat is in mind).',
      'Omitting the comma that marks an explicativa, collapsing it into a restrictive reading and changing the meaning of the sentence.',
      'Using cuando in a restrictive time relative by analogy with English "when" ("*en un año cuando todo cambió" instead of "en un año (en) que todo cambió") — relative cuando appears only in non-restrictive clauses (en agosto, cuando les den las vacaciones).',
    ],
  },
  {
    key: 'es-b2-cuyo',
    // Measured 2026-08-19 (`audit:constructions`): 48 of 48 sampled rows were a
    // restrictive cuyo clause. The spoken alternatives de quien / del que, named
    // in the description, were 0, as was cuyo inside a comma-set explicativa —
    // the shape of one of the point's own examplesPositive.
    //
    // Two of the audit's proposals are REJECTED. `cuyo-vs-que-su-calque` is not
    // a separate construction: every correct cuyo row is already the non-calque,
    // so it is the general case the specific ones absorb. `cuyo-not-interrogative`
    // names a prohibition — a draft cannot realize the absence of *¿Cuyo libro
    // es este? — and stays a commonError. The variants split by CLAUSE TYPE
    // instead, which is disjoint; agreement with the possessed noun rides in
    // both directives, since it is a property of every cuyo row rather than a
    // member of the axis.
    constructionVariants: [
      {
        id: 'cuyo-restrictive-clause',
        directive:
          'cuyo/cuya/cuyos/cuyas in a RESTRICTIVE relative clause with no commas, agreeing with the thing POSSESSED and not the possessor (Es un autor cuyas novelas se leen en todo el mundo)',
        share: 3,
      },
      {
        id: 'cuyo-nonrestrictive-comma-clause',
        directive:
          'cuyo inside a NON-RESTRICTIVE clause set off by commas, again agreeing with the possessed noun (La empresa, cuyo director dimitió ayer, cotiza en bolsa)',
        share: 2,
      },
      {
        id: 'de-quien-del-que-spoken-alternative',
        directive:
          'the spoken alternative to cuyo — de quien / del que / de la que — in a sentence where written Spanish would use cuyo (Ese es el escritor del que te hablé, el que tiene las novelas premiadas; Es un amigo mío de quien conozco a toda la familia)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Relative possessive cuyo',
    description:
      'Cuyo/cuya/cuyos/cuyas ("whose") agreeing in gender and number with the thing possessed, not the possessor (un autor cuyas novelas conozco); typical of written Spanish, with de quien / del que as spoken alternatives; never *que su, and never used as a question word.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Es un autor cuyas novelas se leen en todo el mundo.',
      'La empresa, cuyo director dimitió ayer, cotiza en bolsa.',
    ],
    examplesNegative: ['*Es un autor que sus novelas se leen en todo el mundo.', '*Un autor cuyo novelas conozco.'],
    commonErrors: [
      'Calquing English with que + possessive, producing "*el autor que sus novelas..." instead of "el autor cuyas novelas...".',
      'Agreeing cuyo with the possessor instead of the possessed noun, producing "*un autor cuyo novelas" instead of "un autor cuyas novelas".',
      'Using cuyo as an interrogative, producing "*¿Cuyo libro es este?" instead of "¿De quién es este libro?".',
    ],
    prerequisiteKeys: ['es-b1-relative-clauses'],
  },
  {
    key: 'es-b2-nosotros-imperative',
    // Measured 2026-08-19 (`audit:constructions`): the bare affirmative took 29
    // of 48 sampled rows. The two forms that carry this point's commonErrors
    // split badly by cell — the enclitic -s drop (sentémonos) was 9 in cloze and
    // 0 in translation, the negative 0 in cloze and 9 in translation — so a
    // learner drilling either cell alone met only half the paradigm.
    //
    // The `polarity` coverageSpec this point carried (affirmative 8 /
    // negative 8) is REMOVED: every variant here hard-codes a polarity, which
    // is the exact collision documented on `es-b1-imperative-negative-pronouns`
    // — and the same polarity shape. The floors are subsumed: at the B2 target
    // of 50 the shares below give ~27 affirmative and ~14 negative rows against
    // floors of 8 and 8, and unlike the floors they arrive as a per-draft MUST.
    constructionVariants: [
      {
        id: 'nosotros-imperative-affirmative-no-pronoun',
        directive:
          'an affirmative nosotros command in the present subjunctive with NO clitic attached (Empecemos la reunión, que es tarde; Salgamos por la otra puerta)',
        share: 3,
      },
      {
        id: 'nosotros-imperative-affirmative-nos-clitic',
        directive:
          'an affirmative nosotros command with enclitic nos, which DROPS the verb-final -s (Sentémonos aquí, cerca de la ventana; Levantémonos temprano). Never *sentémosnos',
        share: 3,
      },
      {
        id: 'nosotros-imperative-negative',
        directive:
          'a NEGATIVE nosotros command, where nos goes before the verb instead of attaching to it (No nos sentemos tan lejos; No lo toquemos todavía)',
        share: 3,
      },
      {
        id: 'vamonos-irregular',
        directive:
          'the irregular pair vámonos (affirmative) versus no nos vayamos (negative), the only verb whose affirmative nosotros command is usually not the plain subjunctive, though vayamos also occurs, esp. in set phrases like vayamos al grano (Vámonos ya; No nos vayamos todavía)',
      },
      {
        id: 'vamos-a-infinitive-colloquial',
        directive:
          'the colloquial alternative vamos a + infinitive, in a context where the one-word command would be the more formal choice (Vamos a empezar por el principio)',
      },
    ],
    kind: 'grammar',
    name: 'Nosotros imperative (¡Empecemos!)',
    description:
      'First-person-plural commands with the present subjunctive (Empecemos; No lo toquemos); the final -s drops before the enclitic nos (Sentémonos, not *sentémosnos); vamos a + infinitive as the colloquial alternative, and irregular vámonos versus negative no nos vayamos.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Empecemos la reunión, que es tarde.',
      'Sentémonos aquí, cerca de la ventana.',
      'Vámonos ya.',
    ],
    examplesNegative: ['*Sentémosnos aquí.', '*No sentémonos tan lejos.'],
    commonErrors: [
      'Keeping the -s before nos, producing "*sentémosnos" or "*levantémosnos" instead of "sentémonos" and "levantémonos".',
      'Relying on vamos a + infinitive everywhere and never producing the one-word subjunctive command (empecemos, salgamos).',
      'Attaching the pronoun in a negative command instead of placing it before the verb, producing "*no sentémonos" instead of "no nos sentemos".',
    ],
    prerequisiteKeys: ['es-a2-imperative-affirmative', 'es-b1-present-subjunctive'],
  },
  {
    key: 'es-b2-subjunctive-compound',
    // Measured 2026-08-19 (`audit:constructions`): 23 of 24 sampled rows were the
    // perfect subjunctive (haya + participle). The pluperfect subjunctive
    // outside si-clauses — an ojalá wish, a past-reference que-clause — had 1.
    //
    // The audit's `perfect-pluperfect-interchangeability` is REJECTED as a
    // variant. Its own directive says "both answers must be accepted", which
    // describes an acceptableAnswers property of a row rather than a
    // construction a draft realizes — and asking the generator for an item with
    // two equally correct fillers is the ambiguity class the cloze validator
    // exists to reject. The interchangeability stays in the description, where
    // the evaluator reads it.
    constructionVariants: [
      {
        id: 'perfect-subjunctive-haya-participle',
        directive:
          'the perfect subjunctive haya + participle for a completed action under doubt, emotion or future anteriority (No es verdad que haya escrito esa carta; Te llamaré en cuanto se haya marchado el jefe)',
        share: 3,
      },
      {
        id: 'pluperfect-subjunctive-hubiera-hubiese-participle',
        directive:
          'the pluperfect subjunctive hubiera/hubiese + participle OUTSIDE a si-clause — an ojalá wish, or a que-clause of doubt or emotion with past reference (Ojalá hubiera sabido la verdad antes; Era imposible que hubiera llegado a tiempo)',
        share: 3,
      },
    ],
    kind: 'grammar',
    name: 'Compound subjunctive: perfect and pluperfect',
    description:
      'Perfect subjunctive haya + participle for a completed action viewed with doubt, emotion, or future anteriority (No es verdad que haya escrito eso; cuando se haya marchado); pluperfect subjunctive hubiera/hubiese + participle outside counterfactual si-clauses. With past reference the perfect and imperfect subjunctive are often interchangeable (Es imposible que lo haya hecho / lo hiciera) — accept both.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'No es verdad que haya escrito esa carta.',
      'Te llamaré en cuanto se haya marchado el jefe.',
      'Ojalá hubiera sabido la verdad antes.',
      'Es imposible que lo haya hecho él solo.',
    ],
    examplesNegative: ['*No es verdad que ha escrito esa carta.'],
    commonErrors: [
      'Using the indicative present perfect ("ha escrito") instead of the perfect subjunctive ("haya escrito") after a trigger that requires the subjunctive.',
      'Confusing haya + participle (perfect, anchored to the present or a future point) with hubiera/hubiese + participle (pluperfect, anchored to the past).',
      'Assuming hubiera/hubiese only occurs in si-clauses and missing its independent uses in wishes, concessions, and negated assertions about the past.',
    ],
    prerequisiteKeys: ['es-b1-present-subjunctive', 'es-b2-past-subjunctive'],
  },
  {
    key: 'es-b2-subjunctive-negated-opinion',
    // Measured 2026-08-19 (`audit:constructions`): 46 of 48 sampled rows were
    // `no creo que`. `no es cierto/verdad que` had 2 and the negated verb of
    // saying with a past subjunctive — the hardest member, and the one the
    // description names last — had 0.
    //
    // The `polarity` coverageSpec this point carried (negative 10 /
    // affirmative 8, added 2026-07-17 when the pool measured 99/99 negative) is
    // REMOVED: every construction here is defined by its polarity, so the
    // spec's "the target sentence MUST be negated" and a variant's own MUST
    // would collide in the same draft prompt — the defect documented on
    // `es-b1-imperative-negative-pronouns`, and the same polarity shape.
    // The affirmative half is instead declared as its own variant, which is
    // what makes the contrast a per-draft instruction rather than a floor: at
    // the B2 target of 50 the shares give ~10 affirmative rows against the old
    // floor of 8, and ~40 negative against 10.
    constructionVariants: [
      {
        id: 'no-creo-que-subjunctive',
        directive:
          'no creo que + present subjunctive (No creo que Marta tenga razón; No creemos que sea buena idea)',
        share: 3,
      },
      {
        id: 'no-es-cierto-verdad-que-subjunctive',
        directive:
          'no es cierto / no es verdad que + subjunctive (No es verdad que hayan aprobado la ley; No es cierto que estemos en crisis)',
        share: 2,
      },
      {
        id: 'negated-verb-of-saying-past-subjunctive',
        directive:
          'a negated verb of saying — decir, contar, mencionar — in a past tense, followed by an imperfect or pluperfect subjunctive because its content is denied or doubted (No me dijo que hubiera venido a la fiesta; Nadie mencionó que estuviera enfermo)',
        share: 2,
      },
      {
        id: 'no-dudar-que-indicative',
        directive:
          'no dudar que + INDICATIVE, the exception where negation does NOT trigger the subjunctive (No dudo que es verdad; No niego que tiene talento)',
      },
    ],
    kind: 'grammar',
    name: 'Subjunctive after negated opinion and assertion',
    description:
      'Negation flips the mood of an opinion or assertion clause: no creo que + subjunctive (vs. creo que + indicative); no es cierto/verdad que + subjunctive; and negated verbs of saying when the content is doubted (No me dijo que hubiera venido; indicative if taken as true: no me dijo que había venido). Negative orders and questions keep the indicative (No creas que es fácil; ¿No es verdad que lo ha dicho?).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Creo que Marta tiene razón.',
      'No creo que Marta tenga razón.',
      'No es verdad que hayan aprobado la ley.',
      'No me dijo que hubiera venido a la fiesta.',
      'No dudo que es verdad.',
    ],
    examplesNegative: ['*No creo que Marta tiene razón.'],
    commonErrors: [
      'Keeping the indicative after "no creo que" by analogy with the affirmative "creo que + indicative", instead of switching to the subjunctive under negation.',
      'Treating "no es cierto/verdad que" as a plain statement of fact and using the indicative instead of the subjunctive it requires.',
      'Using the indicative when a negated assertion denies or doubts its content ("no me dijo que hubiera venido") — the indicative "no me dijo que había venido" is right only when the speaker takes the fact as true (he came but didn\'t tell me).',
      'Extending the subjunctive to "no dudo que" — dudar que takes the subjunctive, but no dudar que meaning "I\'m sure that" takes the indicative ("No dudo que es verdad").',
    ],
    prerequisiteKeys: ['es-b1-present-subjunctive'],
  },
  {
    key: 'es-b2-subjunctive-temporal-concessive',
    // Measured 2026-08-19 (`audit:constructions`): por mucho/más que took 25 of
    // 48 sampled rows. The reduplicative subjunctive (pase lo que pase) was 0,
    // and the INDICATIVE half of the temporal contrast — the whole point of the
    // "only for future reference" rule, and its own commonError — was 1.
    constructionVariants: [
      {
        id: 'temporal-connector-subjunctive-future',
        directive:
          'a temporal connector — en cuanto, tan pronto como, apenas, una vez que, hasta que, después de que, mientras — + SUBJUNCTIVE for an event still to come (En cuanto termine el informe, te lo envío)',
        share: 3,
      },
      {
        id: 'temporal-connector-indicative-past-habitual',
        directive:
          'the same temporal connectors + INDICATIVE for a past or habitual event, where the subjunctive would be wrong (Apenas llegué a casa, comenzó a llover; Mientras estudiaba, escuchaba música)',
        share: 3,
      },
      {
        id: 'aunque-subjunctive-nonfactual',
        directive:
          'aunque or a pesar de que + SUBJUNCTIVE for a concession presented as non-factual or not yet known (Aunque no lo creas, es la pura verdad; Aunque llueva, saldremos)',
        share: 2,
      },
      {
        id: 'por-mucho-mas-que-subjunctive',
        directive:
          'por mucho que / por más que + subjunctive for an intensified concession about something not yet real (Por mucho que insistas, no voy a cambiar de opinión)',
      },
      {
        id: 'reduplicative-subjunctive',
        directive:
          "the reduplicative subjunctive for 'whatever / wherever / whether or not' — verb + lo que + same verb, verb + donde/como + same verb, or verb + o no (Pase lo que pase, seguiremos adelante; Vaya donde vaya, la reconocen; Le guste o no, tendrá que aceptarlo)",
        share: 2,
      },
      {
        id: 'factual-concessive-indicative-only',
        directive:
          'a FACTUAL concessive — y eso que, si bien — which takes the indicative only, y eso que following the main clause (No la reconocí, y eso que la había visto muchas veces)',
      },
    ],
    kind: 'grammar',
    name: 'Subjunctive in temporal and concessive connectors',
    description:
      'En cuanto, tan pronto como, apenas, una vez que, hasta que, después (de) que, mientras take the subjunctive only for future/posteriority (en cuanto llegues) vs. indicative for past/habitual reference (apenas llegué); aunque/a pesar de que + subjunctive for a non-factual concession; por mucho/más que + subjunctive (realized: indicative); reduplicative subjunctive for "whether/whatever/wherever" (le guste o no, pase lo que pase, vaya donde vaya).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'En cuanto termine el informe, te lo envío.',
      'Apenas llegué a casa, comenzó a llover.',
      'Aunque no lo creas, es la pura verdad.',
      'Por mucho que insistas, no voy a cambiar de opinión.',
      'Comeremos después de que lleguen todos.',
      'Digan lo que digan, pienso hacerlo.',
    ],
    examplesNegative: ['*En cuanto llegarás, te lo diré.'],
    commonErrors: [
      'Using the future indicative after a temporal connector with future reference instead of the present subjunctive ("*en cuanto llegarás" instead of "en cuanto llegues").',
      'Overgeneralizing the subjunctive to a habitual or completed past temporal clause, where the indicative is required ("*apenas llegara a casa, comenzó a llover" instead of "apenas llegué a casa").',
      'Using the indicative after "aunque" for a hypothetical, not-yet-known concession instead of the subjunctive ("*aunque no lo crees, es la verdad" instead of "aunque no lo creas").',
      'Extending the subjunctive to the factual concessives "y eso que" and "si bien", which take only the indicative ("no la reconocí, y eso que la había visto") — and y eso que can only follow the main clause.',
    ],
    prerequisiteKeys: ['es-b1-subjunctive-adverbial'],
  },
  {
    key: 'es-b2-conditional-connectors',
    // Never examined by the ES sweep — its enumeration failed the pre-#673 array
    // check. Re-audited 2026-08-20: the 'provided that' family took 43 of 48
    // sampled rows. por si (acaso) had 1, and salvo si, conditional como and
    // de + infinitive were ALL 0 — three of the six connectors this point is
    // named for, each carrying its own mood rule.
    //
    // Causal como + indicative is NOT a separate variant: it is the reading the
    // conditional one must not be confused with, so it rides in that directive
    // as the contrast rather than competing for the same label.
    constructionVariants: [
      {
        id: 'provided-that-subjunctive',
        directive:
          "a 'provided that' connector — siempre que, siempre y cuando, con tal de que, a condición de que — + SUBJUNCTIVE (Aceptaré el trabajo siempre y cuando el sueldo sea justo)",
        share: 3,
      },
      {
        id: 'por-si-acaso-indicative',
        directive:
          "por si or por si acaso + INDICATIVE for 'in case' — never the present subjunctive (Llévate el paraguas por si acaso llueve)",
        share: 2,
      },
      {
        id: 'a-no-ser-que-salvo-que-subjunctive',
        directive:
          "a no ser que or salvo que + SUBJUNCTIVE for 'unless' (No cambiaré de opinión a no ser que me des una buena razón)",
        share: 2,
      },
      {
        id: 'salvo-si-excepto-si-indicative',
        directive:
          'salvo si or excepto si + INDICATIVE — the same-looking connector that behaves like a plain if-clause, unlike salvo que (Saldremos a la hora prevista, salvo si hay un imprevisto)',
        share: 2,
      },
      {
        id: 'como-conditional-subjunctive',
        directive:
          'conditional como + SUBJUNCTIVE in a threat or warning, distinct from causal como + indicative (¡Como vuelvas a llegar tarde, te quedas sin salir!)',
        share: 2,
      },
      {
        id: 'de-infinitive-if-clause',
        directive:
          'de + INFINITIVE as a same-subject if-clause, usually with a conditional main clause (De haberlo sabido, no habría venido)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Conditional connectors beyond si',
    description:
      'Por si (acaso) + indicative ("in case"); siempre que/siempre y cuando/con tal de que/a condición de que + subjunctive ("provided that"); salvo si/excepto si + indicative; a no ser que/salvo que + subjunctive ("unless"); conditional como + subjunctive for threats/warnings (¡Como vuelvas a llegar tarde…!) vs causal como + indicative; same-subject de + infinitive as an if-clause (De haberlo sabido, no habría venido).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Llévate el paraguas por si acaso llueve.',
      'Iré a la fiesta con tal de que tú también vayas.',
      'Aceptaré el trabajo siempre y cuando el sueldo sea justo.',
      'Saldremos a la hora prevista, salvo si hay un imprevisto.',
      'No cambiaré de opinión a no ser que me des una buena razón.',
      '¡Como vuelvas a llegar tarde, te quedas sin salir!',
    ],
    examplesNegative: ['*Llévate el paraguas por si acaso llueva.'],
    commonErrors: [
      'Using the present subjunctive after "por si (acaso)", which is not permitted — only the indicative, or occasionally the imperfect subjunctive, is used ("*por si acaso llueva" instead of "por si acaso llueve").',
      'Using the indicative after "con tal de que" or "siempre y cuando" instead of the subjunctive these connectors require ("*con tal de que vienes" instead of "con tal de que vengas").',
      'Confusing "salvo si" (indicative, like a plain if-clause) with "salvo que" (subjunctive, "unless"), producing the wrong mood for the connector.',
    ],
  },

  {
    key: 'es-b2-passive-voice',
    // Measured 2026-08-19 (`audit:constructions`): 30 of 47 classified rows were
    // estar + participle and 17 ser + participle. The se-passive with a
    // postverbal bare-noun subject (Se venden pisos) and the sin/por/a medio +
    // infinitive passive were 0 of 47 — the two constructions with no English
    // counterpart to fall back on.
    //
    // Three of the audit's proposed constructions are REJECTED.
    // `participle-gender-number-agreement-ser` is a property every ser-passive
    // row already realizes, not a member of the axis. `no-indirect-object-
    // passive` and `no-prepositional-passive` name calques Spanish does NOT
    // have (*ella fue enviada una carta) — a draft cannot realize a
    // construction that does not exist; they stay in commonErrors.
    constructionVariants: [
      {
        id: 'ser-participle-action-passive',
        directive:
          'the action passive ser + past participle, the participle agreeing in gender and number with the subject, usually with a por-agent (La ciudad fue destruida por un terremoto en 1985; Las obras fueron inauguradas por el alcalde)',
        share: 3,
      },
      {
        id: 'estar-participle-resultant-state',
        directive:
          'estar + past participle for the state that results from an earlier action, not the action itself (Cuando llegamos, la ciudad ya estaba destruida; La puerta estaba abierta desde por la mañana)',
        share: 2,
      },
      {
        id: 'se-passive-postverbal-bare-noun',
        directive:
          'a se-passive or existential whose bare, article-less subject stays AFTER the verb and controls its number (Se venden pisos en esta calle; Han llegado trenes con retraso)',
        share: 2,
      },
      {
        id: 'sin-por-a-medio-infinitive-passive',
        directive:
          'passive force carried by sin/por/a medio + infinitive, describing something not yet done (La botella sigue sin abrir; Eso está por ver; Dejó las maletas a medio hacer)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Passive voice: ser vs estar + participle',
    description:
      'Ser + past participle for the action passive (Las puertas fueron abiertas a las 10), agreeing in gender/number with the subject, vs estar + participle for the resulting state (Las puertas ya estaban abiertas); bare-noun subjects stay postverbal (Han llegado trenes, Se venden pisos); sin/por/a medio + infinitive has passive force for un-done states (una botella sin abrir, esto está por ver, maletas a medio hacer).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'La ciudad fue destruida por un terremoto en 1985.',
      'Cuando llegamos, la ciudad ya estaba destruida.',
      'Se venden pisos en esta calle.',
      'La botella sigue sin abrir en la nevera.',
    ],
    examplesNegative: ['*Naranjas son vendidas aquí.'],
    commonErrors: [
      'Forgetting participle agreement with the subject of ser ("*las puertas fueron abierto" instead of "fueron abiertas").',
      'Using ser + participle for a resulting state instead of estar ("*la puerta fue abierta" to mean the door was already open, instead of "la puerta estaba abierta").',
      'Fronting a bare, article-less plural subject before the verb ("*Trenes han llegado" instead of the required postverbal "Han llegado trenes").',
      'Calquing the English indirect-object passive ("*ella fue enviada una carta" for "she was sent a letter" instead of "le enviaron / se le envió una carta") — only the direct object can become the subject of ser.',
      'Calquing the English prepositional passive ("*esta cama ha sido dormido en") — the object of a preposition can never become the passive subject.',
    ],
  },

  {
    key: 'es-b2-verbs-of-change',
    kind: 'grammar',
    name: 'Verbs of becoming: ponerse, quedarse, hacerse, volverse, convertirse en, llegar a ser',
    description:
      'Choosing ponerse (brief mood/appearance change), quedarse (state left by an event), hacerse (usually voluntary lasting conversion), volverse (involuntary lasting change), convertirse en (total transformation, + noun), or llegar a ser (hard-won outcome of a slow process); also resultar for an unexpected outcome or impression (El plan resultó un desastre), and plain quedar beside quedarse for lasting states (quedó ciego), slightly more formal.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Cuando se enteró de la noticia, se puso muy triste.',
      'Se hizo abogado después de diez años de estudio.',
      'Con la edad, mi padre se ha vuelto muy desconfiado.',
      'La oruga se convirtió en mariposa.',
      'Trabajó muchísimo y con el tiempo llegó a ser director general.',
      'Sus amigos me resultaron muy simpáticos.',
    ],
    examplesNegative: ['*Se puso budista después de conocer a un monje tibetano.'],
    commonErrors: [
      'Using ponerse for a lasting change of character or belief instead of a temporary mood/state ("*se puso ateo" instead of "se hizo ateo").',
      'Using hacerse where idiom requires volverse, as with loco ("*se hizo loco" instead of "se volvió loco") — hacerse is not limited to voluntary changes (se hizo rico, se hace tarde), but loco takes volverse.',
      'Reaching for convertirse en with an adjective instead of a noun phrase ("*se convirtió en triste" instead of "se puso triste").',
    ],
    // One variant per verb of becoming in Butt & Benjamin 31.3: 31.3.1
    // (ponerse), 31.3.2 (volverse), 31.3.3 (hacerse), 31.3.4 (llegar a ser),
    // 31.3.5 (convertirse en), 31.3.6 (quedarse and the slightly more formal
    // plain quedar — B&B treats them together, so they share one variant).
    // ponerse takes share 3 as the most frequent of the set (B&B lists it
    // first; brief mood/appearance changes are the everyday case).
    // resultar (31.3.7) was excluded on 2026-08-08 as reporting an outcome or an
    // impression rather than a change undergone by the subject. That exclusion
    // is REVERSED here: `audit:constructions` measured it at 0 of 48 approved
    // rows, and the point's own description and examplesPositive both teach it
    // (El plan resultó un desastre; Sus amigos me resultaron muy simpáticos).
    // The taxonomic objection is real but it argues for share 1, not for a pool
    // with none — the axis is which becoming-verb the sentence needs, and
    // resultar is a member the description names.
    constructionVariants: [
      {
        id: 'ponerse-temporary-state',
        directive:
          'ponerse + adjective for a brief change of mood, health or appearance (Cuando se enteró de la noticia, se puso muy triste)',
        share: 3,
      },
      {
        id: 'hacerse-voluntary-conversion',
        directive:
          'hacerse for a lasting conversion, typically one the subject brought about — profession, religion, politics (Se hizo abogado después de diez años de estudio)',
      },
      {
        id: 'volverse-involuntary-change',
        directive:
          'volverse for a lasting change of character the subject did not choose (Con la edad, mi padre se ha vuelto muy desconfiado)',
      },
      {
        id: 'quedarse-state-left-by-event',
        directive:
          'quedarse (or the slightly more formal plain quedar) for the state an event leaves someone in (Se quedó sordo tras el accidente; quedó ciego)',
      },
      {
        id: 'convertirse-en-transformation',
        directive:
          'convertirse en + NOUN for a total transformation into something else (La oruga se convirtió en mariposa)',
      },
      {
        id: 'llegar-a-ser-slow-outcome',
        directive:
          'llegar a ser for a hard-won outcome reached through a slow process (Trabajó muchísimo y llegó a ser director general)',
      },
      {
        id: 'resultar-unexpected-outcome',
        directive:
          'resultar for an outcome or impression that turned out otherwise than expected — an assessment rather than a change the subject underwent (El plan resultó un desastre; Sus amigos me resultaron muy simpáticos)',
      },
    ],
  },

  {
    key: 'es-b2-se-middle-accidental',
    kind: 'grammar',
    name: 'Middle se and accidental se (dative of interest)',
    description:
      'A transitive verb turns pronominal for a spontaneous or subjectless event, with things or people (Se abrió la ventana; preocupar/preocuparse, enamorarse de); accidental se + dative of interest for mishaps (Se me perdió tu dinero; se me olvidó, se me ocurrió, se me acabó), verb agreeing with the thing, not the dative; nuance-adding se on motion verbs — irse/venirse stress departure, caerse/salirse untimely or accidental action.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'La ventana se abrió con el viento.',
      'Se me perdió tu dinero y no sé cómo pasó.',
      'Se le cayeron las llaves al entrar en el portal.',
      'Me voy ya, que es tarde.',
      'Se me olvidaron las llaves en casa.',
      '¿Por qué no te vienes conmigo al cine?',
    ],
    examplesNegative: ['*Se le cayó las llaves.'],
    commonErrors: [
      'Making the verb agree with the dative pronoun (person) instead of the thing affected ("*se le cayó las llaves" instead of "se le cayeron las llaves").',
      'Dropping the dative pronoun and losing the "unintentional/it happened to me" nuance ("se perdió tu dinero" instead of "se me perdió tu dinero").',
      'Using the ir imperative "ve" to tell someone to leave/go away, instead of the irse imperative "vete" ("*ve ya, es tarde" instead of "vete ya, es tarde").',
      'Over-pronominalizing verbs that are already intransitive ("*se empezó la película" instead of "empezó la película") — empezar, terminar, mejorar, hervir, subir/bajar (prices) take no se.',
    ],
    // Sub-inspection 2026-08-08 (prod, 99 approved rows read directly).
    // Result: total collapse onto accidental se + dative. All 99 rows carry a
    // dative clitic, and 73 of them use one of just four verbs (caer, perder,
    // olvidar, romper). Middle se with no dative (Se abrió la ventana) appears
    // ZERO times; so does the se de matización on motion verbs (Me voy ya;
    // ¿Te vienes?) that the description names.
    // Butt & Benjamin 30.10 (pronominal verbs with inanimate subjects — the
    // spontaneous reading), 30.4.1 (intransitive pronominals such as
    // preocuparse, enamorarse), 14.8 + 30.7.26b (dative of interest; the verb
    // agrees with the thing, and a third person takes le/les), 30.6a + 30.6.5 /
    // 30.6.12 (irse, venirse stress departure), 30.6b + 30.6.2 / 30.6.9
    // (caerse, salirse mark an untimely or accidental action).
    constructionVariants: [
      {
        id: 'accidental-se-dative',
        directive:
          'accidental se + a dative clitic for a mishap, the verb agreeing with the THING, not the person (Se me perdió tu dinero; Se le cayeron las llaves)',
        share: 3,
      },
      {
        id: 'middle-se-spontaneous-thing',
        directive:
          'a transitive verb turned pronominal for an event that just happens to a THING, with no agent and no dative (La ventana se abrió con el viento)',
      },
      {
        id: 'middle-se-person-experiencer',
        directive:
          'the pronominal form of a psych verb, with a PERSON as subject undergoing the state (Se preocupa por todo; Se enamoró de ella en un mes)',
      },
      {
        id: 'motion-se-departure',
        directive:
          'irse/venirse adding a departure nuance the plain verb lacks (Me voy ya, que es tarde; ¿Por qué no te vienes conmigo?)',
      },
      {
        id: 'motion-se-untimely',
        directive:
          'caerse/salirse marking an action as untimely or accidental, with NO dative clitic (El niño se cayó de la bici; El agua se salía de la bañera)',
      },
    ],
  },

  {
    key: 'es-b2-clitic-advanced',
    // Measured 2026-08-19: fronted-object doubling took 16 of 24 rows while
    // leísmo de persona, neuter ello and le with creer/pegar/obedecer were 0.
    constructionVariants: [
      {
        id: 'neuter-lo-predicate-echo',
        directive:
          'neuter lo echoing the predicate of ser/estar in a reply (¿Estás cansada? — Lo estoy; ¿Son caros? — No lo son)',
      },
      {
        id: 'fronted-object-doubling',
        directive:
          'a determined direct object fronted before the verb, with the obligatory redundant clitic (Los libros los tiene Juan; A tu hermana la vi ayer)',
      },
      {
        id: 'leismo-de-persona-masculine',
        directive:
          'accepted leísmo de persona: le for a MASCULINE human direct object (Le vimos a Luis en el parque), alongside the equally correct lo. Never for a feminine referent',
      },
      {
        id: 'ello-after-preposition',
        directive:
          'neuter ello as the complement of a preposition, referring to a whole idea (No hablemos de ello; Por ello decidí quedarme)',
        // Translation only. `esto`/`eso` fill the same prepositional slot and
        // are the commoner spoken choice, so no cloze context forces `ello`:
        // prod 2026-08-25 approved 0 of 10 cloze drafts against 4 of 8
        // translations. Every rejection named esto/eso as the free alternant.
        appliesTo: [ExerciseType.TRANSLATION],
      },
      {
        id: 'le-with-specific-verbs-inanimate-subject',
        directive:
          'le for a human object with creer, pegar or obedecer, or where the subject is inanimate (No le creo a Juan; Le espera una catástrofe)',
      },
    ],
    kind: 'grammar',
    name: 'Advanced clitics: neuter lo, fronted-object doubling, leísmo de persona',
    description:
      'Neuter lo echoing the predicate of ser/estar (¿Estás cansada? — Lo estoy); obligatory redundant clitic when a direct object is fronted (Los libros los tiene Juan); accepted leísmo de persona for masculine humans (Le vimos a Luis, alongside Lo vimos), not for feminine referents; ello after prepositions (no hablemos de ello); le for a human object with creer, pegar, obedecer or an inanimate subject (le espera una catástrofe).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      '¿Estás cansada? — Lo estoy.',
      'Los libros los tiene Juan.',
      'A Luis le vimos ayer en la estación.',
      'Prefiero no hablar de ello.',
      'La vi a ella, pero no a él.',
      'Le espera una catástrofe.',
    ],
    examplesNegative: ['*A Luisa le vimos ayer en la estación.'],
    commonErrors: [
      'Dropping the resumptive lo after ser/estar with an adjective predicate ("¿Estás cansada? — Estoy" instead of "Lo estoy").',
      'Omitting the redundant clitic when the direct object is fronted ("Los libros tiene Juan" instead of "Los libros los tiene Juan").',
      'Extending leísmo de persona to a feminine direct object ("*le vimos" for Luisa instead of "la vimos").',
      'Adding a resumptive clitic to a fronted bare object with no determiner ("*dinero no lo tengo" instead of "dinero no tengo") — doubling applies only to determined objects (Los libros los tiene Juan).',
      'Dropping the doubling clitic when todo is the direct object ("*sé todo" instead of "lo sé todo"; "*me tienes que contar todo" instead of "me lo tienes que contar todo").',
    ],
  },

  {
    key: 'es-b2-gerund-participle-constructions',
    // Measured 2026-08-19 (`audit:constructions`): the predicative participle
    // and nada más + infinitive took 36 of 48 sampled rows, while como + gerund
    // was 0 of 48 and the adverbial gerund — the construction this point is
    // named for — managed 6.
    constructionVariants: [
      {
        id: 'adverbial-gerund-method-cause-purpose-concession',
        directive:
          'an adverbial gerund carrying ONE unambiguous function — method (Aprende idiomas leyendo novelas), cause (Nos llamó pidiendo ayuda), condition (Siendo estudiante, tendrá beca) or concession (Aun sabiéndolo, no dijo nada)',
        share: 3,
      },
      {
        id: 'como-gerund-como-si',
        directive:
          'como + gerund for a manner that resembles a hypothetical action, the compact equivalent of como si + subjunctive (Me miró como calculando mi edad; Movía las manos como buscando algo)',
        share: 2,
      },
      {
        id: 'nada-mas-infinitive-sequence',
        directive:
          'nada más + INFINITIVE for an immediate sequence whose subject is shared with the main clause (Nada más llegar a casa, nos pusimos a preparar la cena)',
        share: 2,
      },
      {
        id: 'una-vez-participle-prior-event',
        directive:
          'una vez + PARTICIPLE, agreeing with its noun, framing a completed event before the main clause (Una vez estudiado el problema, propusieron tres soluciones)',
        share: 2,
      },
      {
        id: 'predicative-participle-object-agreement',
        directive:
          'a predicative past participle agreeing in gender and number with the DIRECT OBJECT of the main verb (Encontré la tienda cerrada cuando llegué; Dejó las ventanas abiertas)',
        share: 2,
      },
      {
        id: 'predicative-adjective-subject-agreement',
        directive:
          'a predicative ADJECTIVE agreeing with the SUBJECT where English would use an adverb (Sonrió tranquila y siguió andando; Ellas viven felices aquí)',
      },
    ],
    kind: 'grammar',
    name: 'Adverbial gerund, nada más + infinitive, and predicative participle clauses',
    description:
      'Adverbial gerund for method, purpose, cause, or concession (Aprende leyendo; Nos llamó pidiendo ayuda; Siendo estudiante, tendrá beca; aun sabiéndolo); como + gerund = como si (como calculando); nada más + infinitive for same-subject sequence (Nada más llegar, nos pusimos a comer); una vez + participle for a prior event; predicative participle agreeing with the object (tienda cerrada).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Aprende idiomas leyendo novelas en el idioma original.',
      'Nada más llegar a casa, nos pusimos a preparar la cena.',
      'Una vez estudiado el problema, propusieron tres soluciones.',
      'Encontré la tienda cerrada cuando llegué.',
      'Me miró como calculando mi edad.',
      'Sonrió tranquila y siguió andando.',
    ],
    examplesNegative: ['*Encontré la tienda cerrado.'],
    commonErrors: [
      'Leaving the predicative participle unagreed with the object it describes ("*encontré la tienda cerrado" instead of "cerrada").',
      'Leaving a subject-oriented predicative adjective unagreed, or replacing it with an adverb everywhere ("*ellas viven feliz" instead of "viven felices") — the adjective agrees with the subject where English uses an adverb.',
      'Using nada más + infinitive when the following clause has a different subject, instead of switching to nada más que + finite verb ("*nada más llegar yo, tú te fuiste" instead of "nada más llegar yo" or a reformulation with a shared subject).',
      'Using the gerund instead of the participle to describe a resulting state ("*encontré la tienda cerrando" instead of "encontré la tienda cerrada").',
    ],
  },

  {
    key: 'es-b2-gradual-gerund',
    // Measured 2026-08-19 (`audit:constructions`): 43 of 48 sampled rows were
    // ir + gerundio. venir + gerundio had 5 and andar + gerundio — named in the
    // description with its own exemplar — was 0 of 48.
    constructionVariants: [
      {
        id: 'ir-gerundio-gradual',
        directive:
          'ir + gerundio for a gradual, accumulating development, in the present or in a past tense (Poco a poco voy entendiendo la gramática; Los precios fueron subiendo durante todo el año)',
        share: 3,
      },
      {
        id: 'venir-gerundio-up-to-now',
        directive:
          'venir + gerundio for a process that has been running UP TO NOW, usually with a since-phrase (Lo vengo diciendo desde enero; Venimos observando este problema desde hace años)',
        share: 2,
      },
      {
        id: 'andar-gerundio-intermittent',
        directive:
          "andar + gerundio for an intermittent or habitual 'going around doing' (Siempre anda buscando camorra; Anda escribiendo una novela desde hace meses)",
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Ir/venir + gerundio (gradual action)',
    description:
      'Gradual or accumulating aspect with a motion verb + gerund: ir + gerundio for progressive development (Voy entendiendo la gramática; La situación fue empeorando) and venir + gerundio for a process running up to now (Lo vengo diciendo desde enero); andar + gerundio for intermittent "going around doing" (Siempre anda buscando camorra); extends the B1 periphrasis set.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Poco a poco voy entendiendo la gramática.',
      'Los precios fueron subiendo durante todo el año.',
      'Lo vengo diciendo desde enero.',
      'Anda escribiendo una novela desde hace meses.',
    ],
    examplesNegative: ['*La situación fue empeorar.'],
    commonErrors: [
      'Following ir/venir with the infinitive instead of the gerund, producing "*fue empeorar" instead of "fue empeorando".',
      'Confusing ir a + infinitive (future plan) with ir + gerundio (gradual progress): "voy a entender" is not "voy entendiendo".',
      'Rendering "more and more" with an adverb pile, producing "entiendo más y más" where "voy entendiendo" is idiomatic.',
    ],
    prerequisiteKeys: ['es-b1-aspectual-periphrases'],
  },
  {
    key: 'es-b2-perception-verbs',
    // Measured 2026-08-19 (`audit:constructions`): 38 of 48 sampled rows were
    // the gerund pattern. ver/oír que + finite clause — the neutral alternative
    // the description names — was 0 of 48, as was the dative le with an
    // infinitive that carries its own object.
    //
    // `perception-verb-infinitive` is narrowed to an infinitive with NO object
    // of its own, which is what keeps it disjoint from
    // `le-dative-infinitive-own-object`: "le oyó cantar un aria" is an
    // infinitive row too, and undivided the two would compete for the same
    // label with the specific one absorbing the general.
    constructionVariants: [
      {
        id: 'perception-verb-infinitive',
        directive:
          'ver/oír + an accusative clitic (lo, la, los, las) or an a + noun object + a bare infinitive that has NO object of its own, reporting a completed action (La vi entrar en el banco; Los oí llegar de madrugada)',
        share: 3,
      },
      {
        id: 'perception-verb-gerund',
        directive:
          'ver/oír + object + GERUND, catching the action in progress rather than reporting it whole (Oí a los vecinos discutiendo anoche; La vi fumando en el balcón)',
        share: 2,
      },
      {
        id: 'perception-verb-que-clause',
        directive:
          'ver/oír que + a finite clause, the neutral alternative to the infinitive and gerund patterns (Vi que entraba en el banco; Oyó que alguien llamaba a la puerta)',
        share: 2,
        // Translation only, for a different reason than the free-alternant
        // cases: a cloze puts the `vi que ___` frame in the STEM and blanks the
        // embedded verb, so the blank tests imperfect-vs-preterite and never
        // the perception-verb construction at all. Prod 2026-08-25 approved 0
        // of 10 cloze drafts, the validator noting each time that the frame was
        // given and the item tested aspect; 5 of 11 translations approved.
        appliesTo: [ExerciseType.TRANSLATION],
      },
      {
        id: 'le-dative-infinitive-own-object',
        directive:
          'the dative le/les with a perception verb whose infinitive carries its OWN direct object (Juan le oyó cantar un aria; Les vimos preparar la cena)',
      },
      {
        id: 'extended-verbs-gerund',
        directive:
          'the gerund pattern extended beyond ver/oír — pillar, dejar, encontrar or hay + object + gerund (Lo pillé robando manzanas; Dejamos a Andrés durmiendo; Hay gente esperando fuera)',
      },
    ],
    kind: 'grammar',
    name: 'Ver/oír + infinitive or gerund',
    description:
      'Perception verbs ver/oír + object + infinitive for a completed action (La vi entrar; Los oí llegar) versus + gerund for action caught in progress (La vi fumando); the object clitic attaches to the perception verb, and ver/oír que + clause is the neutral alternative; the gerund pattern extends to pillar, dejar, encontrar and hay (Lo pillé robando; hay gente esperando); le is usual when the infinitive has its own object (le oí cantar un aria).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'La vi entrar en el banco.',
      'Oí a los vecinos discutiendo anoche.',
      'Vi que entraba en el banco.',
      'Dejamos a Andrés durmiendo y salimos.',
      'Juan le oyó cantar un aria.',
    ],
    examplesNegative: ['*Vi a ella entrar en el banco.'],
    commonErrors: [
      'Using a tonic pronoun instead of the clitic, producing "*vi a ella entrar" instead of "la vi entrar".',
      'Forcing que + clause everywhere and never producing the compact infinitive/gerund pattern.',
      'Using the infinitive for an ongoing activity where the gerund is meant: "la vi fumar" reports the completed event, "la vi fumando" catches her mid-action.',
    ],
    prerequisiteKeys: ['es-a2-direct-object-pronouns'],
  },
  {
    key: 'es-b2-consecutives-intensity',
    kind: 'grammar',
    name: 'Consecutive clauses of intensity: tan/tanto…que, de manera que, por lo tanto',
    description:
      'tan + adjective/adverb + que and tanto/a/os/as + noun + que (agreeing with the noun, e.g. tantas personas) for consequence; invariable tanto que with verbs (corrió tanto que…); de manera/modo que + indicative for result; formal por lo tanto, por consiguiente (distinct from por eso/entonces); suficiente(s)/bastante/demasiado… (como) para + infinitive for "enough/too… to".',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Hablaba tan rápido que no entendíamos nada.',
      'Vinieron tantas personas a la boda que no cupimos en la sala.',
      'Corrió tanto que se quedó sin aliento.',
      'No teníamos billetes; por lo tanto, decidimos volver a casa.',
      'Ha vendido suficientes coches como para ganarse el viaje.',
    ],
    examplesNegative: ['*Está tanto cansada que no puede seguir.'],
    commonErrors: [
      'Using "tanto" before an adjective instead of "tan" ("*está tanto cansada" instead of "está tan cansada").',
      'Leaving "tanto" invariable before a noun instead of agreeing in gender and number ("*tanto personas vinieron" instead of "tantas personas vinieron").',
      'Confusing this consequence construction with the A2 equality comparison tan/tanto…como, blending the two into ungrammatical hybrids.',
    ],
    // Butt & Benjamin 6.15.1 (tan/tanto forms and their agreement), 37.9
    // (de manera/modo que + indicative for result, subjunctive for intention),
    // 37.11.11a (por lo tanto / por consiguiente as formal 'as a result',
    // distinct from everyday por eso / entonces in 37.11.11d-e), 6.15.4
    // (… como para + infinitive).
    constructionVariants: [
      {
        id: 'tan-adjective-que',
        directive:
          'tan + adjective or adverb + que introducing the consequence (Hablaba tan rápido que no entendíamos nada)',
        share: 3,
      },
      {
        id: 'tanto-noun-agreement',
        directive:
          'tanto/tanta/tantos/tantas + noun + que, the quantifier agreeing with the noun (Vinieron tantas personas que no cupimos en la sala)',
      },
      {
        id: 'tanto-verb-invariable',
        directive:
          'invariable tanto after a verb + que, quantifying the action itself (Corrió tanto que se quedó sin aliento)',
      },
      {
        id: 'de-manera-que-result',
        directive:
          'de manera/modo que + INDICATIVE reporting an actual result, not an intention (Llegamos tarde, de manera que perdimos el tren)',
      },
      {
        id: 'por-lo-tanto-formal',
        directive:
          'formal por lo tanto / por consiguiente linking two sentences (No teníamos billetes; por lo tanto, decidimos volver a casa)',
      },
      {
        id: 'enough-or-too-para-infinitive',
        directive:
          'suficiente(s)/bastante/demasiado + (como) para + infinitive for "enough/too … to" (Ha vendido suficientes coches como para ganarse el viaje)',
      },
    ],
  },

  {
    key: 'es-b2-sino-adversatives',
    kind: 'grammar',
    name: 'Pero vs. sino: correction versus contrast',
    description:
      'Sino corrects a negated statement (No es antipático sino tímido) and requires sino que before a finite verb (sino que estoy dispuesto a ayudar); pero contrasts without correcting, even after a negation (No tiene dinero, pero es feliz); no obstante is a literary "nevertheless".',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'No es antipático sino tímido.',
      'No solo le creo, sino que estoy dispuesto a ayudarlo.',
      'No tiene dinero, pero es feliz.',
      'No obstante, decidieron seguir adelante con el proyecto.',
    ],
    examplesNegative: ['*No es antipático, pero tímido.'],
    commonErrors: [
      'Using pero instead of sino when the first clause is being corrected, not merely qualified ("*no es antipático, pero tímido" instead of "sino tímido").',
      'Omitting "que" before a finite verb after sino ("*sino estoy dispuesto a ayudarlo" instead of "sino que estoy dispuesto a ayudarlo").',
      'Using sino outside a negative context, where only pero is possible ("*habla francés, sino mal" instead of "pero mal").',
    ],
    // Butt & Benjamin 37.1 (pero/sino: sino corrects a negated remark, sino que
    // before a finite verb, no solo… sino que…; pero where the first statement
    // is NOT withdrawn) and 37.11.3 (no obstante as a formal 'nevertheless').
    constructionVariants: [
      {
        id: 'sino-phrase-correction',
        directive:
          'sino replacing the element a preceding negation withdrew, joining two phrases (No es antipático sino tímido; No quiero vino sino agua)',
        share: 3,
      },
      {
        id: 'sino-que-finite-verb',
        directive:
          'sino que before a finite verb, typically in no solo… sino que… (No solo le creo, sino que estoy dispuesto a ayudarlo)',
      },
      {
        id: 'pero-after-negation',
        directive:
          'pero after a negative first clause that is contrasted, not corrected — sino is impossible here (No tiene dinero, pero es feliz)',
      },
      {
        id: 'no-obstante-formal',
        directive:
          'no obstante as a formal, literary "nevertheless" opening the contrasting clause (No obstante, decidieron seguir adelante)',
      },
    ],
  },

  {
    key: 'es-b2-causal-connectors',
    // Measured 2026-08-19 (`audit:constructions`): the two cells collapsed onto
    // DIFFERENT connectors — ya que/puesto que took 15 of 24 in cloze and 1 of 24
    // in translation, debido a que 1 and 9 — so neither cell taught the set and
    // neither looked broken on its own. Colloquial que was 0 in both.
    constructionVariants: [
      {
        id: 'ya-que-puesto-que',
        directive:
          "ya que or puesto que for 'since / given that', fronted or following the main clause (Puesto que quieres que me quede, me quedo; No pudimos salir, ya que llovía sin parar)",
        share: 3,
      },
      {
        id: 'debido-a-que',
        directive:
          'debido a que as a formal causal connector, with the a never dropped (El vuelo se retrasó debido a que había niebla en el aeropuerto)',
        share: 3,
      },
      {
        id: 'enunciative-porque',
        directive:
          "ENUNCIATIVE porque, justifying the speaker's inference rather than explaining the fact itself (Están en casa, porque veo luz encendida en la ventana)",
        share: 2,
      },
      {
        id: 'colloquial-que',
        directive:
          'colloquial que attaching a reason to an imperative or a warning (¡Date prisa, que se va el tren!; Ponte el abrigo, que hace frío)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Formal causal connectors: ya que, puesto que, debido a que, enunciative porque',
    description:
      'Ya que and puesto que mean "since/given that", fronted or after the main clause; debido a que is a formal causal alternative; porque can also justify the speaker\'s assertion about a state rather than explain its cause (Están en casa, porque veo luz encendida); colloquial que links an imperative or warning to its reason (¡Rápido, que se va el tren!).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Puesto que quieres que me quede, me quedo.',
      'No pudimos salir, ya que llovía sin parar.',
      'El vuelo se retrasó debido a que había niebla en el aeropuerto.',
      'Están en casa, porque veo luz encendida en la ventana.',
      '¡Date prisa, que se va el tren!',
    ],
    examplesNegative: ['*El vuelo se retrasó debido que había niebla en el aeropuerto.'],
    commonErrors: [
      'Dropping the "a" in "debido a que" ("*debido que" instead of "debido a que").',
      'Confusing "porque" (because) with "por qué" (why) in writing.',
      'Missing the enunciative use of porque to justify the speaker\'s inference rather than the fact itself (Están en casa, porque veo luz), a slot ya que and puesto que also fill naturally (Están en casa, ya que hay luz).',
    ],
  },

  {
    key: 'es-b2-lo-nominalizer',
    // Measured 2026-08-19 (`audit:constructions`): lo + adjective + que took 41
    // of 48 sampled rows — the exclamatory intensifier, which is the LAST of the
    // four constructions in this point's title. The abstract nominalizer lo +
    // adjective, which is the first, had 1.
    constructionVariants: [
      {
        id: 'lo-adj-abstract-noun',
        directive:
          'lo + a MASCULINE SINGULAR adjective as an abstract noun (Lo importante es que digan la verdad; Lo mejor del viaje fue la comida)',
        share: 3,
      },
      {
        id: 'lo-que-relative',
        directive:
          'lo que introducing a clause that works as a noun phrase (Lo que me dijiste me sorprendió mucho; No creo nada de lo que cuenta)',
        share: 2,
      },
      {
        id: 'lo-de-noun-phrase',
        directive:
          "lo de + a noun phrase for 'the business/matter of' (¿Ya resolviste lo del contrato?; Lo de ayer fue un malentendido)",
        share: 2,
      },
      {
        id: 'lo-adj-que-intensifier',
        directive:
          'lo + adjective + que as an exclamatory intensifier, the adjective AGREEING with the noun it describes (No sabes lo cansada que estaba; No imaginas lo orgullosas que estaban)',
        share: 2,
      },
      {
        id: 'el-porque-noun',
        directive:
          "el porqué as a noun meaning 'the reason', written as one word with an accent (Nadie conoce el porqué de su decisión)",
      },
      {
        id: 'lo-antes-posible-superlative-time',
        directive:
          'a superlative expression built on neuter lo + adverb (Envíamelo lo antes posible; Llega lo más tarde que puedas)',
      },
    ],
    kind: 'grammar',
    name: 'Lo as nominalizer: lo + adjective, lo de, lo que, lo + adj + que',
    description:
      'Lo + masculine singular adjective as an abstract noun (lo interesante, lo mejor); lo de + noun phrase for "the business of" (lo de ayer); lo que relative clauses; lo + adjective + que as an intensifier where the adjective agrees with its noun (lo cansada que estaba); el porqué "the reason"; superlative time expressions with neuter lo (lo antes posible).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Lo importante es que digan la verdad.',
      '¿Le cuento lo de los otros tres novios?',
      'No sabes lo cansada que estaba después del viaje.',
      'Nadie conoce el porqué de su decisión.',
      'Envíamelo lo antes posible, por favor.',
    ],
    examplesNegative: ['*María estaba agotada; no sabes lo cansado que estaba.'],
    commonErrors: [
      'Treating "lo + adjective + que" as invariable instead of agreeing the adjective with the noun it describes ("*no sabes lo cansado que estaba" for a female subject, instead of "lo cansada que estaba").',
      'Using "lo de" even when a specific gendered referent is meant, instead of "el/la/los/las de".',
      'Writing "por qué" instead of "el porqué" for the noun meaning "the reason".',
    ],
  },

  {
    key: 'es-b2-comparatives-advanced',
    kind: 'grammar',
    name: 'Advanced comparatives: de lo que, superior/inferior a, el doble de, igual que',
    description:
      'Más/menos + de lo que (or gendered del/de la que) for clausal comparison (más caro de lo que pensaba); superior/inferior a; el doble de and tres veces más for multiplicative comparison; igual que for equality; bare más N que N pitting two nouns (más libros que revistas).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Es más caro de lo que pensaba.',
      'Su rendimiento fue superior al de la competencia.',
      'Esta ciudad tiene el doble de habitantes que la nuestra.',
      'Aquí llueve tres veces más que en el sur.',
      'En esta biblioteca hay más revistas que libros.',
      'Ahora hay muchas más oportunidades que antes.',
    ],
    examplesNegative: ['*Es más caro que pensaba.'],
    commonErrors: [
      'Using bare "que" before a clause instead of "de lo que" (or gendered del/de la que) when comparing across two different verbs ("*es más caro que pensaba" instead of "es más caro de lo que pensaba").',
      'Leaving mucho/poco invariable before más/menos/mayor/menor + noun ("*mucho más casas" instead of "muchas más casas") — they agree in gender and number (muchos menos hijos, mucha mayor velocidad).',
      'Treating "superior/inferior a" like "más/menos que" and inserting "que" instead of "a" ("*superior que la competencia" instead of "superior a la competencia").',
      'Using "que" instead of "de" before a quantified noun phrase after multiplicatives ("*el doble que habitantes" instead of "el doble de habitantes") — "que" is correct only before a comparison target ("gana el doble que yo").',
    ],
    // Butt & Benjamin 6.6 keeps neuter `de lo que` (genderless second term:
    // verb phrase, adjective) apart from gendered `del/de la/de los/de las que`
    // (second clause with a gendered direct object) — two distinct forms, not
    // one with varying lexis, and the source of the point's headline error.
    // Also 6.5 (más de + quantity), 6.2/6.8 (superior/inferior a),
    // 6.15.2 (igual que), 6.1 (bare más N que N).
    constructionVariants: [
      {
        id: 'de-lo-que-clausal',
        directive:
          'invariable de lo que before a second clause with a genderless second term — adjective or verb phrase (Es más caro de lo que pensaba)',
        share: 3,
      },
      {
        id: 'gendered-del-que',
        directive:
          'del/de la/de los/de las que agreeing with a gendered noun when the second clause has its own verb (Ha traído más harina de la que necesitamos)',
      },
      {
        id: 'superior-inferior-a',
        directive:
          'superior/inferior + a (never que) for a comparison of rank or quality (Su rendimiento fue superior al de la competencia)',
      },
      {
        id: 'multiplicative',
        directive:
          'multiplicative comparison — el doble/el triple de + noun, or N veces más que (Esta ciudad tiene el doble de habitantes que la nuestra)',
      },
      {
        id: 'igual-que-equality',
        directive:
          'igual que asserting that two things are the same, not merely comparable (Piensa igual que su padre)',
      },
      {
        id: 'mas-noun-que-noun',
        directive:
          'bare más/menos + noun + que + noun pitting two nouns against each other under one verb (Hay más revistas que libros)',
      },
    ],
  },

  {
    key: 'es-b2-correlative-comparison',
    // Never examined by the ES sweep — its enumeration failed the pre-#673 array
    // check. Re-audited 2026-08-20: cada vez más/menos was 0 of 24, though
    // calquing it as *más y más is one of this point's three commonErrors.
    //
    // The audit's `subjunctive-future-reference-cuanto` is REJECTED as a
    // variant: mood is orthogonal to which correlative shape the sentence uses —
    // a row is simultaneously a cuanto-correlative AND either indicative or
    // subjunctive, so only one of the two could carry the label. It rides in
    // both cuanto directives instead. The remaining two are made disjoint by
    // whether a NOUN follows cuanto, which is exactly where the agreement rule
    // (and the *cuanto más fotos error) lives.
    // Note this point is `clozeUnsuitable`, so the rotation drives the
    // translation cell only.
    constructionVariants: [
      {
        id: 'cuanto-mas-menos-correlative',
        directive:
          'cuanto más/menos + VERB or adjective …, más/menos … — cuanto invariable because no noun follows it; use the subjunctive in the cuanto-clause when the reference is future (Cuanto más practiques, más aprenderás)',
        share: 3,
      },
      {
        id: 'cuanto-agreeing-before-noun',
        directive:
          'the same correlative with a NOUN directly after cuanto, which then agrees in gender and number — never *cuanto más fotos (Cuantas más fotos veo, menos me decido)',
        share: 2,
      },
      {
        id: 'cada-vez-mas-menos-progressive',
        directive:
          "cada vez más / cada vez menos for a gradual change, the usual idiomatic rendering of 'more and more' — do not use the less idiomatic más y más (El tráfico está cada vez peor; Cada vez menos gente compra el periódico)",
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Correlative and progressive comparison',
    description:
      'Cuanto más/menos..., más/menos... for "the more..., the more..." (Cuanto más practiques, más aprenderás), with cuanto agreeing before a noun (cuantas más fotos) and the subjunctive for future reference; and cada vez más/menos for "more and more" (más y más exists but is far less idiomatic).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Cuanto más practiques, más aprenderás.',
      'Cuantas más fotos veo, menos me decido.',
      'El tráfico está cada vez peor.',
    ],
    examplesNegative: ['*Más practicas, más aprendes.'],
    commonErrors: [
      'Calquing English "the more..., the more...", producing "*más practicas, más aprendes" or "*lo más... lo más..." instead of "cuanto más practiques, más aprenderás".',
      'Calquing "more and more" as "más y más" — attested but far less idiomatic — instead of the usual "cada vez más".',
      'Leaving cuanto invariable before a noun, producing "*cuanto más fotos" instead of "cuantas más fotos".',
    ],
    prerequisiteKeys: ['es-a2-comparatives-superlatives'],
    clozeUnsuitable: true,
  },
  {
    key: 'es-b2-quantifiers-advanced',
    // Measured 2026-08-19 (`audit:constructions`): cualquier + noun and
    // attenuating algo took 39 of 48 sampled rows between them. The standalone
    // pronoun cualquiera — the other half of the apocope contrast this point's
    // first commonError is about — had 1, and the partitive, multiplicative and
    // ratio constructions had 4, 3 and 1 across both cells.
    constructionVariants: [
      {
        id: 'cualquier-before-noun',
        directive:
          'the apocopated cualquier immediately before a noun, never *cualquiera + noun (Cualquier libro de esa estantería te servirá)',
        share: 3,
      },
      {
        id: 'cualquiera-standalone-pronoun',
        directive:
          'cualquiera standing alone as a pronoun, with no noun following, where the final -a is kept (Cualquiera podría hacerlo mejor que él)',
        share: 2,
      },
      {
        id: 'algo-adjective-attenuating',
        directive:
          "attenuating algo + ADJECTIVE meaning 'rather / somewhat' — not the A2 pronoun 'something' (Es algo pesado, pero se puede llevar; La respuesta me pareció algo brusca)",
        share: 2,
      },
      {
        id: 'partitive-fraction',
        directive:
          'a partitive fraction — la mitad de, un tercio de, una cuarta parte de — before a noun phrase (La mitad de los invitados llegó tarde; Casi un tercio de la población vive en la capital)',
        share: 2,
      },
      {
        id: 'multiplicative-doble-de',
        directive:
          'the multiplicative el doble/el triple + de before a quantified noun phrase, where que would be wrong (Este piso cuesta el doble de lo que esperábamos; Hay el doble de habitantes que en 1990)',
        share: 2,
      },
      {
        id: 'ratio-tres-de-cada',
        directive:
          'the ratio pattern N de cada N + noun, in statistics-style phrasing (Tres de cada cinco personas prefieren el tren)',
        share: 2,
      },
      {
        id: 'ambos-no-article',
        directive:
          'ambos/ambas with NO article, since it already means los dos (Ambas chicas aprobaron el examen; Ambos países firmaron el acuerdo)',
      },
      {
        id: 'medio-invariable-adverb',
        directive:
          'adverbial medio before an adjective, invariable however the subject agrees — distinct from adjectival media hora (Están medio dormidas; La puerta quedó medio abierta)',
      },
    ],
    kind: 'grammar',
    name: 'Advanced quantifiers: cualquier(a), partitives, multiplicatives, algo + adjective',
    description:
      'Cualquier + noun drops the final -a (cualquier libro), while the standalone pronoun cualquiera keeps it; partitives la mitad de / un tercio de; multiplicative el doble de and the ratio tres de cada cinco; attenuating algo + adjective for "rather/somewhat" (Es algo pesado).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Cualquier libro de esa estantería te servirá.',
      'Cualquiera podría hacerlo mejor que él.',
      'La mitad de los invitados llegó tarde.',
      'Casi un tercio de la población vive en la capital.',
      'Tres de cada cinco personas prefieren el tren.',
      'Es algo pesado, pero se puede llevar.',
    ],
    examplesNegative: ['*Cualquiera libro de esa estantería te servirá.'],
    commonErrors: [
      'Using "cualquiera" before a noun instead of dropping the final -a to "cualquier" ("*cualquiera libro" instead of "cualquier libro").',
      'Missing the adverbial "rather/somewhat" use of algo before an adjective, reading "es algo pesado" as if algo were the A2 pronoun "something".',
      'Using "que" instead of "de" before a quantified noun phrase after multiplicatives or fractions ("*el doble que habitantes" instead of "el doble de habitantes") — "que" is correct only before a comparison target ("gana el doble que yo").',
      'Adding an article after ambos ("*ambas las chicas" instead of "ambas chicas") — ambos = los dos and takes no article; los dos is the usual spoken alternative.',
      'Making adverbial medio agree before an adjective ("*están medias dormidas" instead of "están medio dormidas") — medio agrees only as an adjective (media hora, media tonelada).',
    ],
  },

  {
    key: 'es-b2-cleft-sentences',
    // Measured 2026-08-19 (`audit:constructions`): the person cleft and the
    // neuter lo que pseudo-cleft took 18 of 24 sampled rows; the TIME cleft with
    // cuando had 1 and the prepositional cleft 1.
    //
    // Two of the audit's proposals are REJECTED as non-members of the axis:
    // `cleft-ser-agreement-number-person` and
    // `cleft-relative-clause-person-agreement` describe AGREEMENT that rides on
    // a person-focus cleft rather than a distinct relator type, so a row would
    // always be both and the single label could record only one. The agreement
    // requirement rides in the person directive instead.
    constructionVariants: [
      {
        id: 'cleft-person-quien',
        directive:
          'a ser-focus cleft on a PERSON, with quien/quienes or el que/la que as the relator — and if the focus is a first- or second-person pronoun, ser and the relative verb agree with it (Fue Juan quien llamó anoche; El que llamó fui yo; Somos nosotros quienes decidimos)',
        share: 3,
      },
      {
        id: 'cleft-place-donde',
        directive:
          'a ser-focus cleft on a PLACE, with donde as the relator (Es aquí donde nos conocimos; Fue en Sevilla donde se casaron)',
        share: 2,
      },
      {
        id: 'cleft-time-cuando',
        directive:
          'a ser-focus cleft on a TIME expression, with cuando as the relator (Fue entonces cuando lo supe; Es en verano cuando más trabajamos)',
        share: 3,
      },
      {
        id: 'cleft-neuter-lo-que',
        directive:
          'a pseudo-cleft built on lo que as subject, with ser as the copula (Lo que necesito es dormir; Lo que más me molesta es el ruido)',
        share: 2,
      },
      {
        id: 'cleft-prepositional-agreement',
        directive:
          'a cleft whose focus is a PREPOSITIONAL phrase, with the same preposition repeated before the relator (Fue por eso por lo que me fui; Es con ella con quien tienes que hablar)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Cleft sentences: ser-focus with relator agreement',
    description:
      'Ser-focus cleft sentences where the relator matches the focus type: quien/el que for people (Fue Juan quien llamó), donde for place, cuando for time, lo que for a neuter idea (Lo que necesito es dormir). Plain que alone after a person or thing focus is the classic anglophone error (*fue Juan que llamó); after a place, time or prepositional focus it is common informal Latin American usage (fue ahí que la vi), avoided in Spain and formal register.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Fue Juan quien llamó anoche.',
      'Es aquí donde nos conocimos.',
      'Fue entonces cuando lo supe.',
      'Lo que necesito es dormir.',
      'El que manda aquí soy yo.',
    ],
    examplesNegative: ['*Fue Juan que llamó anoche.'],
    commonErrors: [
      'Using plain "que" instead of the relator matching the focus type ("*fue Juan que llamó" instead of "fue Juan quien/el que llamó").',
      'Using "donde" for a temporal focus or "cuando" for a place focus, instead of matching the relator to the focus type ("*fue entonces donde lo supe" instead of "fue entonces cuando lo supe").',
      'Dropping the preposition from the second half of a prepositional cleft in Peninsular or careful register ("es con ella que tienes que hablar", informal Latin American usage, instead of "es con ella con la que/con quien tienes que hablar").',
      'Making ser agree with the singular or neuter subject instead of a plural or personal predicate ("*todo es problemas" instead of "todo son problemas"; "*el jefe es tú" instead of "el jefe eres tú").',
      'Using third-person agreement in the relative clause when the focus is a plural first or second person ("*vosotros fuisteis los que lo vieron" instead of "los que lo visteis") — third person is only accepted in the singular (tú fuiste el que lo vio).',
    ],
  },

  {
    key: 'es-b2-adjective-position',
    // Measured 2026-08-19 (`audit:constructions`): 23 of 24 sampled rows put the
    // adjective PRENOMINALLY for its figurative reading. The postnominal half of
    // the very contrast this point exists to teach — un hombre pobre, un
    // edificio antiguo — was 0, so the pool taught one side of a two-sided rule.
    //
    // `apocopation-prenominal` (gran, not grande) is REJECTED as a variant: it
    // is nested inside the prenominal case — every un gran escritor row is both
    // — so undivided the specific one would absorb the general. It rides in the
    // prenominal directive, where the commonError lives anyway.
    constructionVariants: [
      {
        id: 'prenominal-meaning-shift',
        directive:
          'a position-sensitive adjective — gran(de), pobre, antiguo, viejo, único, nuevo, cierto — placed BEFORE the noun for its figurative reading, apocopated where required (Es un gran escritor; Visité mi antiguo colegio; un pobre hombre)',
        share: 3,
      },
      {
        id: 'postnominal-literal-meaning',
        directive:
          'the same adjectives placed AFTER the noun for their literal, physical reading (Vive en una casa grande; un edificio antiguo del siglo XIX; un hombre pobre que no tenía nada)',
        share: 3,
      },
      {
        id: 'prenominal-only-adjectives',
        directive:
          'an adjective that only works BEFORE the noun — mero, pleno, supuesto, llamado, tamaño, sendos (Fue un mero malentendido; en pleno invierno; el supuesto culpable)',
        share: 2,
      },
      {
        id: 'relational-adjectives-postnominal',
        directive:
          'a relational, classifying adjective that must stay AFTER the noun because it names a category rather than a quality (una política energética; un virus informático; la reforma educativa)',
        share: 2,
      },
    ],
    kind: 'grammar',
    name: 'Adjective position and meaning',
    description:
      'Pre- versus postnominal adjective position changing meaning: un gran escritor (great) / un escritor grande (big), un pobre hombre (unfortunate) / un hombre pobre (poor), mi antiguo colegio (former) / un edificio antiguo (old), un viejo amigo / un amigo viejo; also único, nuevo, cierto.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Es un gran escritor, aunque no es un hombre grande.',
      'Visité mi antiguo colegio, un edificio antiguo del siglo XIX.',
      'Fue un mero malentendido, sin mayor importancia.',
      'El gobierno presentó su nueva política energética.',
    ],
    examplesNegative: ['*Es un escritor grande de fama mundial.'],
    commonErrors: [
      'Defaulting every adjective to postnominal position and losing the "former / great / unfortunate" readings that only the prenominal slot carries.',
      'Reading un pobre hombre as "a penniless man" — prenominal pobre means unfortunate; postnominal un hombre pobre is the money sense.',
      'Forgetting the apocopated form in prenominal position, producing "*un grande escritor" instead of "un gran escritor".',
      'Postposing the prenominal-only adjectives mero, pleno, supuesto, llamado, tamaño, sendos ("*un trámite mero" instead of "un mero trámite").',
      'Treating relational adjectives (virus informático, política energética, la vida familiar) like ordinary ones — they are always postnominal, not gradable with más/menos, and rarely predicative.',
    ],
    prerequisiteKeys: ['es-a2-adjective-apocopation'],
    clozeUnsuitable: true,
  },
  {
    key: 'es-b2-appreciative-suffixes',
    kind: 'grammar',
    name: 'Appreciative suffixes: diminutive -ito, augmentative -ón/-azo, pejorative -ucho',
    description:
      'Diminutive -ito, with the -c-/-ec- allomorph after polysyllables in -n/-r (mujercita), words in -e (cochecito), words with ie/ue in the first syllable (viejecito) and monosyllables (florecita, solecito) — Latin America often keeps plain -ito (puertita, viejito); affective and lexicalized senses (bolsillo, via -illo); augmentative -ón/-azo (portazo); pejorative -ucho (casucha). Recognition-only: production stays capped at the core -ito/-ón.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Espera un momentito, por favor.',
      'Compró un cochecito para el bebé.',
      'Le dio un portazo tremendo al salir.',
      'Vivían en una casucha en las afueras del pueblo.',
    ],
    examplesNegative: ['*Tiene un dormitorito muy grande.'],
    commonErrors: [
      'Coining novel diminutives outside the safe -ito/-ón pattern, producing non-words a native speaker would not recognize ("*dormitorito" from dormitorio is not Spanish).',
      'Overapplying the -c-/-ec- allomorph to words that take a plain -ito/-ita ("*sillacita" instead of "sillita"), instead of reserving it for polysyllables in -n/-r, words in -e, words with ie/ue in the first syllable, and monosyllables.',
      'Assuming augmentatives like -ón are freely productive and inventing new coinages, rather than sticking to established, recognized forms.',
    ],
    // The derived form cannot be elicited without identifying the base word
    // (2026-07-08 run: 4/41 approved, 23 context-spoils-answer). The cue is
    // the parenthetical BASE word; the pool holds only transparent, B&B ch. 43
    // attested derivations (no lexicalized portazo/bolsillo/cajón class, no
    // forms already saturated in the approved pool: sillita, cajita, besito,
    // casucha, palmita, pulgarcito, barcucho, segundito).
    selfRevealingElicitation: 'base-word-cue',
    elicitationSeedValues: [
      // -ito/-ita, plain (B&B 43.2.1(3), 43.2.2)
      'casita', 'perrito', 'pajarito', 'botellita', 'bolsita', 'cosita',
      'momentito', 'paquetito', 'abuelita', 'hermanita', 'armarito',
      'gordito', 'tontito', 'igualito', 'cerquita', 'despacito', 'poquito',
      // -cito/-ecito allomorph after -n/-r, -e, or ie/ue (B&B 43.2.1(1)–(2))
      'mujercita', 'cochecito', 'madrecita', 'padrecito', 'puentecito',
      'piedrecita', 'siestecita', 'viejecito', 'cafecito', 'florecita',
      'solecito', 'vocecita', 'pececito', 'mayorcito', 'pobrecito',
      'parquecito', 'barecito',
      // -ón augmentative (B&B 43.3a)
      'solterón', 'cabezón', 'notición', 'chuletón', 'fortunón',
      // -azo augmentative / blow-with-object (B&B 43.3a)
      'cochazo', 'exitazo', 'golazo', 'profesorazo', 'catarrazo', 'codazo',
      // -ucho pejorative (B&B 43.4)
      'hotelucho',
    ],
  },
  {
    key: 'es-b2-aspectual-se',
    coverageSpec: {
      axes: [
        // Fully personal reflexive (me comí / te bebiste / se comió …);
        // commonError 2 is the pronoun-subject mismatch (*se comí). Spec
        // authored BEFORE the pool fills (0 approved rows at 2026-07-17) —
        // the docs/curriculum-authoring.md happy path.
        { name: 'person', floors: { '1sg': 5, '2sg': 5, '3sg': 5, '1pl': 5, '3pl': 5 } },
      ],
    },
    kind: 'grammar',
    name: 'Aspectual se (comerse, beberse, saberse)',
    description:
      'Reflexive pronoun on transitive verbs of consumption, perception, and knowledge to stress complete or remarkable consumption of a specific, quantified object: Me comí toda la pizza, Se bebió el café de un trago, Me sé todos los verbos, Se fuma tres paquetes al día. Requires a specific direct object (contrast bare Como pizza); distinct from agentless accidental se (Se me cayó).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Me comí toda la pizza yo solo.',
      'Se bebió el café de un trago.',
      'Me sé todos los verbos irregulares.',
      'Se leyó la novela entera en una tarde.',
    ],
    examplesNegative: ['*Me comí pizza.'],
    commonErrors: [
      'Using aspectual se with a bare, unquantified object ("*me comí pizza" instead of "comí pizza" or "me comí una pizza entera").',
      'Mismatching the pronoun and the subject person ("*se comí toda la pizza" instead of "me comí toda la pizza").',
      'Confusing deliberate aspectual se (se bebió el vino) with the accidental se + dative construction for mishaps (se le cayó el vino).',
    ],
    prerequisiteKeys: ['es-a2-reflexive-verbs'],
  },

  // ---------------------------------------------------------------------------
  // Vocab umbrellas — kind: 'vocab'
  // Themed A1/A2 umbrellas (2026-07-06), mirroring the TR themed vocab split:
  // narrow topic slices give the generator a fresh semantic surface per cell.
  // ---------------------------------------------------------------------------
  {
    key: 'es-a1-vocab-family-people',
    kind: 'vocab',
    name: 'Family and people (A1)',
    description:
      'Core A1 vocabulary for family members, people, and basic personal descriptions.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['la madre', 'el hermano mayor'],
    examplesNegative: ['*el madre'],
    commonErrors: [
      'Mismatching article gender on family nouns ("*el madre").',
      'Confusing "padres" (parents) with "parientes" (relatives).',
    ],
  },
  {
    key: 'es-a1-vocab-food-drink',
    kind: 'vocab',
    name: 'Food and drink (A1)',
    description: 'Core A1 vocabulary for everyday foods, fruit, vegetables, and drinks.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['el pan', 'la manzana roja'],
    examplesNegative: ['*la agua fría (agua takes "el" before its stressed a-, but stays feminine: el agua fría)'],
    commonErrors: [
      'Missing the special article rule for stressed-a feminine nouns ("el agua", not "*la agua", but still feminine — "el agua fría").',
      'Confusing "fruta" (fruit, generic) with "fruto" (fruit of a plant/tree).',
    ],
  },
  {
    key: 'es-a1-vocab-home-objects',
    kind: 'vocab',
    name: 'Home and objects (A1)',
    description: 'Core A1 vocabulary for rooms, furniture, and everyday household objects.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['la cocina', 'el sofá nuevo'],
    examplesNegative: ['*la sofá'],
    commonErrors: [
      'Mismatching article gender on borrowed nouns ("*la sofá" instead of "el sofá").',
      'Confusing "cuarto" (room) with "cuarta" (fourth, feminine ordinal).',
    ],
  },
  {
    key: 'es-a1-vocab-city-places',
    kind: 'vocab',
    name: 'City and places (A1)',
    description: 'Core A1 vocabulary for everyday places in a city and simple directions.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['la plaza', 'el banco cercano'],
    examplesNegative: ['*el plaza'],
    commonErrors: [
      'Mismatching article gender on place nouns ("*el plaza" instead of "la plaza").',
      'Confusing "banco" (bank/bench) with "banca" (banking, the industry).',
    ],
  },
  {
    key: 'es-a1-vocab-weather-clothing',
    kind: 'vocab',
    name: 'Weather and clothing (A1)',
    description: 'Core A1 vocabulary for weather conditions, seasons, and clothing items.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['el abrigo', 'la lluvia fuerte'],
    examplesNegative: ['*la abrigo'],
    commonErrors: [
      'Mismatching article gender on clothing nouns ("*la abrigo" instead of "el abrigo").',
      'Confusing "tiempo" (weather/time) with "hora" (clock time).',
    ],
  },
  {
    key: 'es-a2-vocab-work-school',
    kind: 'vocab',
    name: 'Work and school (A2)',
    description: 'A2 vocabulary for jobs, workplaces, school subjects, and study activities.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['el trabajo', 'la reunión importante'],
    examplesNegative: ['*el reunión'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el reunión" instead of "la reunión").',
      'Confusing "trabajo" (job/work) with "obra" (a work, e.g. of art or construction).',
    ],
  },
  {
    key: 'es-a2-vocab-city-shopping',
    kind: 'vocab',
    name: 'City and shopping (A2)',
    description: 'A2 vocabulary for shops, services, money, and shopping activities.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['la tienda', 'el precio barato'],
    examplesNegative: ['*la precio'],
    commonErrors: [
      'Mismatching article gender on -o nouns ("*la precio" instead of "el precio").',
      'Confusing "gratis" (free of charge) with "libre" (free/available).',
    ],
  },
  {
    key: 'es-a2-vocab-health-body',
    kind: 'vocab',
    name: 'Health and body (A2)',
    description: 'A2 vocabulary for body parts, symptoms, and common health complaints.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['la cabeza', 'el dolor de estómago'],
    examplesNegative: ['*la estómago'],
    commonErrors: [
      'Assuming body-part nouns are feminine by default ("*la estómago" instead of "el estómago").',
      'Confusing "sentirse mal" (to feel unwell) with "sentir" (to feel/regret, transitive).',
    ],
  },
  {
    key: 'es-a2-vocab-travel-nature',
    kind: 'vocab',
    name: 'Travel and nature (A2)',
    description: 'A2 vocabulary for travel, landscapes, and the outdoors.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['la montaña', 'el viaje largo'],
    examplesNegative: ['*el montaña'],
    commonErrors: [
      'Mismatching article gender on -a nouns ("*el montaña" instead of "la montaña").',
      'Confusing "viaje" (trip/journey) with "viajero" (traveller, the person).',
    ],
  },
  {
    key: 'es-a2-vocab-time-daily-routine',
    kind: 'vocab',
    name: 'Time and daily routine (A2)',
    description: 'A2 vocabulary for parts of the day, the week, and frequency expressions.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['la mañana', 'todos los días'],
    examplesNegative: ['*el mañana (in the daily-routine sense)'],
    commonErrors: [
      'Confusing feminine "la mañana" (morning) with masculine "el mañana" (the future/tomorrow, as a noun).',
      'Confusing "hora" (clock time) with "vez" (occasion/instance, as in "una vez").',
    ],
  },
  {
    key: 'es-b1-environment-vocab',
    kind: 'vocab',
    name: 'Environment and society vocabulary (B1)',
    description:
      'Vocabulary for current affairs, environment, work, and social topics typical of B1 discussions.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['el medio ambiente', 'la contaminación'],
    examplesNegative: ['*la medio ambiente'],
    commonErrors: [
      'Calquing English compounds ("*el cambio del clima" instead of "el cambio climático").',
      'Confusing "asistir a" (to attend) with "atender" (to assist).',
    ],
  },
  {
    key: 'es-b2-abstract-noun-vocab',
    kind: 'vocab',
    name: 'Abstract noun vocabulary (B2)',
    description:
      'Abstract and academic-register nouns covering values, emotions, and reasoning typical of B2 essays and discussions.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['la sostenibilidad', 'el desarrollo'],
    examplesNegative: ['*la sustentabilidad social del mundo (overuse)'],
    commonErrors: [
      'Confusing "actualmente" (currently) with "actually" — use "en realidad" or "de hecho" for the latter.',
      'Overusing nominalisations from English ("*la realización" for "the fact that").',
    ],
  },

  // ---------------------------------------------------------------------------
  // Themed B1/B2 umbrellas (2026-07-17 expansion), mirroring the DE/TR B-level
  // split: es-b1-environment-vocab and es-b2-abstract-noun-vocab above remain
  // one theme of their levels; these narrow the rest of the B1/B2 topic space.
  // coverageSpec: intentionally none — open noun-dominant identity space
  // (matches the existing ES vocab-umbrella decision).
  // ---------------------------------------------------------------------------
  {
    key: 'es-b1-vocab-media-news',
    kind: 'vocab',
    name: 'Media and news (B1)',
    description:
      'B1 vocabulary for news reporting, media formats, and current-events discussion.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['la noticia', 'el periódico'],
    examplesNegative: ['*el noticia'],
    commonErrors: [
      'Mismatching article gender on -a nouns ("*el noticia" instead of "la noticia").',
      'Confusing "el periódico" (newspaper) with "la revista" (magazine).',
    ],
  },
  {
    key: 'es-b1-vocab-education-career',
    kind: 'vocab',
    name: 'Education and career (B1)',
    description:
      'B1 vocabulary for study paths, qualifications, and career development.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['el título', 'la formación'],
    examplesNegative: ['*el formación'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el formación" instead of "la formación").',
      'Confusing "la carrera" (a degree programme, or a career) with "el curso" (a single course or academic year).',
    ],
  },
  {
    key: 'es-b1-vocab-emotions-relationships',
    kind: 'vocab',
    name: 'Emotions and relationships (B1)',
    description:
      'B1 vocabulary for feelings, interpersonal relationships, and everyday conflict.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['la confianza', 'el enfado'],
    examplesNegative: ['*la enfado'],
    commonErrors: [
      'Mismatching article gender on -o nouns ("*la enfado" instead of "el enfado").',
      'Confusing "soportar" (to put up with) with "apoyar" (to support, false friend of "to support").',
    ],
  },
  {
    key: 'es-b1-vocab-opinions-society',
    kind: 'vocab',
    name: 'Opinions and society (B1)',
    description:
      'B1 vocabulary for expressing views, discussing social issues, and public life.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['la opinión', 'la sociedad'],
    examplesNegative: ['*el opinión'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el opinión" instead of "la opinión").',
      'Calquing English with "*en mi opinión que" instead of "en mi opinión, ..." or "opino que ...".',
    ],
  },
  {
    key: 'es-b2-vocab-work-professional',
    kind: 'vocab',
    name: 'Professional life (B2)',
    description:
      'B2 vocabulary for workplace processes, contracts, and professional communication.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['el contrato', 'la plantilla'],
    examplesNegative: ['*el plantilla'],
    commonErrors: [
      'Mismatching article gender on -a nouns ("*el plantilla" instead of "la plantilla").',
      'Confusing "despedir" (to dismiss/fire someone) with "despedirse" (to say goodbye).',
    ],
  },
  {
    key: 'es-b2-vocab-science-technology',
    kind: 'vocab',
    name: 'Science and technology (B2)',
    description:
      'B2 vocabulary for research, technology, innovation, and digitalisation.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['la investigación', 'el avance'],
    examplesNegative: ['*el investigación'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el investigación" instead of "la investigación").',
      'Confusing "el dato" (a piece of data — a false friend of English "date") with "la fecha" (a calendar date).',
    ],
  },
  {
    key: 'es-b2-vocab-society-politics',
    kind: 'vocab',
    name: 'Society and politics (B2)',
    description:
      'B2 vocabulary for political institutions, civic life, and social debates.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['el gobierno', 'la ciudadanía'],
    examplesNegative: ['*la gobierno'],
    commonErrors: [
      'Mismatching article gender on -o nouns ("*la gobierno" instead of "el gobierno").',
      'Confusing "la política" (politics/policy) with "el político" (a politician, the person).',
    ],
  },
  {
    key: 'es-b2-vocab-culture-arts',
    kind: 'vocab',
    name: 'Culture and arts (B2)',
    description: 'B2 vocabulary for arts, cultural life, and artistic criticism.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['la exposición', 'la crítica'],
    examplesNegative: ['*el exposición'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el exposición" instead of "la exposición").',
      'Confusing "la obra" (a work, e.g. of art) with "el trabajo" (work/job, in the general sense).',
    ],
  },
  // ---------------------------------------------------------------------------
  // Vocab expansion (2026-10-17): +5 umbrellas per level — 3 themed topics and
  // 2 word-class groups, except A1, whose greetings umbrella is a third group
  // (fixed expressions the themed ≤10% phrase cap would gut). Themed topics
  // author under the word-class mix (≤60% nouns); groups carry `vocabGroup`
  // and author only their declared classes. coverageSpec:
  // none — the curated target list fixes the class mix, so a wordClass floor on
  // the exercise pool would only duplicate it. No theory-categories entry.
  // ---------------------------------------------------------------------------
  {
    key: 'es-a1-vocab-free-time',
    kind: 'vocab',
    name: 'Free time and hobbies (A1)',
    description: 'Core A1 vocabulary for hobbies, sports, and free-time activities, including the verbs used to talk about them (jugar, nadar, bailar).',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['jugar al fútbol', 'la película'],
    examplesNegative: ['*jugar la guitarra (instruments take tocar: tocar la guitarra)'],
    commonErrors: [
      'Using "jugar" for instruments — instruments take "tocar" ("tocar la guitarra"), games and sports take "jugar".',
      'Confusing "el deporte" (sport) with "el ejercicio" (exercise).',
    ],
  },
  {
    key: 'es-a1-vocab-time-calendar',
    kind: 'vocab',
    name: 'Time and calendar (A1)',
    description: 'Core A1 vocabulary for days, months, seasons, parts of the day, and telling the time.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: ['el lunes', 'por la mañana'],
    examplesNegative: ['*en lunes (days take the article: el lunes)'],
    commonErrors: [
      'Capitalizing days and months ("*Lunes", "*Enero") — Spanish writes them in lower case.',
      'Using "en" with days ("*en lunes") instead of the article ("el lunes").',
    ],
  },
  {
    key: 'es-a1-vocab-greetings-phrases',
    kind: 'vocab',
    name: 'Greetings and everyday phrases (A1)',
    description: 'Core A1 fixed expressions for greeting, thanking, apologizing, and polite requests (buenos días, por favor, lo siento, de nada).',
    cefrLevel: A1,
    language: ES,
    vocabGroup: { label: 'expressions', pos: ['phrase', 'other'] },
    examplesPositive: ['buenos días', 'lo siento'],
    examplesNegative: ['*de nadas'],
    commonErrors: [
      'Using "perdón" and "lo siento" interchangeably: "perdón" is a quick apology or attention-getter, while "lo siento" expresses sorrow or regret.',
      'Inflecting fixed expressions ("*de nadas", "*buenas día").',
    ],
  },
  {
    key: 'es-a1-vocab-everyday-verbs',
    kind: 'vocab',
    name: 'Everyday verbs (A1)',
    description: 'Core A1 verbs for daily actions — eating, sleeping, working, buying, living, speaking — in the infinitive, including common reflexive verbs (levantarse, llamarse).',
    cefrLevel: A1,
    language: ES,
    vocabGroup: { label: 'verbs', pos: ['verb'] },
    examplesPositive: ['comer', 'levantarse'],
    examplesNegative: ['*levantar (for "to get up": the reflexive levantarse)'],
    commonErrors: [
      'Dropping the reflexive pronoun on pronominal verbs ("*levanto a las siete" for "me levanto").',
      'Confusing "saber" (know a fact / how to) with "conocer" (know a person or place).',
    ],
  },
  {
    key: 'es-a1-vocab-describing-words',
    kind: 'vocab',
    name: 'Describing words (A1)',
    description: 'Core A1 adjectives for describing people, things, and places — size, colour, age, character, price — in the masculine singular dictionary form.',
    cefrLevel: A1,
    language: ES,
    vocabGroup: { label: 'describing', pos: ['adjective'] },
    examplesPositive: ['grande', 'barato'],
    examplesNegative: ['*la casa blanco'],
    commonErrors: [
      'Missing gender agreement with the noun ("*la casa blanco").',
      'Confusing "bueno" (good, adjective) with "bien" (well, adverb).',
    ],
  },
  {
    key: 'es-a2-vocab-technology-communication',
    kind: 'vocab',
    name: 'Technology and communication (A2)',
    description: 'A2 vocabulary for phones, computers, the internet, messages, and the verbs used with them (enviar, descargar, llamar).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['el móvil', 'descargar'],
    examplesNegative: ['*la móvil'],
    commonErrors: [
      'Mismatching gender on clipped or loan nouns ("*la móvil", "*el red").',
      'Confusing "la contraseña" (password) with "la cuenta" (account).',
    ],
  },
  {
    key: 'es-a2-vocab-celebrations-traditions',
    kind: 'vocab',
    name: 'Celebrations and traditions (A2)',
    description: 'A2 vocabulary for holidays, festivals, birthdays, weddings, and the verbs and phrases used to celebrate (celebrar, felicitar, feliz cumpleaños).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['la boda', 'felicitar'],
    examplesNegative: ['*el boda'],
    commonErrors: [
      'Dropping the final -s of "cumpleaños" ("*feliz cumpleaño") — the noun is invariable.',
      'Confusing "la fiesta" (party, public holiday) with "el festival" (an organised event such as a music festival).',
    ],
  },
  {
    key: 'es-a2-vocab-cooking-restaurants',
    kind: 'vocab',
    name: 'Cooking and restaurants (A2)',
    description: 'A2 vocabulary for cooking methods, kitchen tools, ordering in a restaurant, and describing taste (freír, hervir, la cuenta, picante).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: ['freír', 'la cuenta'],
    examplesNegative: ['*el cuenta'],
    commonErrors: [
      'Confusing "la cuenta" (the restaurant bill) with "la factura" (an invoice).',
      'Confusing "cocinar" (to cook) with "la cocina" (kitchen, cuisine).',
    ],
  },
  {
    key: 'es-a2-vocab-movement-change-verbs',
    kind: 'vocab',
    name: 'Verbs of movement and change (A2)',
    description: 'A2 verbs for moving and changing state — going, arriving, leaving, returning, becoming, getting better — in the infinitive (llegar, volver, ponerse, quedarse).',
    cefrLevel: A2,
    language: ES,
    vocabGroup: { label: 'verbs', pos: ['verb'] },
    examplesPositive: ['volver', 'quedarse'],
    examplesNegative: ['*quedar (for "to stay somewhere": quedarse)'],
    commonErrors: [
      'Confusing "llevar" (take somewhere) with "traer" (bring here).',
      'Dropping "se" on change-of-state verbs ("*pongo nervioso" for "me pongo nervioso").',
    ],
  },
  {
    key: 'es-a2-vocab-time-frequency-adverbs',
    kind: 'vocab',
    name: 'Time and frequency words (A2)',
    description: 'A2 adverbs and short fixed phrases for time and frequency — ya, todavía, siempre, a menudo, de vez en cuando, nunca.',
    cefrLevel: A2,
    language: ES,
    vocabGroup: { label: 'adverbs', pos: ['adverb', 'phrase'] },
    examplesPositive: ['todavía', 'de vez en cuando'],
    examplesNegative: ['*Siempre no como carne (for "I never eat meat": Nunca como carne)'],
    commonErrors: [
      'Confusing "ya" (already) with "todavía" (still; "todavía no" = not yet).',
      'Putting "nunca" after the verb without "no" ("*Como nunca carne" for "No como nunca carne" / "Nunca como carne").',
    ],
  },
  {
    key: 'es-b1-vocab-travel-tourism',
    kind: 'vocab',
    name: 'Travel and tourism (B1)',
    description: 'B1 vocabulary for planning and booking trips, accommodation, transport problems, and travel experiences (reservar, el alojamiento, el equipaje).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['el equipaje', 'reservar'],
    examplesNegative: ['*la equipaje'],
    commonErrors: [
      'Mismatching gender on -aje nouns, which are masculine ("*la equipaje").',
      'Confusing "el billete" / "el boleto" (travel ticket) with "la entrada" (admission ticket).',
    ],
  },
  {
    key: 'es-b1-vocab-money-consumers',
    kind: 'vocab',
    name: 'Money and consumers (B1)',
    description: 'B1 vocabulary for banking, paying, saving, prices, complaints, and consumer rights (ahorrar, la tarjeta, el reembolso, reclamar).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['ahorrar', 'el reembolso'],
    examplesNegative: ['*la reembolso'],
    commonErrors: [
      'Confusing "cobrar" (charge, get paid) with "pagar" (pay).',
      'Confusing "la tarjeta" (card) with "la carta" (letter, menu).',
    ],
  },
  {
    key: 'es-b1-vocab-health-lifestyle',
    kind: 'vocab',
    name: 'Health and lifestyle (B1)',
    description: 'B1 vocabulary for healthy habits, diet, exercise, stress, and sleep, including verbs and adjectives (adelgazar, sedentario, el estrés).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: ['adelgazar', 'sedentario'],
    examplesNegative: ['*la estrés'],
    commonErrors: [
      'Confusing "adelgazar" (lose weight) with "engordar" (put on weight).',
      'Using "sano" (healthy, of a person or food) and "saludable" (health-giving) as if every context took both.',
    ],
  },
  {
    key: 'es-b1-vocab-prepositional-verbs',
    kind: 'vocab',
    name: 'Verbs with prepositions (B1)',
    description: 'B1 verbs that govern a fixed preposition, given as the verb plus its preposition (acordarse de, pensar en, depender de, soñar con, tratar de).',
    cefrLevel: B1,
    language: ES,
    vocabGroup: { label: 'verbs', pos: ['verb'] },
    examplesPositive: ['acordarse de', 'soñar con'],
    examplesNegative: ['*soñar en (for "dream of": soñar con)'],
    commonErrors: [
      'Calquing English prepositions ("*soñar de", "*depender en").',
      'Dropping "se" on pronominal prepositional verbs ("*acordar de").',
    ],
  },
  {
    key: 'es-b1-vocab-connectors',
    kind: 'vocab',
    name: 'Connectors and discourse markers (B1)',
    description: 'B1 connectors and discourse markers for linking ideas — contrast, cause, consequence, addition (sin embargo, por eso, además, aunque, es decir).',
    cefrLevel: B1,
    language: ES,
    vocabGroup: { label: 'connectors', pos: ['adverb', 'phrase', 'other'] },
    examplesPositive: ['sin embargo', 'por eso'],
    examplesNegative: ['*sin embargo de (in modern Spanish, sin embargo takes no preposition)'],
    commonErrors: [
      'Confusing "sino" (but rather, after a negative) with "pero".',
      'Adding a preposition to "sin embargo" ("*sin embargo de", an archaic locution); and, for a cause placed first, "como" is the natural choice ("Como llovía, no salimos") — sentence-initial "porque" is marked.',
    ],
  },
  {
    key: 'es-b2-vocab-law-justice',
    kind: 'vocab',
    name: 'Law and justice (B2)',
    description: 'B2 vocabulary for the legal system, crime, trials, and rights, including verbs (denunciar, juzgar, condenar) and nouns (el juicio, la pena).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['el juicio', 'denunciar'],
    examplesNegative: ['*la juicio'],
    commonErrors: [
      'Confusing "el juez" (judge) with "el jurado" (jury).',
      'Confusing "denunciar" (report a crime) with "demandar" (sue).',
    ],
  },
  {
    key: 'es-b2-vocab-economy-business',
    kind: 'vocab',
    name: 'Economy and business (B2)',
    description: 'B2 vocabulary for the economy, companies, markets, and finance (la inversión, el beneficio, invertir, rentable).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['la inversión', 'rentable'],
    examplesNegative: ['*el inversión'],
    commonErrors: [
      'Mismatching article gender on -ión nouns ("*el inversión").',
      'Confusing "el presupuesto" (budget) with "el precio" (price).',
    ],
  },
  {
    key: 'es-b2-vocab-psychology-behaviour',
    kind: 'vocab',
    name: 'Psychology and behaviour (B2)',
    description: 'B2 vocabulary for personality, emotions, mental health, and behaviour, with verbs and adjectives (superar, la autoestima, egoísta, desconfiado).',
    cefrLevel: B2,
    language: ES,
    examplesPositive: ['la autoestima', 'superar'],
    examplesNegative: ['*el autoestima'],
    commonErrors: [
      'Using "sensible" for English "sensible" — Spanish "sensible" means sensitive; sensible is "sensato".',
      'Mismatching gender on "la autoestima" (la autoestima: au- is unstressed, so the el-before-stressed-a rule does not apply).',
    ],
  },
  {
    key: 'es-b2-vocab-collocations-idioms',
    kind: 'vocab',
    name: 'Collocations and idioms (B2)',
    description: 'B2 fixed collocations and idiomatic expressions in their citation form (tomar una decisión, echar de menos, darse cuenta de, estar de acuerdo, a fin de cuentas).',
    cefrLevel: B2,
    language: ES,
    vocabGroup: { label: 'expressions', pos: ['phrase', 'verb'] },
    examplesPositive: ['echar de menos', 'darse cuenta de'],
    examplesNegative: ['*hacer una decisión (calque: tomar una decisión)'],
    commonErrors: [
      'Calquing English collocations ("*hacer una decisión", "*hacer sentido" for "tener sentido").',
      'Dropping the preposition of a fixed expression ("*darse cuenta que" in careful writing, for "darse cuenta de que").',
    ],
  },
  {
    key: 'es-b2-vocab-formal-connectors',
    kind: 'vocab',
    name: 'Formal connectors and hedging (B2)',
    description: 'B2 formal connectors and hedging expressions for argumentative writing (no obstante, por consiguiente, en cambio, cabe destacar, al parecer).',
    cefrLevel: B2,
    language: ES,
    vocabGroup: { label: 'connectors', pos: ['adverb', 'phrase', 'other'] },
    examplesPositive: ['no obstante', 'por consiguiente'],
    examplesNegative: ['*a cambio (for "by contrast": en cambio)'],
    commonErrors: [
      'Using informal connectors ("pero", "así que") where formal register calls for "no obstante", "por consiguiente".',
      'Confusing "en cambio" (by contrast) with "a cambio" (in exchange).',
    ],
  },

  // ---------------------------------------------------------------------------
  // Dictation umbrellas — kind: 'dictation' (Phase 2 generation pipeline)
  // ---------------------------------------------------------------------------
  {
    key: 'es-a1-dictation',
    kind: 'dictation',
    name: 'Dictation — connected speech (A1)',
    description:
      'Short, slow A1 connected-speech clips (1–2 simple sentences) on everyday topics; tests basic word segmentation, silent h, and b/v spelling traps at beginner pace.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Me llamo Ana y vivo en Madrid.',
      'Hoy es lunes y tengo clase de español.',
    ],
    examplesNegative: ['*Una lista de palabras sueltas sin oración natural.'],
    commonErrors: [
      'Adding or dropping the silent h (hoy / *oy).',
      'Confusing b and v in common words (vivo / *bibo).',
    ],
    targetOverride: 30,
  },
  {
    key: 'es-a2-dictation',
    kind: 'dictation',
    name: 'Dictation — connected speech (A2)',
    description:
      'A2 connected-speech clips (2–3 sentences) that bring in past tenses (pretérito/imperfecto) on familiar topics; tests past-tense verb endings and common spelling traps at a moderate pace.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Ayer fui al mercado y compré fruta fresca.',
      'De niño vivía en un pueblo pequeño cerca de la costa.',
    ],
    examplesNegative: ['*Un texto sin verbos en pasado y sin conexión entre frases.'],
    commonErrors: [
      'Confusing preterite and imperfect endings by ear (compré / *compraba).',
      'Dropping the accent that marks the preterite first person (compré / *compre).',
    ],
    targetOverride: 30,
  },
  {
    key: 'es-b1-dictation',
    kind: 'dictation',
    name: 'Dictation — connected speech (B1)',
    description:
      'Natural B1 connected-speech clips (2–4 short sentences) on everyday domains; tests sinalefa, weak-syllable reduction, and common spelling traps.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'No te preocupes, el tiempo lo cura todo y mañana lo verás de otra manera.',
      'Quedamos a las ocho en la plaza y de ahí vamos andando al cine.',
    ],
    examplesNegative: ['*Clip de una sola palabra o lista inconexa sin oraciones naturales.'],
    commonErrors: [
      'Mis-segmenting word boundaries under sinalefa (hearing "lo cura" as "locura").',
      'Dropping the silent h or confusing b/v in spelling.',
    ],
  },
  {
    key: 'es-b2-dictation',
    kind: 'dictation',
    name: 'Dictation — connected speech (B2)',
    description:
      'Natural B2 connected-speech clips (3–5 sentences) with subordinate clauses and richer vocabulary; tests connected-speech tracking and spelling under faster delivery.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Aunque había estudiado mucho, en cuanto vio el examen se quedó en blanco y tuvo que respirar hondo.',
      'Me dijeron que, si llegábamos antes de las nueve, todavía habría sitio para aparcar cerca.',
    ],
    examplesNegative: ['*Texto demasiado largo o con vocabulario muy por encima de B2.'],
    commonErrors: [
      'Losing track of clause boundaries in longer sentences.',
      'Confusing similar-sounding connectors (aunque / a un que).',
    ],
  },

  // ---------------------------------------------------------------------------
  // Free-writing topic umbrellas — kind: 'free-writing' (Phase 2 generation)
  // One cell per (language, level, topic); register is author-declared, the word
  // band is CEFR-derived (FREE_WRITING_LENGTH_BY_CEFR in packages/ai).
  // ---------------------------------------------------------------------------
  {
    key: 'es-a1-fw-my-family',
    kind: 'free-writing',
    name: 'Mi familia',
    description:
      'An informal prompt to introduce your family: who they are and one detail about each person.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks the learner to name two family members and say one thing about each.',
      'Requires a closing sentence about who they see most often.',
    ],
    examplesNegative: ['*Write about family in general.'],
    commonErrors: ['Unscoped prompt with no concrete checklist.'],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-a1-fw-my-home',
    kind: 'free-writing',
    name: 'Mi casa',
    description: 'A neutral prompt to describe your home: the rooms and one favourite spot.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks the learner to name two rooms and describe what is in each.',
      'Requires a closing sentence about their favourite room and why.',
    ],
    examplesNegative: ['*Describe a house.'],
    commonErrors: ['Listing rooms with no connected description.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a1-fw-a-day',
    kind: 'free-writing',
    name: 'Un día de mi semana',
    description: 'A neutral prompt to describe one ordinary day of the week from morning to night.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks for at least three activities in the order they happen.',
      'Requires a closing sentence about what time the day ends.',
    ],
    examplesNegative: ['*Tell me about your week.'],
    commonErrors: ['Scope too broad (a whole week instead of one day).'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a1-fw-introduce-yourself',
    kind: 'free-writing',
    name: 'Me presento',
    description:
      'An informal prompt to introduce yourself on a language-exchange profile: name, where you are from, what you do, which languages you speak and two things you like (gustar), in the present tense.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks for name, origin, job or studies and the languages the learner speaks.',
      'Requires two likes expressed with me gusta / me gustan.',
    ],
    examplesNegative: ['*Write a full autobiography.'],
    commonErrors: [
      'Asking about the past or the future, which pulls the answer above A1.',
      'So many required elements that an A1 learner cannot cover them in 30-60 words.',
    ],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-a1-fw-what-i-eat',
    kind: 'free-writing',
    name: 'Lo que como',
    description:
      'A neutral prompt to describe what you eat on an ordinary day: breakfast, lunch and dinner, plus one food you like and one you do not, in the present tense.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks what the learner eats at two meals of the day.',
      'Requires one food they like and one they do not like (me gusta / no me gusta).',
    ],
    examplesNegative: ['*Write a recipe.'],
    commonErrors: [
      'Prompt that turns into a restaurant review or a recipe, which needs vocabulary above A1.',
    ],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a1-fw-message-to-friend',
    kind: 'free-writing',
    name: 'Un mensaje a un amigo',
    description:
      'An informal prompt to write a short message to a friend about a plan this week: what you want to do, the day and time, and where to meet. Present tense and ir a + infinitive only.',
    cefrLevel: A1,
    language: ES,
    examplesPositive: [
      'Asks for an activity, a day and a time.',
      'Requires a meeting place and a closing question to the friend (¿Vienes?).',
    ],
    examplesNegative: ['*Write a long letter about your life.'],
    commonErrors: [
      'Forgetting the time or place, so the plan cannot be acted on.',
    ],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-a2-fw-last-vacation',
    kind: 'free-writing',
    name: 'Mis últimas vacaciones',
    description:
      'A neutral prompt to narrate a past vacation, deliberately eliciting past-tense narration (pretérito/imperfecto).',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks where the learner went and one thing they did each day.',
      'Requires a closing sentence on whether they would go back.',
    ],
    examplesNegative: ['*Describe vacations in general.'],
    commonErrors: ['Present-tense description instead of a past-tense narration.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a2-fw-best-friend',
    kind: 'free-writing',
    name: 'Mi mejor amigo/a',
    description: 'An informal prompt to describe your best friend and why the friendship matters.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks for two personality traits and an example of each.',
      'Requires a closing sentence on how they met.',
    ],
    examplesNegative: ['*Write about friendship.'],
    commonErrors: ['Abstract essay on friendship with no specific person.'],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-a2-fw-my-neighborhood',
    kind: 'free-writing',
    name: 'Mi barrio',
    description: 'A neutral prompt to describe your neighborhood and what there is to do nearby.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks for two nearby places and what the learner does there.',
      'Requires a recommendation for someone new to the neighborhood.',
    ],
    examplesNegative: ['*Describe a neighborhood (any neighborhood).'],
    commonErrors: ['Conflating "describe" with an unscoped free dump.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a2-fw-email-invitation',
    kind: 'free-writing',
    name: 'Una invitación por correo',
    description:
      'An informal prompt to write an email inviting a friend to an event (a birthday, a dinner, a concert): what it is, when and where, and what to bring, with a request to reply.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks for the occasion, the date and the place.',
      'Requires one thing the friend should bring and a request to confirm (dime si puedes venir).',
    ],
    examplesNegative: ['*Describe a party you went to last year.'],
    commonErrors: [
      'Writing a narrative about a past event instead of an invitation to a future one.',
    ],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-a2-fw-work-or-studies',
    kind: 'free-writing',
    name: 'Mi trabajo o mis estudios',
    description:
      'A neutral prompt to describe your job or your studies: what you do, a typical task or class, and one thing you like and one thing you find difficult.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks what the learner does and one typical task or class.',
      'Requires one thing they like and one thing they find difficult about it.',
    ],
    examplesNegative: ['*Explain the economy of your country.'],
    commonErrors: ['Listing tasks with no personal evaluation.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-a2-fw-childhood',
    kind: 'free-writing',
    name: 'Cuando era pequeño/a',
    description:
      'A neutral prompt about your childhood: where you lived, what you usually did (imperfect) and one specific thing that happened once (preterite). Keep it concrete and everyday.',
    cefrLevel: A2,
    language: ES,
    examplesPositive: [
      'Asks for a place and two habitual activities in the imperfect (jugaba, iba).',
      'Requires one single event told in the preterite.',
    ],
    examplesNegative: ['*Analyse how your childhood shaped your personality.'],
    commonErrors: [
      'Using the preterite for habits or the imperfect for the single event.',
      'Abstract reflection that pulls the answer above A2.',
    ],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b1-fw-ideal-weekend',
    kind: 'free-writing',
    name: 'Mi fin de semana ideal',
    description: 'A friendly, informal prompt to describe an ideal weekend and why it appeals.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks the learner to describe plans and give one reason for each.',
      'Requires a closing sentence about how they would feel.',
    ],
    examplesNegative: ['*Write whatever you want about weekends.'],
    commonErrors: ['Prompt too open to score; no concrete checklist.'],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-b1-fw-my-town',
    kind: 'free-writing',
    name: 'Mi ciudad',
    description: 'A neutral prompt to describe your town and what there is to do there.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks for two places and what you can do in each.',
      'Requires a recommendation for a visitor.',
    ],
    examplesNegative: ['*Describe a city (any city, anything).'],
    commonErrors: ['Conflating "describe" with an unscoped free dump.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b1-fw-daily-routine',
    kind: 'free-writing',
    name: 'Un día normal',
    description: 'A neutral prompt to narrate a typical day from morning to night.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks for at least three moments of the day in order.',
      'Requires one thing they would like to change.',
    ],
    examplesNegative: ['*Tell me about your life.'],
    commonErrors: ['Scope too broad (whole life instead of one day).'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b1-fw-favorite-meal',
    kind: 'free-writing',
    name: 'Mi comida favorita',
    description: 'An informal prompt to describe a favourite dish and when the learner eats it.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks what the dish is and why they like it.',
      'Requires naming who they usually eat it with.',
    ],
    examplesNegative: ['*Write about food.'],
    commonErrors: ['Listing ingredients instead of a connected paragraph.'],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-b1-fw-a-trip',
    kind: 'free-writing',
    name: 'Un viaje que recuerdo',
    description: 'A neutral prompt to narrate a memorable trip and one thing that happened.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks where and when, plus one memorable event.',
      'Requires a closing sentence on whether they would return.',
    ],
    examplesNegative: ['*Describe travelling in general.'],
    commonErrors: ['Generic travel essay with no specific trip.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b1-fw-free-time',
    kind: 'free-writing',
    name: 'Mi tiempo libre',
    description: 'An informal prompt to describe what the learner does for fun and why.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks for two activities and how often they do them.',
      'Requires one activity they would like to try.',
    ],
    examplesNegative: ['*Hobbies.'],
    commonErrors: ['One-word answers instead of a paragraph.'],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-b1-fw-formal-complaint',
    kind: 'free-writing',
    name: 'Una reclamación',
    description:
      'A formal prompt to complain in writing to a company about a faulty product or a poor service: what you bought or booked, what went wrong, and what you expect them to do, with a deadline.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks for the product or service, the date and the specific problem.',
      'Requires a concrete remedy (refund, replacement) and a date for a reply.',
    ],
    examplesNegative: ['*Complain about something.'],
    commonErrors: [
      'Prompt that invites venting instead of a stated remedy.',
      'Mixing tú and usted within the same letter.',
    ],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b1-fw-recommendation',
    kind: 'free-writing',
    name: 'Te recomiendo…',
    description:
      'A neutral prompt to recommend a book, a series, a film or a place to visit: what it is, why it is worth it, and who would enjoy it (and who would not).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks the learner to name the recommendation and give two reasons.',
      'Requires saying what kind of person would enjoy it and who might not.',
    ],
    examplesNegative: ['*Summarise the whole plot of a film.'],
    commonErrors: ['Retelling the plot instead of evaluating it.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b1-fw-advice-email',
    kind: 'free-writing',
    name: 'Consejos a un amigo',
    description:
      'An informal prompt to reply to a friend who has a problem (a new city, a hard exam, a noisy flatmate): show you understand it, and give two or three pieces of advice (te recomiendo que, deberías, ¿por qué no…?).',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Asks the learner to state the friend\'s problem in one sentence before advising.',
      'Requires at least two pieces of advice, one with recomendar / aconsejar que + subjunctive.',
    ],
    examplesNegative: ['*Write a general text about friendship.'],
    commonErrors: [
      'Giving one piece of advice with no reasoning.',
      'Indicative after te recomiendo que (*te recomiendo que hablas).',
    ],
    freeWriting: { register: 'informal' },
  },
  {
    key: 'es-b2-fw-remote-work',
    kind: 'free-writing',
    name: 'El teletrabajo: ¿avance o aislamiento?',
    description: 'A formal opinion prompt weighing the benefits and drawbacks of remote work.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for a clear thesis plus one supporting and one opposing argument.',
      'Requires a concluding sentence that restates the position.',
    ],
    examplesNegative: ['*Write your opinion about work.'],
    commonErrors: ['Prompt too open to score; no required structure.'],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b2-fw-environment',
    kind: 'free-writing',
    name: 'El medio ambiente y las decisiones individuales',
    description: 'A formal prompt arguing whether individual choices can affect the environment.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for a position plus two concrete examples.',
      'Requires one counter-argument and a response to it.',
    ],
    examplesNegative: ['*Talk about the environment.'],
    commonErrors: ['Listing facts with no argued position.'],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b2-fw-technology-relationships',
    kind: 'free-writing',
    name: 'La tecnología y las relaciones humanas',
    description: 'A formal prompt on whether technology brings people closer or pushes them apart.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for a thesis plus two reasons with examples.',
      'Requires a concessive paragraph acknowledging the other view.',
    ],
    examplesNegative: ['*Is technology good or bad?'],
    commonErrors: ['Yes/no framing with no developed argument.'],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b2-fw-study-abroad',
    kind: 'free-writing',
    name: '¿Estudiar en casa o en el extranjero?',
    description: 'A neutral prompt comparing studying at home versus abroad and recommending one.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for two advantages of each option.',
      'Requires a justified recommendation at the end.',
    ],
    examplesNegative: ['*Studying abroad.'],
    commonErrors: ['Describing only one side; no comparison.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b2-fw-social-media',
    kind: 'free-writing',
    name: 'Las redes sociales en la vida diaria',
    description: 'A formal prompt arguing how social media shapes everyday life, for better or worse.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for a position plus two effects with examples.',
      'Requires a suggestion for healthier use.',
    ],
    examplesNegative: ['*Social media is bad. Discuss.'],
    commonErrors: ['One-sided rant with no nuance or examples.'],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b2-fw-work-life-balance',
    kind: 'free-writing',
    name: 'Trabajo y vida personal',
    description: 'A neutral prompt on how to balance work and personal life and why it matters.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for two strategies and why each helps.',
      'Requires one obstacle and how to handle it.',
    ],
    examplesNegative: ['*Work-life balance.'],
    commonErrors: ['Abstract platitudes with no concrete strategies.'],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b2-fw-cover-letter',
    kind: 'free-writing',
    name: 'Carta de presentación',
    description:
      'A formal prompt to write a cover letter for a job, an internship or a study programme: why you are applying, two relevant experiences or skills, and a request for an interview.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks the learner to name the position or programme and why they want it.',
      'Requires two relevant experiences or skills and a closing request for an interview.',
    ],
    examplesNegative: ['*Write your CV as a list.'],
    commonErrors: [
      'Listing qualifications with no link to the position.',
      'Informal openings or closings (Hola, Besos) in a formal letter.',
    ],
    freeWriting: { register: 'formal' },
  },
  {
    key: 'es-b2-fw-mass-tourism',
    kind: 'free-writing',
    name: 'El turismo masivo',
    description:
      'A neutral prompt on mass tourism in cities: its effects on residents (housing, prices, daily life), a position on whether it should be limited, and one concrete measure.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks for two effects of mass tourism on residents.',
      'Requires a clear position and one concrete measure a city could take.',
    ],
    examplesNegative: ['*Describe your last holiday.'],
    commonErrors: [
      'Personal travel narrative instead of an argument about cities.',
      'Abstract position with no concrete measure.',
    ],
    freeWriting: { register: 'neutral' },
  },
  {
    key: 'es-b2-fw-education',
    kind: 'free-writing',
    name: '¿Qué debería enseñar la escuela?',
    description:
      'A neutral prompt arguing for one change to what schools teach (finance, cooking, programming, a second language): why it matters, how it could work, and an answer to one objection.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Asks the learner to propose one specific change to school teaching.',
      'Requires one likely objection and a reply to it (aunque, sin embargo).',
    ],
    examplesNegative: ['*Describe your school.'],
    commonErrors: [
      'Proposing several changes superficially instead of arguing one.',
      'Ignoring the objection the prompt asks for.',
    ],
    freeWriting: { register: 'neutral' },
  },

  // ---------------------------------------------------------------------------
  // Paraphrase umbrellas — kind: 'paraphrase' (Phase 2 contextual-paraphrase generation)
  // ---------------------------------------------------------------------------
  {
    key: 'es-b1-paraphrase',
    kind: 'paraphrase',
    name: 'Paraphrase — say it another way (B1)',
    description:
      'Rewrite a B1 sentence under one constraint: avoid a given word, shift register, or simplify for an audience — preserving meaning while reaching for synonyms and alternative structures.',
    cefrLevel: B1,
    language: ES,
    examplesPositive: [
      'Source "Me encanta el cine" → without «encantar»: "Disfruto muchísimo del cine."',
      'Source "¿Me pasas la sal?" → formal register: "¿Sería tan amable de pasarme la sal?"',
    ],
    examplesNegative: ['*A rewrite that changes the meaning of the source.'],
    commonErrors: [
      'Using a banned word in a different inflected form.',
      'Changing register but also changing what is said.',
    ],
    paraphrase: {
      seeds: [
        'a complaint to a landlord',
        'describing a childhood memory',
        'asking a colleague for a deadline extension',
        'giving directions to a tourist',
        'declining an invitation politely',
        'explaining why you are late',
        'recommending a restaurant',
        'apologising for a mistake at work',
        'describing your morning routine',
        'asking for a refund in a shop',
        'inviting a friend to an event',
        'summarising a film you saw',
      ],
    },
  },
  {
    key: 'es-b2-paraphrase',
    kind: 'paraphrase',
    name: 'Paraphrase — say it another way (B2)',
    description:
      'Rewrite a B2 sentence under one constraint: avoid a given word, shift register up or down, or simplify a nuanced point for a lay audience — preserving the full propositional content.',
    cefrLevel: B2,
    language: ES,
    examplesPositive: [
      'Source "El desempleo ha aumentado considerablemente" → without «aumentar»: "El desempleo ha crecido de forma notable."',
      'Source "Necesitamos abordar este problema cuanto antes" → simplify for a child: "Tenemos que solucionar esto pronto."',
    ],
    examplesNegative: ['*A rewrite that drops part of the original claim.'],
    commonErrors: [
      'Simplifying so much that a key nuance is lost.',
      'Swapping in a near-synonym that shifts the meaning slightly.',
    ],
    paraphrase: {
      seeds: [
        'summarising a news article for a friend',
        'explaining a company policy change to staff',
        'writing a formal complaint to a public office',
        'giving constructive feedback to a colleague',
        'defending an unpopular opinion in a debate',
        'explaining a legal clause in plain language',
        'pitching a project idea to a manager',
        'describing a health issue to a doctor',
        'negotiating a salary raise',
        'explaining why a plan failed to a client',
        'writing a reference letter for a former employee',
        'proposing a compromise in a disagreement',
      ],
    },
  },
  // ---------------------------------------------------------------------------
  // Phrases umbrellas — kind: 'phrases' (curated collocations / situational
  // phrases, drilled as translation). One per (skeleton slug × level); no theory
  // page — the phrase list is the study material.
  // ---------------------------------------------------------------------------
  ...phraseTopics([
    {
      slug: 'restaurant-cafe',
      level: A2,
      scenarioKeys: ['es-a2-cafe-order'],
      description:
        'Eating out basics: ordering food and drinks at a café or restaurant, asking for the menu or the bill, saying what you want or cannot eat, paying, and simple thanks or compliments. Short everyday phrases that differ from word-for-word English.',
      examplesPositive: [
        'para llevar — to take away',
        'la cuenta, por favor — the bill, please',
      ],
      examplesNegative: ['*¿Puedo tener la cuenta? — calque of "Can I have the bill?"'],
      commonErrors: [
        'Using tener for "to have" food or drink instead of tomar or the customer\'s me pone.',
        'Saying quiero bluntly where Spanish uses quería or ¿me pone…?',
      ],
    },
    {
      slug: 'restaurant-cafe',
      level: B1,
      scenarioKeys: ['es-b1-book-table'],
      description:
        'Eating out at B1: booking a table, special requests, dietary needs and allergies, asking what a dish contains, complaining politely about a dish or the wait, and splitting the bill or asking for the receipt. Functional phrases and collocations a diner needs.',
      examplesPositive: [
        'reservar una mesa a nombre de — to book a table under the name of',
        'ir a pachas — to split the bill equally',
      ],
      examplesNegative: ['*en el nombre de López — calque of "in the name of" (use a nombre de)'],
      commonErrors: [
        'Saying en el nombre de for "under the name of" instead of a nombre de.',
        'Saying "I am allergic of" instead of ser alérgico a.',
      ],
    },
    {
      slug: 'restaurant-cafe',
      level: B2,
      description:
        'Eating out at B2: discussing food and wine with the waiter, recommending dishes, praising or criticising a meal with nuance, handling a mistake in the order or the bill, and idiomatic collocations about meals (sobremesa, menú del día, de tapeo).',
      examplesPositive: [
        'estar para chuparse los dedos — to be finger-licking good',
        'dejar propina — to leave a tip',
      ],
      examplesNegative: ['*dar una queja a la camarera — calque of "to give a complaint" (use quejarse / presentar una queja)'],
      commonErrors: [
        'Using dar una queja instead of presentar / poner una queja or quejarse de.',
        'Translating "it was cooked rare" literally instead of poco hecho.',
      ],
    },
    {
      slug: 'travel-transport',
      level: A2,
      scenarioKeys: ['es-a2-train-ticket'],
      description:
        'Getting around at A2: buying train, bus or metro tickets, asking about times, platforms and delays, taking a taxi, asking for directions to a place, and basic travel announcements. Fixed phrases such as single or return tickets and changing trains.',
      examplesPositive: [
        'un billete de ida y vuelta — a return ticket',
        'hacer transbordo — to change (trains / lines)',
      ],
      examplesNegative: ['*cambiar los trenes en Sevilla — word for word of "to change trains" (use hacer transbordo)'],
      commonErrors: [
        'Using llevar el tren instead of coger / tomar el tren.',
        'Saying por tren / por autobús instead of en tren / en autobús.',
      ],
    },
    {
      slug: 'travel-transport',
      level: B1,
      scenarioKeys: ['es-b1-directions'],
      description:
        'Getting around at B1: asking for and giving directions, understanding replies (seguir recto, girar a la izquierda), hiring a car, booking flights or hotels, delays and cancellations, and checking in. Collocations of travel and orientation.',
      examplesPositive: [
        'seguir todo recto — to go straight ahead',
        'perder el vuelo — to miss the flight',
      ],
      examplesNegative: ['*tomar una derecha — calque of "take a right" (use girar a la derecha)'],
      commonErrors: [
        'Using echar de menos for missing a train or flight; it is perder el tren / el vuelo (echar de menos is for missing a person).',
        'Saying dar la vuelta a la derecha instead of girar a la derecha.',
      ],
    },
    {
      slug: 'travel-transport',
      level: B2,
      scenarioKeys: ['es-b2-give-directions'],
      description:
        'Getting around at B2: giving detailed directions with landmarks and distances, advising on routes and transport options, handling cancellations, overbooking and lost luggage, and travel collocations (facturar el equipaje, embarcar, retrasarse el vuelo).',
      examplesPositive: [
        'facturar el equipaje — to check in luggage',
        'estar a un tiro de piedra — to be a stone\'s throw away',
      ],
      examplesNegative: ['*chequear el equipaje — calque of "to check the luggage"'],
      commonErrors: [
        'Using chequear (anglicism) instead of facturar for luggage and comprobar for checking.',
        'Using subir al avión only; embarcar is the collocation for boarding.',
      ],
    },
    {
      slug: 'shopping-returns',
      level: A2,
      description:
        'Shopping at A2: asking prices and sizes, trying on clothes, asking for a different colour or size, paying by cash or card, and bargaining or asking for a discount. Everyday shop phrases such as ¿cuánto cuesta? and quedar bien.',
      examplesPositive: [
        'probarse una prenda — to try something on',
        'quedarle bien (a alguien) — to fit / suit someone',
      ],
      examplesNegative: ['*probar la camisa — calque of "to try the shirt on"'],
      commonErrors: [
        'Using probar instead of probarse for trying clothes on.',
        'Saying "it fits me well" as me ajusta bien instead of me queda bien.',
      ],
    },
    {
      slug: 'shopping-returns',
      level: B1,
      scenarioKeys: ['es-b1-return-item'],
      description:
        'Shopping at B1: returning or exchanging an item, asking for a refund or credit note, explaining a defect, keeping the receipt, warranty, sales and offers, and asking whether something is in stock. Phrases for dealing with an assistant about a purchase.',
      examplesPositive: [
        'devolver un artículo — to return an item',
        'pedir el reembolso — to ask for a refund',
      ],
      examplesNegative: ['*dar atrás el producto — calque of "to give the product back"'],
      commonErrors: [
        'Using volver for transitive "to return" instead of devolver.',
        'Calquing "on sale" as en venta where en rebajas is meant.',
      ],
    },
    {
      slug: 'health-doctor',
      level: A2,
      description:
        'Health at A2: telling a doctor or pharmacist what hurts, naming symptoms (headache, fever, cough), making an appointment, understanding simple advice, and taking medicine. Core phrases such as dolor de and tener fiebre.',
      examplesPositive: [
        'me duele la cabeza — I have a headache',
        'pedir cita con el médico — to make a doctor\'s appointment',
      ],
      examplesNegative: ['*mi cabeza está doliendo — calque of "my head is hurting" (use me duele la cabeza / tengo dolor de cabeza)'],
      commonErrors: [
        'Making the body part the subject with a possessive (mi cabeza duele) instead of me duele la cabeza.',
        'Saying "I am cold/hot" as soy frío instead of tengo frío.',
      ],
    },
    {
      slug: 'health-doctor',
      level: B1,
      scenarioKeys: ['es-b1-pharmacy'],
      description:
        'Health at B1: describing symptoms and how long they have lasted at the pharmacy or a surgery, asking for medicine and dosage, allergies and side effects, prescriptions and sick notes, and understanding medical advice (guardar reposo, tomar cada ocho horas).',
      examplesPositive: [
        'tomar el medicamento cada ocho horas — to take the medicine every eight hours',
        'guardar reposo — to rest / stay in bed',
      ],
      examplesNegative: ['*tomar una prescripción — calque of "to take a prescription"'],
      commonErrors: [
        'Using prescripción where receta is the normal word for a doctor\'s prescription.',
        'Using constipado for English "constipated"; constipado means having a cold, and constipated is estreñido.',
      ],
    },
    {
      slug: 'health-doctor',
      level: B2,
      description:
        'Health at B2: explaining a medical history or chronic condition, discussing test results, treatments and recovery, mental and physical wellbeing, and collocations such as pedir la baja, estar de baja, someterse a una operación and seguir un tratamiento.',
      examplesPositive: [
        'estar de baja por enfermedad — to be on sick leave',
        'someterse a una operación — to undergo an operation',
      ],
      examplesNegative: ['*tomar un tratamiento largo — calque of "to take a long treatment"'],
      commonErrors: [
        'Using tomar with tratamiento instead of seguir un tratamiento.',
        'Translating "to recover from" as recuperar de instead of recuperarse de.',
      ],
    },
    {
      slug: 'home-renting',
      level: A2,
      description:
        'Home at A2: describing a flat or house (rooms, floor, furniture), looking for a place to rent, asking about rent and bills, and simple everyday home talk. Fixed phrases such as alquilar un piso and estar amueblado.',
      examplesPositive: [
        'alquilar un piso — to rent a flat',
        'vivir en un tercer piso — to live on the third floor',
      ],
      examplesNegative: ['*vivir en el tercer suelo — calque of "third floor" (use tercer piso)'],
      commonErrors: [
        'Using suelo (ground) for "floor of a building" instead of piso / planta.',
        'Saying el piso está por renta instead of se alquila / está en alquiler.',
      ],
    },
    {
      slug: 'home-renting',
      level: B1,
      description:
        'Home at B1: viewing a flat, discussing a lease, deposit and monthly rent, utilities and community fees, flatmates and house rules, and reporting small problems. Phrases such as firmar el contrato, la fianza, gastos de comunidad and compartir piso.',
      examplesPositive: [
        'firmar el contrato de alquiler — to sign the rental contract',
        'compartir piso — to share a flat',
      ],
      examplesNegative: ['*pagar un depósito de seguridad — calque of "security deposit"'],
      commonErrors: [
        'Saying depósito where Spanish says la fianza for a rental deposit.',
        'Using renta for monthly rent where Spain uses alquiler.',
      ],
    },
    {
      slug: 'home-renting',
      level: B2,
      scenarioKeys: ['es-b2-landlord-repair'],
      description:
        'Home at B2: dealing with a landlord or agency, reporting and negotiating repairs, damp, leaks and broken appliances, contract clauses, notice periods and renewing or ending a lease, and formal collocations (hacerse cargo de, correr a cargo de, rescindir el contrato).',
      examplesPositive: [
        'correr a cargo del propietario — to be the landlord\'s responsibility',
        'rescindir el contrato — to terminate the contract',
      ],
      examplesNegative: ['*arreglar una reparación — calque of "to fix a repair"'],
      commonErrors: [
        'Saying tomar cuidado de la avería instead of encargarse de / ocuparse de la avería.',
        'Calquing "to take care of" as tomar cuidado de instead of hacerse cargo de.',
      ],
    },
    {
      slug: 'social-plans',
      level: A2,
      description:
        'Social plans at A2: inviting someone, accepting or declining, suggesting a time and place, arranging to meet, and apologising for being late or cancelling. Phrases such as quedar con alguien, ¿te apetece…? and tener planes.',
      examplesPositive: [
        'quedar con unos amigos — to meet up with friends',
        '¿te apetece ir al cine? — do you fancy going to the cinema?',
      ],
      examplesNegative: ['*hacer una cita con mis amigos — calque of "to make a date with my friends"'],
      commonErrors: [
        'Using una cita (appointment/date) for casual meet-ups instead of quedar.',
        'Translating "to have a good time" as tener un buen tiempo instead of pasarlo bien.',
      ],
    },
    {
      slug: 'social-plans',
      level: B1,
      description:
        'Social plans at B1: organising an outing or a trip with friends, negotiating times and places, turning down or postponing politely with an excuse, changing plans at the last minute, and following up after an event. Phrases such as apuntarse, dar plantón and no me va bien.',
      examplesPositive: [
        'apuntarse a un plan — to join in / sign up for a plan',
        'dar plantón a alguien — to stand someone up',
      ],
      examplesNegative: ['*levantar a alguien — calque of "to stand someone up" (use dar plantón)'],
      commonErrors: [
        'Using no puedo venir for every refusal and missing softer forms like me va fatal / no me viene bien.',
        'Declining with only no puedo; a polite excuse such as tengo un compromiso / tengo planes sounds more natural.',
      ],
    },
    {
      slug: 'work-career',
      level: B1,
      description:
        'Work at B1: describing your job and workplace, applying for a job and interviews, colleagues and meetings, deadlines and schedules, asking for leave or a day off, and everyday office collocations such as trabajar a tiempo completo and presentar una solicitud.',
      examplesPositive: [
        'trabajar a tiempo completo — to work full time',
        'presentar una solicitud — to submit an application',
      ],
      examplesNegative: ['*aplicar para un trabajo — calque of "to apply for a job"'],
      commonErrors: [
        'Using aplicar para for "to apply for" instead of solicitar / presentarse a un puesto.',
        'Translating "to make a decision" with hacer una decisión instead of tomar una decisión.',
      ],
    },
    {
      slug: 'work-career',
      level: B2,
      description:
        'Work at B2: career development and negotiation (salary raise, promotion, contract terms), workplace relationships, managing teams and projects, giving feedback, burnout and work-life balance, resignation and redundancy. Collocations such as desempeñar un cargo and cumplir los plazos.',
      examplesPositive: [
        'desempeñar un papel — to play a role',
        'cumplir los plazos — to meet the deadlines',
      ],
      examplesNegative: ['*tomar un papel importante en la empresa — calque of "to take a role" (use desempeñar un papel)'],
      commonErrors: [
        'Using jugar un papel, which is tolerated but less idiomatic than desempeñar un papel.',
        'Translating "to meet a deadline" as encontrar un plazo instead of cumplir un plazo.',
      ],
    },
    {
      slug: 'films-media',
      level: B1,
      description:
        'Films, books and media at B1: describing a film, series or book (plot, characters, setting), recommending or warning against it, saying what you enjoyed, and talking about news, social media and streaming. Collocations such as de qué va, estar basado en and ser aburrido.',
      examplesPositive: [
        'estar basado en hechos reales — to be based on a true story',
        'engancharse a una serie — to get hooked on a series',
      ],
      examplesNegative: ['*miré la película ayer — calque of "I watched the film" (use ver)'],
      commonErrors: [
        'Using mirar instead of ver for watching a film or series.',
        'Saying "it was boring" as estaba aburrido instead of era aburrido.',
      ],
    },
    {
      slug: 'films-media',
      level: B2,
      description:
        'Films, books and media at B2: reviewing and critiquing a film, novel or series (plot twists, acting, direction, pacing, ending), comparing an adaptation with the book, discussing the press, headlines and media influence. Collocations such as dar un giro, estar a la altura and ganarse a la crítica.',
      examplesPositive: [
        'dar un giro inesperado — to take an unexpected turn',
        'estar a la altura de las expectativas — to live up to expectations',
      ],
      examplesNegative: ['*vivir hasta las expectativas — calque of "to live up to expectations"'],
      commonErrors: [
        'Translating "to live up to expectations" word for word instead of estar a la altura.',
        'Translating "to review a film" as revisar una película instead of reseñar / hacer una reseña.',
      ],
    },
    {
      slug: 'storytelling',
      level: B1,
      description:
        'Telling a story at B1: recounting an anecdote or past event, sequencing (al principio, luego, al final), setting the scene, building suspense, reacting (¡no me lo puedo creer!), and ending the story. Narrative connectors and collocations such as resulta que and de repente.',
      examplesPositive: [
        'resulta que... — it turns out that...',
        'para colmo — to top it all off',
      ],
      examplesNegative: ['*al fin del día — calque of "at the end of the day" (use al fin y al cabo)'],
      commonErrors: [
        'Calquing "in the end" as en el fin; the right forms are al final / por fin.',
        'Using entonces for every transition instead of luego, después, de repente.',
      ],
    },
    {
      slug: 'storytelling',
      level: B2,
      description:
        'Telling a story at B2: narrating a longer anecdote with background and foreground, flashbacks, digressions and returning to the point, quoting what people said, building humour or suspense, and idiomatic narrative collocations (el caso es que, sin ir más lejos, resultó ser).',
      examplesPositive: [
        'el caso es que... — the thing is that...',
        'de buenas a primeras — all of a sudden',
      ],
      examplesNegative: ['*cortando una larga historia corta — calque of "to cut a long story short"'],
      commonErrors: [
        'Translating "to cut a long story short" word for word instead of en resumen / para abreviar.',
        'Using volver a la historia instead of volver al tema / retomar el hilo.',
      ],
    },
    {
      slug: 'opinions-discussion',
      level: B1,
      description:
        'Giving opinions at B1: saying what you think, agreeing and disagreeing, asking for someone\'s view, giving reasons, and conceding a point. Opinion markers and collocations such as en mi opinión, estar de acuerdo and me parece que.',
      examplesPositive: [
        'estar de acuerdo con alguien — to agree with someone',
        'tener razón — to be right',
      ],
      examplesNegative: ['*soy de acuerdo — calque of "I agree"'],
      commonErrors: [
        'Using ser/tener with acuerdo wrongly (soy de acuerdo) instead of estar de acuerdo.',
        'Saying "I am right" as soy correcto instead of tengo razón.',
      ],
    },
    {
      slug: 'opinions-discussion',
      level: B2,
      description:
        'Giving opinions at B2: defending a position in a debate, qualifying and conceding, challenging an argument politely, weighing pros and cons, and hedging. Collocations such as a mi modo de ver, dar la razón, ir en contra de and poner en tela de juicio.',
      examplesPositive: [
        'poner en tela de juicio — to call into question',
        'tener en cuenta — to take into account',
      ],
      examplesNegative: ['*hacer un punto — calque of "to make a point" (use plantear una cuestión)'],
      commonErrors: [
        'Using de acuerdo a (calque of "according to") instead of según / de acuerdo con.',
        'Using estar a favor de vs. estar a favor a (wrong preposition).',
      ],
    },
    {
      slug: 'problems-complaints',
      level: B1,
      description:
        'Problems and complaints at B1: explaining that something does not work, a late delivery or a wrong order, complaining politely to a shop, hotel or service, asking for a solution, and apologising. Phrases such as no funciona, ponerse en contacto and hacer una reclamación.',
      examplesPositive: [
        'hacer una reclamación — to make / file a complaint',
        'ponerse en contacto con alguien — to get in touch with someone',
      ],
      examplesNegative: ['*dar una reclamación al hotel — calque of "to give a complaint" (use presentar / hacer una reclamación)'],
      commonErrors: [
        'Saying "it is not working" as no está trabajando instead of no funciona.',
        'Using dar una queja instead of presentar una queja / reclamación.',
      ],
    },
    {
      slug: 'problems-complaints',
      level: B2,
      description:
        'Problems and complaints at B2: formal and firm complaints to companies and authorities, demanding compensation, escalating a dispute, quoting rights and contracts, and defusing conflicts. Collocations such as exigir una indemnización, dar parte, tomar medidas and no es de recibo.',
      examplesPositive: [
        'exigir una indemnización — to demand compensation',
        'tomar medidas — to take action',
      ],
      examplesNegative: ['*tomar acción contra la empresa — calque of "to take action against"'],
      commonErrors: [
        'Using tomar acción (anglicism) instead of tomar medidas / emprender acciones.',
        'Translating "that is unacceptable" as eso no es aceptable where no es de recibo sounds natural.',
      ],
    },
  ]),
];

export { esCurriculum };
export default esCurriculum;
