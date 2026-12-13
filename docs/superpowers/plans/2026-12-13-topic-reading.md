# Topic Reading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a learner generate a reading text built from one vocabulary or phrase topic, with the listed items marked and their meanings one tap away.

**Architecture:** `POST /read/generate` gains a second body shape (`umbrellaKey` + `length`). The Lambda ranks the topic's approved items by learner need, `packages/ai` writes the passage and verifies which items it really contains, and the response carries a `topic` snapshot with character ranges. The web reader draws marks, a small card and an "in this text" panel from that snapshot, which is saved on `read_entries`.

**Tech Stack:** TypeScript, Hono on Lambda, Drizzle/Neon, Anthropic SDK, Zod, Next.js App Router, TanStack Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-topic-reading-design.md`

## Global Constraints

- Item numbers by length — aim/offered: short 6/10, medium 9/15, long 12/20. Aim and the "fewer than half kept" test are capped at the number of available items.
- Offer order: (1) never met in a text and not practised; (2) other not-strong items, fewest readings first, weak before unpractised on a tie; (3) strong, fewest readings first. Random within ties.
- At most one second attempt, for any reason, and only if time is left (Lambda timeout is 29s).
- Topic texts never read or write `generated_reading_texts`. Global brake, `text_generation` cap and usage event apply as today. Nothing kept → 502, not metered.
- Reading never touches mastery, coverage states or exercise history.
- `READING_GENERATION_SYSTEM_PROMPT` and its model stay unchanged (no Langfuse push). Free-prompt generation behaviour is unchanged.
- Classify topics by the curriculum point's `kind`, never by key spelling.
- `apps/web/AGENTS.md`: read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Work only in `.claude/worktrees/topic-reading` on `feat/topic-reading`; assert the branch before each commit. First run `pnpm install && pnpm build`; rebuild a package after changing it, before testing its dependents.
- **Never run `pnpm db:migrate` against the local `.env` database**: it is the shared dev branch that CI forks. Use a throwaway Neon branch.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Switching language with a topic selected** — the selection clears; a Spanish topic is never sent for German. (Task 6)
2. **Saving a topic text, then carrying on reading** — marks, header and panel stay. Today `useSaveReadEntry` writes a cache entry without generation details, which would make them vanish. (Tasks 4, 7)
3. **A passage longer than `READ_TEXT_MAX_CHARS` (2000)** — it couldn't be annotated or saved, so it counts as a failed draft. (Task 3)
4. **Items with one-letter words or punctuation** (*o sea*, *¿en qué consiste…?*) — the tokenizer calls those separators; the mark must still cover the whole range. (Task 7)
5. **A topic text followed by a pasted text** — the pasted text carries no old marks or topic when shown or saved. (Task 6)

## File Map

| File | Responsibility |
|---|---|
| `packages/shared/src/reading-topic.ts` (new) | `ReadingTopic` schema, item numbers |
| `packages/db/src/schema/read.ts` | `read_entries.topic`, `user_vocab_target_reads` |
| `packages/ai/src/topic-reading-ranges.ts` (new) | Locate used items in the text |
| `packages/ai/src/topic-reading-generate.ts` (new) | Prompt, tool, draft checks, retry |
| `infra/lambda/src/lib/vocab-word-stats.ts` (new) | `loadWordStats`, moved from `routes/vocab.ts` |
| `infra/lambda/src/lib/topic-reading.ts` (new) | Load, rank and record topic items |
| `infra/lambda/src/routes/read.ts` | Topic branch; save and return `topic` |
| `apps/web/app/(dashboard)/read/_components/topic-picker.tsx` (new) | Topic list in the composer |
| `.../read/_components/topic-item-card.tsx`, `topic-items-panel.tsx` (new) | Meaning card; "in this text" |
| `.../read/_lib/topic-marks.ts` (new) | Map item ranges to tokens |

---

### Task 1: Shared contract and storage

**Files:**
- Create: `packages/shared/src/reading-topic.ts`, `packages/shared/src/reading-topic.test.ts`; export from `packages/shared/src/index.ts`
- Modify: `packages/db/src/schema/read.ts`, `packages/db/src/schema/index.ts`, `packages/db/src/index.ts` (if tables are listed there), `infra/lambda/src/routes/user-export.ts`
- Create: `packages/db/migrations/0048_*.sql` (generated)
- Test: also `packages/db/src/schema/read.test.ts`, the existing user-export test

**Interfaces — Produces:**
```ts
export const ReadingTopicItemSchema: z.ZodObject<{
  targetId: string /* uuid */; displayForm: string; gloss: string;
  variants: string[]; exampleSentence: string;
  ranges: { start: number; end: number }[] /* int, >=0, end > start, min 1 range */ }>
