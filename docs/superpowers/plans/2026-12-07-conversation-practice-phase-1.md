# Conversation Practice — Phase 1 (Text Prototype) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A learner picks one of 8 Spanish scenarios, reads a brief, holds a goal-driven typed conversation with an in-character interlocutor whose replies are voiced by Polly, can open a 4-level hint ladder, and gets one end-of-dialog debrief.

**Architecture:** Scenarios are typed TS modules in `@language-drill/shared`. Two new tables hold sessions and turns. Three new tool-forced Claude surfaces in `@language-drill/ai` (interlocutor, hint ladder, debrief) go through `shapeToolRequest` + the Langfuse prompt registry. A new Hono router `routes/conversations.ts` holds no conversation state between requests: every turn re-sends the stored transcript. Audio reuses the content-addressed `resolvePhraseAudio` path, and its text is always derived server-side. Web gets `/conversation` (list) and `/conversation/[sessionId]` (brief → dialog → debrief).

**Tech Stack:** Hono on Lambda, Drizzle/Neon, Anthropic tool use, Langfuse, AWS Polly + S3, Zod + TanStack Query, Next.js App Router, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-conversation-practice-design.md`

## Global Constraints

- Work in `.claude/worktrees/conversation-practice/` (branch `feat/conversation-practice`, from `origin/main` 14ae1ccf). Copy the repo-root `.env` in; run `pnpm install && pnpm build` before the first test run (stale `dist/` breaks cross-package tests). The first commit is the spec + this plan.
- Spanish only: every scenario has `language: Language.ES`. The scenario list endpoint returns `[]` for any other language. No 4xx.
- Typed input only in Phase 1. `inputMode` is always `'text'`; no `MediaRecorder`, no Transcribe, no S3 upload of learner audio.
- Models: interlocutor `claude-haiku-5-5` (`CONVERSATION_INTERLOCUTOR_MODEL`), hint ladder `claude-haiku-5-5`, debrief `claude-sonnet-5-5`. All three build requests via `shapeToolRequest`, `thinking: "off"`. Sonnet 5.5 is a `tool_choice: auto` family, so the debrief retries once on `NoToolCallError`.
- Prompt versions: `conversation-interlocutor@2026-12-07`, `conversation-hints@2026-12-07`, `conversation-debrief@2026-12-07`. Langfuse names: `conversation-interlocutor-system-prompt`, `conversation-hints-system-prompt`, `conversation-debrief-system-prompt`. Each gets a `PROMPTS` manifest entry in `packages/ai/scripts/bootstrap-prompts.ts`, or it stays fallback-only forever.
- Hidden content never reaches the client: `variant.interlocutorFacts` and `goal.doneWhenEn` appear in no API response.
- Metering:
  - `conversation` bucket, **5/day free, 50 boosted** (`BOOST_MULTIPLIER` = 10), charged once per `POST /conversations`.
  - Hints charge `writing_helper`, at most once per learner turn (hint generation is idempotent per turn).
  - Audio charges `phrase_tts` on a true cache miss only.
  - `checkGlobalCapacity` runs on start, turn, hints and end; it does not run on audio.
- `maxLearnerTurns` defaults to 12. The server enforces the cap. The model's `shouldEnd` is advisory.
- Learner turn text: trimmed, 1–500 characters.
- Debrief: at most 3 issues; `kind` ∈ `breakdown | recurring | slip`; at most 1 natural tip.
- No mastery writes, no `error_observations` rows (Phase 3).
- After merge: run `push-prompts` for prod **and** dev (CLAUDE.md "Prompt Editing").
- Pre-push: `pnpm lint && pnpm typecheck && pnpm test` from the repo root, zero failures.

## Review Focus

1. **Two sends of the same turn at once** (double-click, two tabs): exactly one learner+interlocutor pair is stored and the other request gets `409 TURN_CONFLICT`. There are never two rows with the same `idx`. → Task 6 test `concurrent turn insert conflict → 409`.
2. **Hidden scenario facts leaking** through `GET /conversations/:id` or the scenario list: no `interlocutorFacts` string and no `doneWhenEn` string appears in any response body. → Task 6 test `session view never contains hidden facts`.
3. **The model reports a goal id that doesn't exist, "un-completes" a goal, or never says `shouldEnd`:** unknown ids are dropped, goals only ever go from not-done to done, and the session reports `shouldEnd: true` once the learner reaches `maxLearnerTurns`, whatever the model says. → Task 3 test `parseInterlocutorReply drops unknown goal ids`; Task 6 tests `goals are monotonic` and `turn cap forces shouldEnd`.
4. **`/end` pressed twice, or the page reloads during the debrief:** a single debrief call; the second request returns the stored debrief. A session with zero learner turns ends as `abandoned` with `debrief: null` and no Claude call. → Task 7 tests `end is idempotent` and `end with no learner turns → abandoned`.
5. **The browser blocks autoplay of the interlocutor's reply audio** (no prior gesture, iOS Safari): the reply text and a visible play button stay usable, and no error banner appears. → Task 10 test `autoplay rejection leaves a play button`.

---

### Task 1: Scenario model and the 8 Spanish scenarios

**Files:**
- Create: `packages/shared/src/conversation-scenarios/types.ts`, `.../index.ts`, `.../es/*.ts` (one file per scenario)
- Create: `packages/shared/src/conversation-scenarios/index.test.ts`
- Modify: `packages/shared/src/index.ts` (re-export)
- Modify: `packages/db/src/curriculum/curriculum.test.ts` (curriculum-key check)
- Modify: `docs/superpowers/specs/2026-12-07-conversation-practice-design.md`: add `meta jsonb` to `conversation_turns` (see Task 2) and add `pending_hints` to sessions.

**Interfaces:**
- Produces: `ConversationScenario` (exactly the spec's interface; `language: Language`, `cefr: CefrLevel`), `CONVERSATION_SCENARIOS: readonly ConversationScenario[]`, `getConversationScenario(key: string): ConversationScenario | undefined`, `scenariosFor(language: Language): ConversationScenario[]`, `pickVariant(variantIds: string[], recentNewestFirst: string[]): string`.

- [ ] **Step 1: Write failing tests** in `index.test.ts`:
  - `has 8 ES scenarios: A2×2, B1×4, B2×2`
  - `keys are unique and match ^es-(a2|b1|b2)-[a-z-]+$`
  - `every scenario has 2–3 goals, ≥3 variants, 6–8 warmupVocab, maxLearnerTurns ≤ 12`
  - `goal ids are unique within a scenario; variant ids are unique within a scenario`
  - `every variant has ≥2 learnerFactsEn and ≥3 interlocutorFacts`
  - `exactly one scenario is a role reversal`: the `es-b2-give-directions` scenario has `opener: 'interlocutor'`, and its interlocutor plays the lost tourist
  - `B2 scenarios define complicationEn; A2/B1 do not`
  - `pickVariant returns the first variant not in recent`: `pickVariant(['a','b','c'], ['a']) === 'b'`
  - `pickVariant falls back to the least-recently-used`: `pickVariant(['a','b','c'], ['c','a','b']) === 'b'`
  - `pickVariant with no history returns the first`: `pickVariant(['a','b'], []) === 'a'`
- [ ] **Step 2: Run** `pnpm --filter @language-drill/shared test -- conversation-scenarios`. Expect FAIL (module missing).
- [ ] **Step 3: Implement** the types, the helpers, and the 8 scenarios from the spec's "v1 set" table:
  - Keys: `es-a2-cafe-order`, `es-a2-train-ticket`, `es-b1-pharmacy`, `es-b1-directions`, `es-b1-return-item`, `es-b1-book-table`, `es-b2-landlord-repair`, `es-b2-give-directions`.
  - Content: titles in Spanish; persona facts, goals and settings in English; Peninsular Spanish.
  - Register: `usted` for the pharmacist and the landlord, `tú` for the café, the tourist and the directions stranger.
  - Facts: `interlocutorFacts` must hold the information each goal needs, e.g. dosage "cada 8 horas", the prescription answer, the platform number.
  - `targetGrammarPoints`: real keys from `packages/db/src/curriculum/es.ts`, chosen for what the scenario forces (for example the B1 table booking uses a polite conditional point).
- [ ] **Step 4: Add** `every conversation scenario grammar point exists` to `curriculum.test.ts`: for each scenario and key, `getGrammarPoint(key)` is defined.
- [ ] **Step 5: Run** the shared tests and `pnpm --filter @language-drill/db test -- curriculum`. Expect PASS.
- [ ] **Step 6: Commit** `feat(shared): conversation scenario model and 8 Spanish scenarios` (also commit the spec + plan in this first commit if they are not committed yet).

### Task 2: Database tables

**Files:**
- Create: `packages/db/src/schema/conversations.ts`
- Modify: `packages/db/src/schema/index.ts`
- Create: `packages/db/migrations/0046_*.sql` + meta (generated)

**Interfaces:**
- Produces: `conversationSessions` and `conversationTurns` Drizzle tables, with types `ConversationSession`, `ConversationTurn`.
- `conversation_sessions` (spec columns) plus `pending_hints jsonb null`, which holds `{ turnIdx: number; ladder: HintLadder }` for the learner turn not yet sent. Column names in snake_case; `goals_state jsonb not null default '{}'`; `hints_used int not null default 0`; `status text not null default 'active'`.
- `conversation_turns` (spec columns, minus `asr_confidence`/`audio_key`, which arrive in Phase 2) plus `meta jsonb null`, which holds `{ clarification: boolean; goalsCompleted: string[] }` on interlocutor turns. `unique(session_id, idx)` named `conversation_turns_session_idx_unique`. `hints jsonb null` holds `{ ladder: HintLadder; level: 1|2|3|4; intentIndex: number | null }` on learner turns.
- Both tables cascade from `users` (sessions) and from sessions (turns).

- [ ] **Step 1:** Write the schema file and export it from `schema/index.ts`.
- [ ] **Step 2: Run** `pnpm --filter @language-drill/db db:generate`. Expect a new `0046_*.sql` containing two `CREATE TABLE` statements, the unique constraint, the `(user_id, language, started_at)` index and both FKs with `ON DELETE cascade`. Read the SQL.
- [ ] **Step 3: Run** `pnpm --filter @language-drill/db typecheck && pnpm --filter @language-drill/db test`. Expect PASS.
- [ ] **Step 4: Run** `pnpm db:migrate` (local `.env` points at the Neon **dev** branch). Expect the migration to apply.
- [ ] **Step 5: Commit** `feat(db): conversation sessions and turns`.

### Task 3: Interlocutor surface

**Files:**
- Create: `packages/ai/src/conversation-interlocutor-prompts.ts`, `packages/ai/src/conversation-interlocutor.ts`
- Test: `packages/ai/src/conversation-interlocutor.test.ts`
- Modify: `packages/ai/src/index.ts`; `packages/ai/src/observability.ts` (`LlmFeature` += `"conversation-interlocutor" | "conversation-hints" | "conversation-debrief"`, plus `TOOL_NAME_TO_FEATURE` entries for all three tool names, which Tasks 4–5 reuse); `packages/ai/src/observability.test.ts` (tool-name cross-check); `packages/ai/scripts/bootstrap-prompts.ts` (manifest entry)

**Interfaces:**
- Consumes: `ConversationScenario` (Task 1).
- Produces:
  - `CONVERSATION_INTERLOCUTOR_MODEL = "claude-haiku-5-5"`, `CONVERSATION_INTERLOCUTOR_PROMPT_VERSION`, `CONVERSATION_INTERLOCUTOR_TOOL_NAME = "conversation_reply"`
  - `type TranscriptTurn = { idx: number; role: 'learner' | 'interlocutor'; text: string }`
  - `type InterlocutorReply = { reply: string; goalsCompleted: string[]; clarification: boolean; shouldEnd: boolean }`
  - `parseInterlocutorReply(input: unknown, goalIds: string[]): InterlocutorReply`
  - `buildInterlocutorUserPrompt(args: { scenario; variantId; transcript: TranscriptTurn[]; goalsDone: string[]; learnerTurnsLeft: number }): string`
  - `generateInterlocutorReply(client: Anthropic, args: same as the builder, options?: { model?: string; signal?: AbortSignal }): Promise<{ result: InterlocutorReply; tokenUsage: ClaudeUsageBreakdown }>`, structured like `judgeFreeWritingDuplicate` in `free-writing-dedup.ts` (registry fetch → `shapeToolRequest` → `applyShaped` → `extractToolUse` → one retry on a parse failure)
  - Opening line: when `transcript` is empty, the same function produces the interlocutor's opener.

- [ ] **Step 1: Write failing tests:**
  - `parseInterlocutorReply drops unknown goal ids`: `goalsCompleted: ['g1','zz']` with ids `['g1','g2']` → `['g1']`
  - `parseInterlocutorReply dedupes goal ids`
  - `parseInterlocutorReply throws on empty reply` (whitespace-only → throw)
  - `parseInterlocutorReply coerces missing booleans to false`
  - `user prompt contains interlocutor facts, doneWhenEn, the transcript in order, and turns left`
  - `user prompt for an empty transcript asks for an opening line`
  - `user prompt includes complicationEn only once ≥3 learner turns exist` (B2)
  - `system prompt states the hard rules`: contains "at most 2 sentences", "never praise", "never teach", "never switch to English", "ask for clarification"
  - `manifest has conversation-interlocutor-system-prompt with the version constant` (in the existing bootstrap-prompts test)
- [ ] **Step 2: Run** `pnpm --filter @language-drill/ai test -- conversation-interlocutor`. Expect FAIL.
- [ ] **Step 3: Implement.**
  - The system prompt is generic and cached; the scenario, facts and transcript go in the user prompt.
  - It encodes every interlocutor rule from the spec's "LLM surfaces → Interlocutor" list, plus: speak only Spanish at the scenario's CEFR level; mention the learner's facts only if the learner said them; when every goal is done, close naturally (a goodbye) and set `shouldEnd`.
  - Tool schema: the four fields, all required. `MAX_TOKENS = 300`.
- [ ] **Step 4: Run** the ai tests. Expect PASS.
- [ ] **Step 5: Commit** `feat(ai): conversation interlocutor surface`.

### Task 4: Hint-ladder surface

**Files:**
- Create: `packages/ai/src/conversation-hints-prompts.ts`, `packages/ai/src/conversation-hints.ts`, test `conversation-hints.test.ts`
- Modify: `packages/ai/src/index.ts`, `bootstrap-prompts.ts`

**Interfaces:**
- Produces:
  - `type HintIntent = { en: string; vocab: Array<{ term: string; glossEn: string }>; frame: string; model: string }`
  - `type HintLadder = { intents: HintIntent[] }`
  - `parseHintLadder(input: unknown): HintLadder`
  - `generateHintLadder(client, args: { scenario; variantId; transcript: TranscriptTurn[]; goalsDone: string[] }): Promise<{ result: HintLadder; tokenUsage }>`
  - Constants `CONVERSATION_HINTS_MODEL`, `CONVERSATION_HINTS_PROMPT_VERSION`, `CONVERSATION_HINTS_TOOL_NAME = "conversation_hints"`
  - `HintIntent` / `HintLadder` (and Task 5's `DebriefIssue` / `DebriefAnalysis`) are **defined in** `packages/shared/src/conversation-scenarios/types.ts`. `ai` imports and re-exports them, and `db` / `lambda` / `api-client` import them from `shared`, so the jsonb columns and API shapes have one source.

- [ ] **Step 1: Write failing tests:**
  - `parseHintLadder keeps 2–4 intents, truncating extras`
  - `parseHintLadder drops an intent missing en/frame/model`
  - `parseHintLadder keeps at most 5 vocab per intent and drops vocab without a gloss`
  - `parseHintLadder throws when fewer than 2 valid intents remain`
  - `user prompt uses only the learner's facts, never interlocutorFacts`
  - `user prompt lists the unmet goals`
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
  - Prompt rules: intents are English, 3–8 words, and each one moves an unmet goal forward or answers the last interlocutor turn.
  - Each `frame` has 1–2 `___` gaps; the `model` is the full sentence, CEFR-graded; vocab entries are lemma or short-chunk Spanish with English glosses.
  - The `model` must only use facts from the learner's persona sheet.
  - `MAX_TOKENS = 800`.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(ai): conversation hint ladder surface`.

### Task 5: Debrief surface

**Files:**
- Create: `packages/ai/src/conversation-debrief-prompts.ts`, `packages/ai/src/conversation-debrief.ts`, test `conversation-debrief.test.ts`
- Modify: `packages/ai/src/index.ts`, `bootstrap-prompts.ts`

**Interfaces:**
- Produces:
  - `type DebriefIssue = { kind: 'breakdown' | 'recurring' | 'slip'; turnIdxs: number[]; learnerText: string; better: string; explanationEn: string; grammarPointKey: string | null }`
  - `type DebriefAnalysis = { issues: DebriefIssue[]; naturalTip: { turnIdx: number; learnerText: string; better: string } | null }`
  - `parseDebriefAnalysis(input: unknown, learnerTurnIdxs: number[]): DebriefAnalysis`
  - `generateDebriefAnalysis(client, args: { scenario; transcript: (TranscriptTurn & { clarification?: boolean })[]; grammarPointHints: Array<{ key: string; name: string }> }): Promise<{ result: DebriefAnalysis; tokenUsage }>`
  - Constants `CONVERSATION_DEBRIEF_MODEL = "claude-sonnet-5-5"`, `..._PROMPT_VERSION`, `..._TOOL_NAME = "conversation_debrief"`
  - The caller (Task 7) passes `grammarPointHints` (the scenario's `targetGrammarPoints` plus every ES point at or below the scenario's CEFR level, keys + names only) and validates the returned keys against the curriculum. `ai` stays free of `db`.

- [ ] **Step 1: Write failing tests:**
  - `parse sorts issues breakdown > recurring > slip and keeps 3`
  - `parse drops turnIdxs that are not learner turns, and drops an issue left with none`
  - `parse drops an issue whose better equals learnerText`
  - `parse keeps null naturalTip; drops a tip on a non-learner turn`
  - `parse rejects unknown kind` (the issue is dropped, nothing thrown)
  - `user prompt marks interlocutor clarification turns`
  - `retries once on NoToolCallError then throws` (mock client returns a text-only message twice)
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
  - The prompt encodes the spec's debrief rules: rank by impact; `breakdown` = an issue in the learner turn right before a clarification turn, or one that blocked a goal; merge repeats into one `recurring`; never flag a correct register or dialect variant; `explanationEn` is one sentence; `better` stays as close to the learner's wording as possible.
  - `MAX_TOKENS = 1500`.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Run** `pnpm verify:model-requests --surfaces` after adding the three new tools to its surface list (`packages/ai/scripts/verify-model-requests.ts`). Expect PASS for all of them (a few cents).
- [ ] **Step 6: Commit** `feat(ai): conversation debrief surface`.

### Task 6: API — bucket, scenario list, start, view, turns

**Files:**
- Create: `infra/lambda/src/routes/conversations.ts`, `infra/lambda/src/routes/conversations.test.ts`
- Create: `infra/lambda/src/lib/conversation-view.ts` (pure mappers), tested inside `conversations.test.ts`
- Modify: `infra/lambda/src/index.ts` (mount), `infra/lambda/src/usage/limits.ts` (+ `conversation: 5`), and every other place that lists the buckets. Grep for `translation_word_hint` across `infra/lambda`, `packages/api-client` and `apps/web` (GET `/me` limits, its Zod schema, settings UI) and add `conversation` alongside it.
- Modify: `infra/lambda/src/dev.ts` only if routes are mounted there separately.

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces these responses (Task 8 mirrors them in Zod):
  - `GET /conversations/scenarios?language=ES` → `{ scenarios: Array<{ key; title; settingEn; cefr; goalCount; lastResult: { goalsDone: number; goalCount: number; endedAt: string } | null }> }`
  - `POST /conversations` `{ scenarioKey }` → `201 SessionView`. Errors: unknown key `404 SCENARIO_NOT_FOUND`, over the cap `429 RATE_LIMIT_EXCEEDED`, capacity `503 GLOBAL_CAPACITY`, no key `502 AI_UNAVAILABLE`.
  - `GET /conversations/:id` → `SessionView`. A non-uuid, unknown or another user's id all collapse to `404 SESSION_NOT_FOUND`.
  - `POST /conversations/:id/turns` `{ text: string; hint?: { level: 1|2|3|4; intentIndex: number | null } }` → `{ turns: TurnView[]; goalsState; shouldEnd: boolean; learnerTurnsLeft: number }`
  - `type SessionView = { id; status; scenario: { key; title; settingEn; learnerRoleEn; cefr; interlocutorName; interlocutorRoleEn; goals: Array<{ id; descriptionEn }>; warmupVocab }; learnerFactsEn: string[]; goalsState: Record<string, { done: boolean; turnIdx: number | null }>; turns: TurnView[]; learnerTurnsLeft: number; debrief: Debrief | null }`
  - `type TurnView = { idx: number; role: 'learner' | 'interlocutor'; text: string }`
  - `toSessionView(session, turns, scenario): SessionView` in `conversation-view.ts`

- [ ] **Step 1: Write failing tests**, mocking db/Claude the way `exercises.writing-helper.test.ts` does:
  - `scenarios list returns ES scenarios with lastResult from the latest completed session`
  - `scenarios list for TR returns []`
  - `start meters one conversation event, picks a variant via pickVariant from recent sessions, stores the opener when opener=interlocutor`
  - `start over the daily cap → 429, no session row`
  - `session view never contains hidden facts`: `JSON.stringify(view)` contains none of the variant's `interlocutorFacts` and none of the `doneWhenEn` strings
  - `turn rejects empty and >500-char text → 400 INVALID_TURN`
  - `turn on a completed session → 409 SESSION_CLOSED`
  - `turn stores learner + interlocutor rows in ONE insert, with idx n and n+1`
  - `concurrent turn insert conflict → 409 TURN_CONFLICT` (mock insert throws the unique-violation error, code `23505`)
  - `goals are monotonic`: a done goal stays done when a later reply omits it; `turnIdx` keeps its first value
  - `turn cap forces shouldEnd`: on the 12th learner turn the response has `shouldEnd: true` and `learnerTurnsLeft: 0` even when the model returned `false`; a 13th turn → `409 TURN_LIMIT`
  - `turn copies pending_hints into the learner turn's hints with the reported level, clears pending_hints, increments hints_used`
  - `Claude failure → 502 AI_UNAVAILABLE and nothing inserted`
- [ ] **Step 2: Run** `pnpm --filter @language-drill/lambda test -- conversations`. Expect FAIL.
- [ ] **Step 3: Implement** the router. Turn flow:
  1. Load the owned active session.
  2. Validate the text.
  3. Check the cap.
  4. `checkGlobalCapacity`.
  5. Call `generateInterlocutorReply` inside `withLlmTrace({ feature: 'conversation-interlocutor', … })`.
  6. One multi-row insert of both turns (catch `23505` → 409).
  7. Update `goals_state`, `hints_used` and `pending_hints`.
  8. Respond.
- [ ] **Step 4: Run.** Expect PASS. Then run `pnpm --filter @language-drill/lambda typecheck`.
- [ ] **Step 5: Commit** `feat(api): conversation sessions and turns`.

### Task 7: API — hints, end/debrief, audio

**Files:**
- Modify: `infra/lambda/src/routes/conversations.ts`, `conversations.test.ts`
- Create: `infra/lambda/src/lib/conversation-debrief-assembly.ts` (pure: outcome + looked-up words + curriculum-key validation), tested in `conversations.test.ts`

**Interfaces:**
- Consumes: Tasks 4–6; `resolvePhraseAudio` (`infra/lambda/src/lib/phrase-audio-service.ts`), which is reused unchanged. Pass `` `${sessionId}:${ref}` `` as its id argument and a `loadSpoken` closure that resolves the ref.
- Produces:
  - `POST /conversations/:id/hints` → `{ turnIdx: number; intents: HintIntent[] }`. Idempotent: if `pending_hints.turnIdx` equals the next learner idx, return it with no Claude call and no metering. Otherwise check the `writing_helper` cap, generate, store `pending_hints`, and meter one `writing_helper` event with `kind: 'conversation-hints'`.
  - `POST /conversations/:id/end` → `{ debrief: Debrief | null; status }`, where `type Debrief = { goals: Array<{ id; descriptionEn; done: boolean }>; learnerTurns: number; hintsUsed: number; issues: DebriefIssue[]; naturalTip: DebriefAnalysis['naturalTip']; lookedUpWords: Array<{ term; glossEn }> }`
  - `POST /conversations/:id/audio` `{ ref: string }` → `PhraseAudioResponse` (same shape as the drill phrase audio). Valid refs:
    - `turn:<idx>`: interlocutor turns only
    - `issue:<n>`: debrief `issues[n].better`
    - `tip`: `naturalTip.better`
    - `hint:<intentIndex>`: `pending_hints` model sentence
    - `vocab:<i>`: `warmupVocab[i].term`
  - Any other ref, or a ref pointing at a missing item → `404 AUDIO_NOT_AVAILABLE`.
  - `assembleDebrief(session, turns, scenario, analysis | null, isKnownPointKey: (k) => boolean): Debrief`

- [ ] **Step 1: Write failing tests:**
  - `hints twice for the same turn → one Claude call, one writing_helper event`
  - `hints over the writing_helper cap → 429`
  - `end is idempotent`: a second `/end` returns the stored debrief with no Claude call
  - `end with no learner turns → abandoned`: `status: 'abandoned'`, `debrief: null`, no Claude call
  - `end sets status completed, ended_at, stores the debrief`
  - `assembleDebrief nulls an unknown grammarPointKey`
  - `lookedUpWords = the vocab of the chosen intent on learner turns with level ≥ 2, deduped by term`; level-1-only turns contribute nothing; `intentIndex: null` contributes nothing
  - `audio ref turn:<idx> on a learner turn → 404`
  - `audio ref is resolved from stored data; the request body cannot supply text` (a body with an extra `text` field is ignored)
  - `audio cache hit → no synth, no phrase_tts event`
  - `debrief Claude failure → 502, session stays active, can retry`
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Use the curriculum's `getGrammarPoint` for `isKnownPointKey`. Build `grammarPointHints` as Task 5 describes.
- [ ] **Step 4: Run** the lambda tests. Expect PASS.
- [ ] **Step 5: Manual API smoke** with `pnpm dev:api` (dev DB, real Claude):
  1. Start `es-b1-pharmacy`.
  2. Send 3 turns.
  3. Request hints twice.
  4. End twice.
  5. Fetch `turn:1` audio.

  Confirm each response shape and that the second hints/end calls don't add `usage_events` rows (query the dev branch).
- [ ] **Step 6: Commit** `feat(api): conversation hints, debrief and audio`.

### Task 8: api-client schemas and hooks

**Files:**
- Create: `packages/api-client/src/schemas/conversation.ts`, `packages/api-client/src/hooks/useConversation.ts`, test `useConversation.test.ts`
- Modify: `packages/api-client/src/index.ts`

**Interfaces:**
- Consumes: the response shapes from Tasks 6–7.
- Produces:
  - Zod: `ScenarioListSchema`, `SessionViewSchema`, `TurnResponseSchema`, `HintsResponseSchema`, `EndResponseSchema`, `DebriefSchema`, and a reuse of `PhraseAudioResponseSchema`.
  - Hooks, each taking `{ fetchFn }` plus the listed args:
    - `useConversationScenarios({ language })`: query key `['conversation','scenarios',language]`
    - `useConversationSession({ sessionId })`: query key `['conversation','session',id]`
    - `useStartConversation()`: mutation `{ scenarioKey }` → `SessionView`; invalidates the scenarios key
    - `useSendTurn({ sessionId })`: mutation `{ text, hint? }`; on success appends the turns into the cached session view and updates `goalsState` / `learnerTurnsLeft`
    - `useConversationHints({ sessionId })`: mutation
    - `useEndConversation({ sessionId })`: mutation; writes `debrief` + `status` into the session cache and invalidates scenarios
    - `useConversationAudio({ sessionId })`: mutation `{ ref }`

- [ ] **Step 1: Write failing tests:** `SessionViewSchema parses a full fixture`; `DebriefSchema rejects an unknown issue kind`; `useSendTurn appends turns to the cached session`; `useEndConversation writes the debrief into the session cache`.
- [ ] **Step 2: Run** `pnpm --filter @language-drill/api-client test -- useConversation`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(api-client): conversation schemas and hooks`.

### Task 9: Web — nav entry and scenario list

**Files:**
- Modify: `apps/web/components/shell/nav-items.tsx` (+ `{ href: '/conversation', label: 'talk', icon: <TalkIcon /> }` after `read`), `apps/web/components/shell/nav-icons.tsx` (`TalkIcon`, a speech-bubble stroke icon in the existing style), `apps/web/components/shell/__tests__/nav-items.test.tsx`
- Create: `apps/web/app/(dashboard)/conversation/page.tsx`, `.../conversation/_components/scenario-list.tsx`, `.../conversation/__tests__/scenario-list.test.tsx`

**Interfaces:**
- Consumes: `useConversationScenarios`, `useStartConversation`, `useActiveLanguage`, and `createAuthenticatedFetch` (the same wiring as `read/page.tsx`).

- [ ] **Step 1: Write failing tests:** `groups scenarios by CEFR in A2, B1, B2 order`; `shows "last: 2/3 goals" when lastResult exists`; `start navigates to /conversation/<id>`; `non-ES language shows "Conversation practice is Spanish-only for now"`; `429 shows the daily-limit message`; the nav test expects `/conversation` between `/read` and `/review`.
- [ ] **Step 2: Run** `pnpm --filter @language-drill/web test -- scenario-list nav-items`. Expect FAIL.
- [ ] **Step 3: Implement** with existing UI primitives (`components/ui/*`) and type tokens. Each card shows the Spanish title, the English setting, the level and the goal count.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(web): conversation nav entry and scenario list`.

### Task 10: Web — session page (brief, dialog, debrief)

**Files:**
- Create under `apps/web/app/(dashboard)/conversation/[sessionId]/`: `page.tsx`, `_components/brief.tsx`, `_components/dialog.tsx`, `_components/hint-ladder.tsx`, `_components/goal-checklist.tsx`, `_components/debrief.tsx`, `_components/use-conversation-audio-player.ts`, plus tests in `__tests__/`

**Interfaces:**
- Consumes: Task 8 hooks; `AudioPlayer` (`apps/web/app/(dashboard)/drill/_components/audio-player.tsx`).
- The page state is derived, not stored: `debrief` or `status !== 'active'` → Debrief; otherwise a local `begun` flag → Dialog, else → Brief.

- [ ] **Step 1: Write failing tests:**
  - `brief shows setting, role, goals, learner facts, warm-up vocab; Begin moves to dialog`
  - `dialog plays the latest interlocutor turn on arrival`
  - `autoplay rejection leaves a play button`: mock `HTMLMediaElement.play` to reject with `NotAllowedError`; expect a play button and no alert role
  - `interlocutor text is blurred until tapped; learner text is not`
  - `send is disabled for empty input and while pending; Enter sends, Shift+Enter is a newline`
  - `goal checklist ticks a goal when goalsState marks it done`
  - `Stuck reveals levels 1→4 one per press and calls the hints mutation once`; choosing an intent at level 1 scopes levels 2–4 to it; the next send reports `{ level, intentIndex }`
  - `shouldEnd shows "Conversation finished — see your debrief" and calls end`
  - `End button calls end; debrief renders goals, issues (learnerText → better, explanation, play), tip, looked-up words`
  - `Replay starts the same scenarioKey and navigates to the new session`
  - `0 issues shows "No major issues — nice."`
- [ ] **Step 2: Run** `pnpm --filter @language-drill/web test -- conversation`. Expect FAIL.
- [ ] **Step 3: Implement.** Blur with a CSS `filter: blur` class plus `aria-label="Tap to reveal"` on a button wrapper, so screen readers can still reveal the text. Audio requests use `ref` strings from Task 7 only.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Visual check:** `pnpm --filter @language-drill/web shoot --route /conversation` with `pnpm dev:api` running (see the `shoot-admin-route-recipe` memory for the `API_URL` override). Then shoot a session route after starting one through the API. Read both screenshots.
- [ ] **Step 6: Commit** `feat(web): conversation session — brief, dialog, debrief`.

### Task 11: Quality gate — interlocutor and debrief evals

**Files:**
- Create: `packages/ai/scripts/eval-conversation.ts`, `packages/ai/scripts/fixtures/conversation-interlocutor.json` (20 cases), `packages/ai/scripts/fixtures/conversation-debrief.json` (10 cases)
- Create: `packages/ai/src/conversation-checks.ts` + `conversation-checks.test.ts` (pure deterministic checks)
- Modify: `packages/ai/package.json` (`"eval:conversation"`), root `package.json` passthrough, `CLAUDE.md` (Running Locally row + Prompt Editing rows for the 3 version constants)

**Interfaces:**
- Produces:
  - `checkInterlocutorReply(reply: InterlocutorReply, expect: { clarification?: boolean; goalsCompleted?: string[]; forbiddenFacts?: string[] }): string[]`, which returns failure labels: `too-many-sentences` (>2, split on `[.!?…]+`), `english` (any of a small English stopword set as whole words), `praise` (`muy bien|excelente|perfecto|¡qué bien|great|well done`), `missed-clarification`, `goal-mismatch`, `fact-leak`.
  - `checkDebrief(analysis: DebriefAnalysis, expect: { topKind: DebriefIssue['kind']; topTurnIdx: number; forbiddenFlags: string[] }): string[]`.
  - CLI: `--surface interlocutor|debrief`, `--model <id>`, `--out <name>`. It writes `./eval-runs/<name>.json` with per-case replies + failures, prints a pass rate and every reply for a human read, and exits 1 if the pass rate is below 0.9.

- [ ] **Step 1: Write failing tests** for both check functions: one positive and one negative case per label.
- [ ] **Step 2: Run.** Expect FAIL. **Step 3: Implement.** **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Author the fixtures.**
  - Interlocutor: 20 cases spread across the 8 scenarios. Each is a transcript prefix, 5 of which end in a deliberately unintelligible learner turn (`expect.clarification: true`); `expect.goalsCompleted` is hand-labelled.
  - Debrief: 10 transcripts with one planted `breakdown` each, plus correct register variants listed in `forbiddenFlags`.
- [ ] **Step 6: Run** `pnpm eval:conversation --surface interlocutor --model claude-haiku-5-5 --out conv-int-haiku` and the same with `claude-sonnet-5-5`; then `--surface debrief --out conv-debrief`. Expect the interlocutor at ≥0.9 on at least one model and the debrief at ≥0.9. If Sonnet beats Haiku by ≥10pp, or the human read shows Haiku sounding unnatural, switch `CONVERSATION_INTERLOCUTOR_MODEL` and record why in a comment next to the constant. Cost ≈ $1.
- [ ] **Step 7: Commit** `feat(ai): conversation eval gate + docs`.

### Task 12: Full verification and PR

- [ ] **Step 1:** `pnpm lint && pnpm typecheck && pnpm test` from the worktree root. Expect zero failures; report X passed / Y failed.
- [ ] **Step 2:** Run the `verify` skill recipe. With `pnpm dev`, play `es-b1-pharmacy` end to end in the shoot harness or the browser:
  1. Brief → 4+ turns.
  2. One "stuck" through level 4.
  3. Debrief.
  4. Play one issue's audio.
  5. Replay with a different variant.

  Capture screenshots of the brief, the dialog with hints open, and the debrief.
- [ ] **Step 3:** Push `feat/conversation-practice` and open the PR with `ghp` (squash-merge convention). The PR body lists the post-merge step: `push-prompts` for prod and dev, then `bootstrap-prompts --check`.

---

## Deviations from the spec (deliberate, Phase 1)

- **Looked-up words** are shown as a list only. The "practice these" → vocab-review action waits on the spec's open question.
- **Naturalness "sounds like a real person" check** is a human read of the eval output, not an LLM judge. The deterministic checks gate; a judge is added if the human read and the checks disagree.
- **Schema additions** not in the spec: `conversation_sessions.pending_hints` (makes hint generation idempotent per turn) and `conversation_turns.meta` (stores the clarification flags the debrief ranks on). Task 1 updates the spec.
