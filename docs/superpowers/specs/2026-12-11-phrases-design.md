# Phrases — vocabulary in context

**Status:** design, approved approach A (2026-12-11)
**Author:** Nikolai + Claude

## Why

Grammar drills teach rules and vocab drills teach single words, but the gaps
that surface when **speaking** — with an italki tutor or in the app's
conversation practice — sit between them: which verb goes with which noun, and
the stock phrase a situation calls for.

- "to play a role in a film" → *desempeñar / interpretar un papel* (not *jugar un papel*)
- "he produced a pistol from his pocket" → *sacó una pistola del bolsillo*
- "I have a special request" (booking a table) → *tengo una petición especial*

Reading never exposes these (context fills in the meaning); producing does. So
the practice must make the learner **produce** the phrase from English, and the
app — not the learner — curates which phrases are worth knowing.

## Goals

- A new practice area, **Phrases**, with curated topics of collocations and
  situational phrases per language and CEFR level.
- A **study list** per topic (like the vocab topic pages) to learn the phrases
  before drilling them.
- A **drill** that tests exactly the phrases the list shows, as English→target
  translation of a whole sentence.
- Grading that **accepts a correct workaround but does not credit the phrase**
  (see Grading).
- Measurable coverage: every listed phrase has exercises behind it; every
  conversation scenario has a phrase topic that prepares for it.

## Non-goals

- Learner-curated phrase lists / favourites (planned follow-up; the data model
  should not preclude it — a phrase is a row with a stable id).
- Capturing phrases from Read, tutor notes, or conversation debriefs.
- Idioms and proverbs as a category (*tomar el pelo*). An idiom may appear if a
  topic genuinely needs it, but the target is everyday collocation and
  functional language.
- C1/C2 topics in v1.

## Anti-goals (would make this a failure even if it works)

- The drill tests phrases the topic page doesn't list (the vocab off-list
  defect of 2026-11-15 — "a topic's page must list every word its drill tests").
- Sentences where the target phrase is not the natural rendering, so the
  learner is graded against a phrase a native wouldn't choose.
- Word hints that hand over the phrase (no unit inside the cue span is
  tappable — see Exercises).
- Gamified "phrases learned" counters, streaks or XP.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | Extend vocab topics: new curriculum kind `phrases`, phrases stored as `vocab_target` rows, exercises are the existing `translation` type with an optional target-phrase field | Target table is word-shaped → a few new columns, word-only code paths need guarding | **Chosen** — reuses list page, authoring pipeline, target seeding and coverage scheduling; the drill tests exactly the list by construction |
| B | Separate system: new phrase table, new exercise type, new pages | Cleanest model, but a new `ExerciseType` ripples through every exhaustive switch in ai/lambda/web and rebuilds working authoring/seeding machinery; ~3× the work for the same learner experience | Rejected |
| C | Curated list only; generate translation prompts live at drill time | No pool to fill, but no validator, a Claude call per item, and against the "pre-generate the pool" decision | Rejected |

## Design

### Topic organisation