export const ReadingTopicSchema // { umbrellaKey, name, kind: 'vocab' | 'phrases', items: ReadingTopicItem[] (min 1, max 20) }
export type ReadingTopicItem; export type ReadingTopic;
export const READING_TOPIC_ITEM_COUNTS: Record<ReadingTextLength, { aim: number; offered: number }>
export function readingTopicFitsText(topic: ReadingTopic, text: string): boolean // every range.end <= text.length
// db
readEntries.topic            // jsonb('topic').$type<ReadingTopic>(), nullable
userVocabTargetReads         // user_vocab_target_reads: userId, targetId, timesRead int not null default 0, lastReadAt timestamptz not null default now()
                             // PK (user_id, target_id); FKs users.id and vocab_target.id, both onDelete cascade
```
Import `ReadingTextLength` from `./read`; do not import runtime enums from `./index` (init cycle, see the note in `read.ts`).

- [ ] **Step 1: Failing tests.** Shared: counts equal `{short:{6,10}, medium:{9,15}, long:{12,20}}`; schema rejects `end <= start`, an empty `ranges`, an empty `items`; `readingTopicFitsText` false when a range ends past the text. DB: table config has the composite PK and two cascading FKs; `readEntries.topic` is nullable. Export: `USER_EXPORT_TABLES` contains key `userVocabTargetReads`.
- [ ] **Step 2:** Run `pnpm --filter @language-drill/shared test reading-topic` → FAIL (module missing).
- [ ] **Step 3:** Implement the above; add `userVocabTargetReads` to `USER_EXPORT_TABLES`.
- [ ] **Step 4:** `pnpm --filter @language-drill/db db:generate` → one new `0048_*.sql` with only `CREATE TABLE "user_vocab_target_reads"`, its constraints and `ALTER TABLE "read_entries" ADD COLUMN "topic" jsonb`.
- [ ] **Step 5:** Build shared and db; run shared, db and `pnpm --filter @language-drill/lambda test user-export` → PASS.
- [ ] **Step 6:** Commit `Add storage and shared contract for topic reading texts`.

### Task 2: Find the used items in a text, and skip them in the level check

**Files:**
- Create: `packages/ai/src/topic-reading-ranges.ts`, `packages/ai/src/topic-reading-ranges.test.ts`
- Modify: `packages/ai/src/reading-level-check.ts`, `packages/ai/src/reading-level-check.test.ts`

**Interfaces — Produces:**
```ts
export type TextRange = { start: number; end: number };
export type UsedItem = { id: string; pieces: string[] };
export type LocatedItem = { id: string; ranges: TextRange[] };
export function locateUsedItems(text: string, used: readonly UsedItem[], language: LearningLanguage): LocatedItem[]
// ScoreTextLevelInput gains: excludeRanges?: readonly TextRange[]
```

Rules: process `used` in order. Trim pieces; an item with no non-empty piece is dropped. For each occurrence of piece 1, find the remaining pieces in order after it; the first occurrence where all fit wins. A piece must start and end on a word boundary (neighbouring character is not `\p{L}`, `\p{M}` or `\p{N}`). The text **between** pieces may not contain `.`, `!`, `?`, `…` or a newline (look only at the gaps: a piece itself may contain `?`). Match exactly first; if the item isn't found, retry with `toLocaleLowerCase` in the text's language, only when lowercasing keeps the text's length. If the winning ranges overlap an already kept item, drop the item. A repeated id keeps only its first entry. Results are sorted by first `start`.

- [ ] **Step 1: Failing tests** for `locateUsedItems`, one `it` each:

| Text | Used | Expect |
|---|---|---|
| `Marta pidió la cuenta.` | `a: ["pidió la cuenta"]` | one range covering `pidió la cuenta` |
| `Er ruft seine Mutter an.` (DE) | `a: ["ruft","an"]` | two ranges, slices equal `ruft`, `an` |
| `Er ruft sie. Sie kommt an.` (DE) | `a: ["ruft","an"]` | `[]` (crosses a sentence) |
| `La mesa es amplia.` | `a: ["es","mesa"]` | `[]` (wrong order) |
| `Comer en casa.` | `a: ["come"]` | `[]` (inside a word) |
| `Sol y sol y sol` | `a: ["sol"]` | first `sol` by exact case, start 6 |
| `Por si fuera poco, llovió.` | `a: ["por si fuera poco"]` | start 0 (case fallback) |
| `Işık yandı.` (TR) | `a: ["ışık"]` | start 0 |
| `Pidió la cuenta.` | `a: ["Pidió la cuenta"], b: ["cuenta"]` | only `a` |
| `¿En qué consiste el plato?` | `a: ["¿En qué consiste"]` | range includes `¿` |
| any | `a: ["no está"]`, not in text | `[]` |

- [ ] **Step 2: Failing tests** for the level check: an A1 Spanish text made `tooHard` by rare words is not `tooHard` when those words' ranges are passed in `excludeRanges`; `contentWordCount` falls by the excluded words; omitting the argument gives the same result as today.
- [ ] **Step 3:** Run `pnpm --filter @language-drill/ai test topic-reading-ranges reading-level-check` → FAIL.
- [ ] **Step 4:** Implement. In `scoreTextLevel`, accumulate offsets from `token.raw.length` and skip tokens overlapping an excluded range.
- [ ] **Step 5:** Same command → PASS. Commit `Locate topic items in a generated text`.

### Task 3: Write a topic text

**Files:**
- Create: `packages/ai/src/topic-reading-generate.ts`, `packages/ai/src/topic-reading-generate.test.ts`
- Modify: `packages/ai/src/index.ts`

**Interfaces:**
- Consumes: Task 2; `buildReadingGenerationSystemPrompt`, `READING_GENERATION_MODEL`, `READING_GENERATION_TEMPERATURE`; `shapeToolRequest`/`applyShaped` from `model-request.ts` with `strict: true` (see `evaluate.ts:470`).
- Produces:
```ts
export type TopicReadingItem = { id: string; displayForm: string; gloss: string; variants: string[]; avoid: string[] };
export type GenerateTopicReadingInput = {
  language: LearningLanguage; cefr: CefrLevel; length: ReadingTextLength;
  topicName: string; topicDescription: string;
  items: TopicReadingItem[]; // priority order, already cut to the offered count
  aim: number };
export type GenerateTopicReadingResult = {
  title: string; text: string; category: ReadingCategory;
  located: LocatedItem[]; // ids are the caller's TopicReadingItem ids
  difficultyScore: number; runsHard: boolean; attempts: 1 | 2 };
export class NoTopicItemsUsedError extends Error {}
export const TOPIC_READING_MAX_TOKENS = 3000;
export const TOPIC_READING_BUDGET_MS = 24_000;
export function buildTopicReadingUserPrompt(input: GenerateTopicReadingInput, retry?: { tooHard: boolean; tooFewItems: boolean; tooLong: boolean }): string
export function generateTopicReadingText(client: Anthropic, input: GenerateTopicReadingInput, opts?: { budgetMs?: number; now?: () => number }): Promise<GenerateTopicReadingResult>
```

Tool `submit_topic_reading_text`: `title`, `text`, `category` (enum of `ReadingCategory` values), `used: [{ id, pieces: string[] }]`, all required, `additionalProperties: false`. In the prompt and tool, items have short ids `i1`, `i2`, …; map back before returning and ignore unknown ones. Accept `used` as a JSON-encoded string too (this has happened elsewhere); an unparseable one is treated as empty.

User prompt must state: language, level, topic name and description, the word window from `READING_LENGTH_WORD_TARGETS`, "stay under 1900 characters"; the item list with form, meaning, variants and "never write: …" for `avoid`; aim for `aim` items, preferring earlier ones; inflect freely; leave an item out rather than force it; don't explain, translate or list items; choose the form (story, dialogue, email, …) that suits the topic; in `used`, copy each item's words exactly as they appear in the text, as several pieces when other words come between them, and report an item only where it has the listed meaning. `retry` adds one line per true flag.

Draft handling: NFC-normalise the text first. A draft **fails** on an API error, no tool call, `stop_reason: "max_tokens"`, empty text, or text over `READ_TEXT_MAX_CHARS`. An OK draft **wants a retry** when it runs hard (scored with kept ranges excluded) or keeps fewer than half of `min(aim, items.length)`. Run the second attempt only if the time left is at least the first attempt's duration; every call gets an abort signal that fires when the budget ends. Choose among OK drafts: more kept items wins, unless that one runs hard and the other does not; ties go to the second. A failed second attempt falls back to the first. No OK draft → throw the last error. Chosen draft keeps nothing → `NoTopicItemsUsedError`.

- [ ] **Step 1: Failing tests** (mock client as in `reading-generate.test.ts`; fake `now`):
  - returns text, category and located items under the caller's ids after one call
  - ignores a `used` id that was not offered, and a piece absent from the text
  - parses `used` sent as a JSON string
  - 2 of 6 kept, then 4 of 6 → two calls, second returned, `attempts: 2`
  - 2 of 6 kept, then 1 of 6 → first returned
  - exactly 3 of 6 kept → one call
  - topic with 4 items and aim 6: 2 kept → one call
  - rare topic words alone do not cause a retry or `runsHard`
  - more items but runs hard vs fewer and not hard → the not-hard draft
  - first call takes 13s of the 24s budget and wants a retry → one call
  - `max_tokens` stop, then a good draft → second returned; text of 2001 characters, then good → second returned
  - good-but-sparse first, second call rejects → first returned
  - both fail → rejects; nothing kept twice → `NoTopicItemsUsedError`
  - prompt contains the topic name, word window, every display form and `avoid` entry, and no UUID
- [ ] **Step 2:** Run `pnpm --filter @language-drill/ai test topic-reading-generate` → FAIL.
- [ ] **Step 3:** Implement and export from `index.ts`.
- [ ] **Step 4:** Same command, then `pnpm --filter @language-drill/ai typecheck` → PASS. Commit `Generate reading texts from topic items`.

### Task 4: API

**Files:**
- Create: `infra/lambda/src/lib/vocab-word-stats.ts`, `infra/lambda/src/lib/topic-reading.ts`, `infra/lambda/src/lib/topic-reading.test.ts`
- Modify: `infra/lambda/src/routes/vocab.ts` (import the moved `loadWordStats`), `infra/lambda/src/routes/read.ts`, `packages/api-client/src/schemas/read.ts`, `packages/api-client/src/hooks/useReadEntryMutations.ts`
- Test: `infra/lambda/src/routes/read.generate.test.ts`, `read.test.ts`, api-client's read schema and hook tests

**Interfaces:**
- Consumes: Tasks 1 and 3; `loadPhraseStats`/`derivePhraseState`, `deriveWordCoverage`/`pickWordStat`, `listedPhraseTargetFilter`, `getGrammarPoint`.
- Produces:
```ts
// lib/topic-reading.ts
export type TopicCandidate = { id: string; displayForm: string; gloss: string; variants: string[]; avoid: string[]; exampleSentence: string; state: CoverageState; timesRead: number };
export function rankTopicCandidates(c: readonly TopicCandidate[], random?: () => number): TopicCandidate[]
export function loadTopicCandidates(userId: string, point: GrammarPoint /* kind vocab|phrases */): Promise<TopicCandidate[]>
export function recordTopicReads(userId: string, targetIds: readonly string[]): Promise<void>
// api-client
GenerateTopicReadingTextRequestSchema // { language, length, umbrellaKey }
GenerateReadingTextRequest            // union: prompt request | topic request
GenerateReadingTextResponseSchema     // adds category?: ReadingCategory, topic?: ReadingTopic
ReadEntryMetaSchema                   // adds topic: ReadingTopicSchema.nullable().optional()
```

- [ ] **Step 1: Failing tests, `rankTopicCandidates`:** unmet `untested`/`not-yet` before everything; a weak item never goes in group 1; in group 2, read once + unpractised precedes read twice + weak, and weak precedes unpractised at equal readings; strong always last, fewest readings first; a different `random` changes the order only within ties; input is not mutated.
- [ ] **Step 2: Failing route tests, topic body:**
  - 200 with `cefr` from the topic, `category`, `fromCache: false`, and `topic.items` carrying form, gloss, variants, example and ranges
  - `generateTopicReadingText` gets `items` cut to the offered count and `aim` from the constants
  - no select, insert or update on `generatedReadingTexts`; one `text_generation` usage row with metadata `{ language, cefr, length, umbrellaKey }`; reads upserted for kept ids only, adding 1 on conflict
  - unknown key, `grammar` point, language mismatch → 400 `VALIDATION_ERROR`; no approved items → 404 `NOT_FOUND`; both without an AI call
  - brake → 503; cap reached → 429; generator throws (including `NoTopicItemsUsedError`) → 502, nothing metered or recorded
  - a failure in `recordTopicReads` is logged and still returns 200 (it only affects rotation)
  - all existing free-prompt tests stay green untouched, apart from extending the module mocks
- [ ] **Step 3: Failing entry tests:** POST stores `topic`; POST with a range past the end of the text → 400; POST without `topic` stores null; GET by id returns `topic`, null for old rows. The list response does not include `topic`.
- [ ] **Step 4: Failing api-client tests:** response parses without `category`/`topic`; after a save, the cached `['readEntry', id]` holds `kind`, `category`, `cefr`, `length`, `prompt` and `topic` from the request.
- [ ] **Step 5:** Run the lambda and api-client test files → FAIL.
- [ ] **Step 6:** Implement. A body with `umbrellaKey` takes the topic path; extract the brake + cap + key checks from the existing handler into one helper used by both. `loadTopicCandidates` uses status `approved` for vocab and `listedPhraseTargetFilter()` for phrases, left-joining the user's reads. Upsert with `times_read = user_vocab_target_reads.times_read + 1` and `last_read_at = now()`.
- [ ] **Step 7:** Run `pnpm --filter @language-drill/lambda test` with `env -u DATABASE_URL`, api-client tests, and both typechecks → PASS. Commit `Serve reading texts built from a vocabulary or phrase topic`.

### Task 5: Sample run on real lists

A gate before the web work: the prompt and item numbers may change here.

**Files:**
- Create: `packages/ai/scripts/sample-topic-reading.ts`; script `"sample:topic-reading"` in `packages/ai/package.json`
- Modify if needed: prompt in `topic-reading-generate.ts`, `READING_TOPIC_ITEM_COUNTS`

**Interfaces — Consumes:** `generateTopicReadingText`. Input `--file <abs path>`: `[{ umbrellaKey, language, cefr, length, name, description, items: TopicReadingItem[] }]`; `--out <abs path>`; `--max-cost-usd` (default 1). It never touches a database.

- [ ] **Step 1:** Write the script. Per text it prints and writes JSON: aim, kept, attempts, seconds, `runsHard`, cost, characters, and the passage with kept items in `[brackets]`; then totals.
- [ ] **Step 2:** Export lists from prod with the Neon MCP, `SELECT` only (project `twilight-smoke-01114337`, branch `br-green-waterfall-ancrvpr5`), into the session scratchpad. 24 cells: every language × A1/A2/B1/B2 × two vocab topics, with three of the ES B1 ones replaced by `es-b1-phrases-restaurant-cafe`, `-storytelling`, `-opinions-discussion`; include `es-b1-vocab-connectors` and `es-b1-vocab-prepositional-verbs`; spread lengths evenly. Never fetch the prod `DATABASE_URL`.
- [ ] **Step 3:** Run it. Targets: median kept ≥ 70% of aim; no failures; slowest total < 24s; runs-hard ≤ 10%.
- [ ] **Step 4:** Read every passage. List each wrong mark (the marked words are not the listed item or meaning) and each forced sentence. Target: ≤ 2 wrong marks in total. Adjust the prompt and re-run the failing cells until met; stop and report at $2 total.
- [ ] **Step 5:** Save passages and figures to `docs/analysis/topic-reading-sample-2026-12-13.md`, re-run Task 3 tests, commit `Check topic reading on real lists`, and **show the passages to Nikolai before Task 9**.

### Task 6: Composer — pick a topic

**Files:**
- Create: `apps/web/app/(dashboard)/read/_components/topic-picker.tsx`, `__tests__/topic-picker.test.tsx`
- Create: `apps/web/components/read-topic-button.tsx` and test
- Modify: `read/_components/generate-view.tsx`, `level-ladder.tsx`, `generating-view.tsx`, `read/_state/read-page-reducer.ts`, `read/page.tsx`, `packages/api-client/src/hooks/useVocabTopics.ts`, `usePhraseTopics.ts`, `vocab/[umbrellaKey]/page.tsx`, `phrases/[umbrellaKey]/page.tsx`
- Test: the existing test file of each

**Interfaces — Produces:**
```ts
// reducer
type ReadingTopicChoice = { umbrellaKey: string; name: string; kind: 'vocab' | 'phrases'; cefr: CefrLevel };
generate: { ...; source: 'prompt' | 'topic'; topicChoice: ReadingTopicChoice | null }
provenance: { ...; topic: ReadingTopic | null } | null
| { type: 'GENERATE_SOURCE'; source: 'prompt' | 'topic' }
| { type: 'GENERATE_TOPIC_CHOICE'; choice: ReadingTopicChoice | null } // also sets generate.cefr from the choice
// components
TopicPicker: { level: CefrLevel; phraseTopics; vocabTopics: ReadingTopicChoice[]; selectedKey: string | null; onPick; status: 'loading' | 'error' | 'ready'; onRetry; disabled }
LevelLadder: adds optional `levels?: readonly CefrLevel[]` (default all)
ReadTopicButton: { umbrellaKey: string } // secondary Button, "Read a text with these" → /read?topic=<encoded key>
useVocabTopics / usePhraseTopics: add optional `enabled?: boolean` (default true)
```

- [ ] **Step 1: Failing reducer tests:** choosing a topic sets `cefr`; changing `cefr` to another level clears `topicChoice`; changing `language` clears it; switching to `topic` with `cefr` C1/C2 sets B2, and switching back to `prompt` keeps the typed prompt; `PASTE_RESET` sets `provenance` to null.
- [ ] **Step 2: Failing component tests:**
  - composer opens on "my own idea" and renders today's form unchanged
  - "a topic" shows PHRASES and VOCABULARY groups for the level only; an empty group is absent; levels offered are A1–B2
  - Generate is disabled until a topic is picked; summary reads `you'll get a medium (~160 word) text at B1 in español using about 9 phrases from “At a restaurant”.` ("words" for vocab)
  - list error shows "couldn't load topics" and "try again", and "my own idea" still generates