One axis: **things you'd talk about or do**. A topic is either a *situation*
("At a restaurant", "At the doctor's", "Dealing with a landlord") or a
*conversation subject* ("Talking about films", "Telling a story", "Work and
careers"). Both hold collocations and functional phrases alike; the user's three
examples all fit this one scheme (restaurant / films / storytelling).

- **Shared topic skeleton.** A language-agnostic list of topic slugs, each with
  an English name and the CEFR levels it applies to, defined once (like
  `TOPIC_DOMAINS` in `packages/shared`). Each language instantiates its topics
  per level from this skeleton, so ES/DE/TR cover the same ground and coverage
  gaps are visible as missing cells. Per-language extras are allowed.
- **Size.** v1 levels A2, B1, B2. ~8 topics per level per language,
  ~20–30 phrases per topic (≈600 phrases per language).
- **Conversation link.** A situation topic may name the conversation scenario
  it prepares for (e.g. `es-b1-phrases-restaurant` ↔ `es-b1-book-table`).
  Invariant (curriculum test): **every conversation scenario is linked from at
  least one phrase topic of its language and level.** The scenario brief shows
  "Prepare: phrases for this situation"; the phrase topic page shows "Practise
  this in a conversation".
- **Coverage sources** for authoring topic contents: the CEFR functional
  inventories — PCIC *funciones* / *nociones específicas* (ES), Profile Deutsch
  (DE), Yedi İklim situational units (TR) — plus the conversation scenarios'
  goals. Each topic's `description` states the situation or subject concretely
  enough that the authoring model and validator can judge membership.

### Curriculum

- New `kind: 'phrases'` in the curriculum union
  (`'grammar' | 'vocab' | 'dictation' | 'free-writing' | 'paraphrase' | 'phrases'`).
  `compatibleTypes` maps it to `[ExerciseType.TRANSLATION]`.
- Optional per-entry config `phrases: { scenarioKeys?: string[]; skeletonSlug: string }`,
  required iff `kind === 'phrases'` (curriculum invariant, same pattern as
  `paraphrase` / `freeWriting`).
- Bump `CURRICULUM_VERSION_*` for each language that gains topics (opens the new
  cells). Known ripples: the api-client Zod enum of kinds (prod ZodErrors if
  missed), theory-categories exhaustiveness, any `Record<kind, …>`.
  Phrase topics have **no theory page** — the list is the study material.

### Existing collocation topics move to Phrases (user's decision, 2026-12-11)

Phrases is the **single home for multi-word collocations**; no phrase is drilled
two ways.

- Retire `es-b2-vocab-collocations-idioms`, `de-b2-vocab-collocations-idioms`,
  `tr-b2-vocab-collocations-idioms`: remove the curriculum entries (since #816,
  pool draws use `inCurriculumFilter`, so their vocab_recall rows stop being
  served automatically; also demote them `--reason pool-hygiene` so the pool
  is honest — capture ids to the repo first, `demote:pool` has no rollback
  artifact).
- Their approved targets are re-homed: each one that fits a Phrases topic
  is inserted there as a phrase target (`source='edited'`, `status='flagged'`
  for review, `avoid` filled from the old topic's calque notes); idioms with no
  fitting topic are dropped (idioms are a non-goal).
- Vocab keeps single words and fixed single-unit expressions — the A1
  "Greetings & phrases" topics and the `expressions` / `connectors` word groups
  stay as they are (*buenos días*, *sin embargo* test well as recall).
- Going forward, the themed-vocab authoring prompt stops proposing multi-word
  verb–noun collocations (the `phrase` word class there means fixed
  expressions only). The phrases-family dedup also checks the vocab family
  so a phrase can't land in both.
- This happens at rollout step 5 (after the Phrases topics for that language
  and level exist), not at merge.

### Phrase data (`vocab_target`)

A phrase is a `vocab_target` row under a `phrases` umbrella, `pos = 'phrase'`.

| Column | For a phrase |
|---|---|
| `lemma` | canonical normalised phrase, dictionary form: `desempeñar un papel` |
| `displayForm` | learner-facing form with slots: `desempeñar un papel (en algo)` |
| `gloss` | the English cue: `to play a role (in something)` |
| `exampleSentence` | one natural sentence using it |
| `freqRank` | null |
| **new** `variants text[]` | other renderings that count as using the phrase: `interpretar un papel` |
| **new** `avoid text[]` | typical learner mistakes/calques to show and to grade as errors: `jugar un papel` |

Both new columns are nullable/empty for word targets (migration, forward-only).
Uniqueness stays `(language, umbrellaKey, lemma)`.

Word-only paths that must skip or branch on phrase umbrellas: `normalizeWord`
article stripping (phrases never match by surface text — see Coverage),
`vocab_lemma` join / frequency rank, the authoring
validator's "lemma appears verbatim in example" check (phrases inflect:
*desempeñó un papel*), the themed word-class mix (nouns ≤60% etc.), and the
family-scoped dedup (phrases dedup within the phrases family **and** against vocab-family multi-word targets).

### Authoring phrases

Reuse the vocab-target authoring pipeline (generate → validate → `flagged` →
human review → `approved`) with a phrases-specific prompt pair:

- **Generate:** given the topic description, level, and the phrases already
  approved in this topic, propose phrases a speaker at that level needs in that
  situation/subject and is unlikely to produce correctly by translating word for
  word. Prefer: verb–noun collocations, fixed functional formulas
  (requests, complaints, apologies, agreeing), preposition-bound expressions.
  Each with gloss, variants, avoid-list, example.
- **Validate:** is this the natural rendering a native would use; are the
  variants truly equivalent; is the avoid-list actually wrong (not just less
  common); does it belong to the topic and level.
- Pilot ES B1 (where `es-b1-book-table` lives) first, review, then the rest of
  ES, then DE and TR.

New prompts need a `PROMPTS` manifest entry and `bootstrap-prompts` (create),
with `*_PROMPT_VERSION` constants per the prompt-editing rules. (Langfuse
tracing is currently off, but prompt fetch still applies.)

### Exercises (translation, phrase-seeded)

- `TranslationContent` gains an optional field:
  ```ts
  targetPhrase?: {
    targetId: string;        // vocab_target.id — the coverage join key
    phrase: string;          // canonical form
    variants: string[];
    avoid: string[];
    englishSpan: string;     // the substring of sourceText that cues the phrase
  };
  ```
  `content_json` carries it; it is learner-visible only after submission.
- **No free generation.** A phrase cell with zero approved targets is
  **skipped** by the scheduler (vocab-target seeding falls back to unseeded free
  generation, which for phrases would produce off-list exercises — the top
  anti-goal).
- **Seeding.** Phrase cells seed per target (`seedKindFor` → `'vocab-target'`
  branch extended to translation on `phrases` umbrellas). **Two exercises per
  phrase** in different contexts, so review doesn't repeat one sentence: coverage
  "need" counts a phrase as covered only at ≥2 approved exercises.
- **Generation prompt** (translation, phrase mode): write an English sentence in
  which the target phrase is the most natural rendering, at the topic's level,
  in the topic's situation; reference translation uses the phrase;
  `acceptableAnswers` lists renderings with the variants. The English must not
  be a literal gloss of the target (that would make the phrase trivially
  guessable) — natural English is the goal, and natural English is usually where
  the calque trap lives anyway.
- **Validation** adds a check: the target phrase (or a variant) is the natural
  choice for `englishSpan` — a reasonable native translator would use it.
- **Word hints.** Every unit inside `englishSpan` is `hintable: false` (the
  whole span, not just the verb — hint units are model-generated slices with no
  reliable token roles). Post-process the hint map against `englishSpan` rather
  than trusting the hint prompt.
- **Reveal answer** on a phrase exercise forfeits phrase credit for that
  attempt regardless of what the learner then types. *(Claude's call.)*
- **Not served outside Phrases (v1).** Phrase-seeded translations are excluded
  from every generic picker — today-plan's production-translation slot, mixed
  and type-filtered sessions — because none of them filter by curriculum kind
  today; they are served only by the Phrases topic drill. Folding them into
  review is a follow-up. *(Claude's call.)*

### Grading — "accept the sentence, don't count the phrase"

The translation evaluator receives `targetPhrase` and returns, in addition to
its normal verdict, `phraseUse: 'used' | 'avoided' | 'mis-collocated'`:

| `phraseUse` | Meaning | Sentence score | Phrase credit |
|---|---|---|---|
| `used` | phrase or a variant, any inflection | normal | yes |
| `avoided` | correct workaround without the phrase (*actuó como protagonista*) | normal — the sentence is right | **no**; feedback names the phrase: "Natural, and natives also say *interpretó el papel principal*" |
| `mis-collocated` | attempted with a wrong collocate / calque (*jugó un papel*) | an error, scored as one | no; correction shows the phrase |

The verdict is stored in the history row's evaluation JSON.

**Mastery evidence:** an `avoided` (or revealed) attempt contributes **no**
evidence to the topic's mastery row (it says nothing about whether the phrase
is known); `used` and `mis-collocated` contribute normally. The rule lives in
the shared evidence selection so **the nightly rebuild
(`packages/db/src/mastery/rebuild.ts`) applies it too** — otherwise the 03:00
replay restores the evidence. Phrase topics get mastery rows but are shown on
the Phrases pages, **not** on the grammar mastery map. *(Claude's call.)*

### Progress and coverage

- **Per-phrase state** extends the vocab coverage derivation
  (`infra/lambda/src/lib/vocab-coverage.ts`): `not-yet` (no exercise) /
  `untested` / `practiced-weak` / `practiced-strong`, where **strong requires a
  `used` verdict with score ≥ 0.7**. An `avoided`-only phrase stays weak — that's
  what "stays due" means here.
- Coverage joins on `targetPhrase.targetId`, not on normalised text (phrases
  have no reliable surface form to match). Note: both coverage modules
  (`vocab-coverage.ts`, `vocab-target-coverage.ts`) match vocab_recall
  `expectedWord` text today, and `seedKindFor` never routes translation to
  `'vocab-target'` — this is new code beside them, not a tweak.
- **Drill order:** the topic drill prefers exercises whose phrase is not yet
  strong, untested before weak.
- Scheduler coverage (`vocab-target-coverage.ts`) counts covered phrases by
  `targetId` at the ≥2-exercise threshold.

### Web

- Nav entry **Phrases** → `/phrases` (topic cards grouped by level, like
  `/vocab`) and `/phrases/[umbrellaKey]` (the study list + "Drill this topic").
  Reuse the vocab components; a phrase row shows the English cue, the phrase
  (hidden-by-default like vocab glosses, or English-first — builder's call),
  variants, the avoid line struck through, and the example; per-phrase coverage
  state as on vocab pages.
- Result card for phrase translations shows the `phraseUse` message.
- Conversation scenario brief links to its phrase topic(s), and back.

### Rollout

1. Merge code (kind, columns, prompts, grading, pages) plus the ES topic
   entries for A2–B2 (so the scenario-link invariant holds). Inert: cells with
   no approved phrases are skipped, and `/phrases` hides topics with no
   approved phrases.
2. `bootstrap-prompts` prod + dev.
3. Author ES B1 topics → review flagged phrases → approve.
4. Resume generation pool-wide (remove the #801 pause flag — the user's
   decision, 2026-12-11), so the 2-per-phrase target keeps converging as new
   phrases are approved; review approval rate and a sample of exercises.
5. Remaining ES levels, then DE, TR. For each language, once its B2 Phrases
   topics are approved, re-home and retire its collocations & idioms topic.

### Testing

- Curriculum invariants: `phrases` config present iff kind; every scenario linked.
- Coverage derivation: `avoided` never yields `practiced-strong`.
- Evaluator: fixture set per `phraseUse` value (used/inflected variant/avoided/
  calque) run through the real evaluator before shipping.
- `eval:gen` on a phrases cell dataset for approval rate of the phrase-mode
  generation prompt.

## Left to the builder

- Exact component reuse vs. forking on the web pages; English-first vs.
  phrase-first list layout.
- Whether `variants`/`avoid` are columns or a jsonb `extras` column.
- Where the shared topic skeleton lives and its exact slugs (start from the
  user's examples + the 8 ES scenarios).
- Prompt wording.