- [ ] **Step 3: Failing page tests:**
  - generating from a topic sends exactly `{ language, length, umbrellaKey }`, then provenance holds `topic`, `category` and cefr from the response and `prompt` = topic name
  - `/read?topic=<key>` with saved entries present opens the composer on that topic and level, not the latest entry; nothing is generated; the URL becomes `/read`
  - an unknown key opens "a topic" with nothing selected
  - changing the active language while a topic is selected clears it and disables Generate
  - after a topic text, pasting and saving a text sends `kind: 'pasted'` and no topic
  - topic pages render the button with the encoded key, also when nothing is drillable
- [ ] **Step 4:** Run `pnpm --filter @language-drill/web test read vocab phrases` → FAIL.
- [ ] **Step 5:** Implement. Fetch the two lists only while the composer shows "a topic" or a `?topic=` is pending. Put `useSearchParams` under `Suspense` as in `drill/page.tsx:551`. Apply `?topic=` once: mark `autoResolvedLangRef` as resolved so the latest entry doesn't open, resolve the key when both lists have loaded, then `router.replace('/read')`. Extend `provenanceMeta()` with `topic`. The button goes beside "Drill this topic" on both topic pages.
- [ ] **Step 6:** Same command plus web typecheck and lint → PASS. Commit `Choose a vocabulary or phrase topic for a generated text`.

### Task 7: Reader — marks, meaning card, "in this text"

**Files:**
- Create: `read/_lib/topic-marks.ts`, `read/_components/topic-item-card.tsx`, `topic-items-panel.tsx`, and a test for each
- Modify: `read/_components/annotated-text.tsx`, `word-flag-styles.module.css`, `annotated-view.tsx`, `provenance-header.tsx`, `adjust-bar.tsx`, `read/page.tsx`, and their tests

**Interfaces:**
- Consumes: `ReadingTopic` (Task 1), provenance `topic` (Task 6).
- Produces:
```ts
export function markTokens(tokens: readonly { start: number; end: number }[], items: readonly ReadingTopicItem[]): (number | null)[] // item index per token, word or separator
// AnnotatedText: topicItems?: ReadingTopicItem[]; activeTopicItem?: number | null; onTopicItemTap?: (itemIndex: number, span: SpanSelection) => void
// AnnotatedView: topic?: ReadingTopic | null
TopicItemCard: { item; topicName; onLookCloser: () => void; onClose: () => void }
TopicItemsPanel: { topic; activeItem: number | null; onPick: (itemIndex: number) => void }
AdjustBar: adds `variant?: 'prompt' | 'topic'`; ProvenanceHeader: adds `topicName?: string`
```
Reader `topic` source: for an opened entry, `entryQuery.data.topic`; for an unsaved text, `state.provenance?.topic`. Never mix them, or marks land on the wrong text. Ignore a topic for which `readingTopicFitsText` is false.

- [ ] **Step 1: Failing `markTokens` tests:** contiguous, split and adjacent items; *o sea* covers the `o` and the space; `¿En qué consiste` covers `¿`; separators outside ranges are null.
- [ ] **Step 2: Failing component tests:**
  - marked words carry the topic class in both intensities; a flagged word inside an item shows the topic mark, not the flag style; all pieces of the active item are highlighted
  - tapping a marked word opens the card with form, gloss, variants and example, and calls neither `onWordClick` nor `onSpanSelect`; "look closer" closes it and then does exactly what a tap does today for that word (both callbacks when flagged)
  - tapping an unmarked word closes the card and behaves as today; dragging across marked words still selects a phrase; Escape and an outside click close the card
  - on mobile the card opens in a bottom sheet
  - the panel shows "IN THIS TEXT (n)" and the English meanings only, in text order; picking one scrolls its first word into view and highlights the item; it links to `/phrases/<key>` or `/vocab/<key>` by `kind`
  - the panel shows even when no word is flagged; above the word bank on desktop, below the text on mobile
  - header reads `from “At a restaurant”`; the topic adjust bar has only "longer" and "another text"; no easier/harder
  - no `topic` → today's reader, unchanged
- [ ] **Step 3: Failing page tests:** "longer" and "another text" send the same `umbrellaKey` with the next or the same length, and replace text and marks together; reopening a saved entry restores marks, panel, header and adjust bar; saving keeps them; an entry without `topic` after a topic text shows none.
- [ ] **Step 4:** Run `pnpm --filter @language-drill/web test read` → FAIL.
- [ ] **Step 5:** Implement. Put the mark class on separators inside a range too, including punctuation glued to the previous word. The mark uses existing tokens and an underline shape or background that differs from both flag styles, not colour alone. `handleAdjust` takes the topic path when provenance has a topic.
- [ ] **Step 6:** Same command, web typecheck and lint → PASS. Commit `Mark topic items in the reader with their meanings`.

### Task 8: See it working

**Files:** Modify `docs/codebase-tour.md` (reading generation section); screenshots go to `apps/web/e2e/.shots/` (not committed).

- [ ] **Step 1:** Create a throwaway Neon branch from production (check the 10-branch cap first), apply the migration with its URL passed inline, and run the API against it. Keep real user data read-only; use `dev_user_001`.
- [ ] **Step 2:** With `pnpm dev`, go through: phrase topic page → button → generate → tap an item → look closer → save → another text → history → reopen; then one DE or TR vocab topic. Confirm in the throwaway database that `user_vocab_target_reads` has only the kept items and the second text favours different ones.
- [ ] **Step 3:** Screenshot composer, reader with card open, and reopened entry at desktop and phone widths with `pnpm --filter @language-drill/web shoot`; fix what looks wrong.
- [ ] **Step 4:** Delete the throwaway branch that Step 1 created. Update the docs. Commit `Document topic reading`.

### Task 9: Ready to merge

- [ ] **Step 1:** `pnpm lint`, `pnpm typecheck`, `pnpm test` from the root (package by package if the full test run is killed) → zero failures.
- [ ] **Step 2:** Confirm Nikolai has read the Task 5 passages.
- [ ] **Step 3:** Ask Nikolai before pushing and opening the PR. Ending: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. After merge, generate one text in production and check it.
