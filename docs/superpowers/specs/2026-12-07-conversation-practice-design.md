# Conversation Practice — Goal-Driven Scenarios (Spanish first)

**Date:** 2026-12-07
**Status:** Approved (direction), pending spec review
**Prior art:** free-writing helpers (`writing-helper-prompts.ts`: brainstorm /
vocab boost / start my paragraph — the same "scaffold on demand" pattern),
#807 (Polly phrase audio on result cards), error attribution (#732,
`error_observations`), `model-request.ts` request shaping (#769–#780).

## Goal

Add spoken + written conversation practice that a learner actually finishes
and that produces useful feedback. Built on three findings and five
observations from the author's own failed free-chat trials:

| Finding / observation | Design answer |
|---|---|
| Multimodal beats text-only or voice-only | Voice in, voice + (blurred) text out; typing always available |
| Goal-oriented beats free chat | Every session is a **scenario** with 2–3 checkable goals |
| Feedback matters | One end-of-dialog **debrief**, not per-turn corrections |
| Deciding *what* to say costs effort before *how* | A **persona sheet** supplies the facts; an English **intent** hint on demand |
| Missing vocabulary breaks the flow | Pre-task vocab warm-up + per-turn vocab hint |
| Free chat is unrewarding and every turn risks a mistake | Information-gap goals that tick off live, a bounded length, a clear end |
| LLM replies feel unnatural | Interlocutor rules: 1–2 sentences, graded, no praise, no teaching |
| Per-reply feedback overwhelms | Silent collection; surface only the top 2–3 issues by impact at the end |

## Decisions (made 2026-12-07)

- **Spanish only** for v1. Scenarios are language-tagged so DE/TR follow
  without schema change.
- **Hints are free** — no cost, no score penalty. The hint count is shown in
  the debrief and logged as a difficulty signal.
- **Goal-driven only.** No open-ended "chat about your weekend" scenarios in
  v1.
- **Separate STT → LLM → TTS steps (cascade), streamed — not a
  speech-to-speech model.** Reasons: S2S models understand through learner
  errors and their transcripts normalize them away (the debrief needs the
  learner's verbatim words); automatic turn detection cuts off learners who
  pause to find a word; text models follow the reply constraints more
  reliably; there is no Anthropic realtime voice API, so S2S means a second
  LLM vendor outside Langfuse/prompt versioning. A **voice-model spike**
  stays open (see Open questions) and the voice layer is kept thin so the
  answer can change.

## Out of scope

Pronunciation scoring / accent reduction (already out of scope for the
product — we only care whether the learner was *understood*), open-ended
chat, gamification (no points for goals, no streaks), group or human
conversation, mastery updates in v1 (see Phase 3).

---

## The learner experience

### 1. Pick a scenario

A list filtered to the active language, grouped by CEFR. Each card: title,
one-line setting, level, goal count, and "last result" if played before.

### 2. Brief (≈30 s)

- **Scenario card** — setting, the learner's role, 2–3 goals:

  > **En la farmacia** (B1)
  > You're visiting Valencia with a sore throat and a mild fever.
  > 🎯 Get something for it · 🎯 Find out how often to take it ·
  > 🎯 Ask whether you need a prescription
  > 📋 *You:* allergic to penicillin · staying 4 more days

- **Warm-up vocab** — 6–8 items for the scenario (term, English gloss,
  tap-to-hear). Skippable.

### 3. Dialog

- Interlocutor turns: audio plays automatically; the text is **blurred until
  tapped** (listening practice, with the text one tap away). A replay button.
- Learner turns: **push-to-talk** (hold or tap-to-toggle) or type. After a
  voice turn the transcript is shown as sent.
- **Goal checklist** stays visible; goals tick as the interlocutor confirms
  the information was exchanged.
- **"Stuck?" button** reveals one more level per press (all levels are
  generated together on the first press, so later levels appear at once):
  1. **Intents in English** — 2–4 things you could say next
     ("Describe your symptoms" / "Ask what they recommend" / "Mention your
     allergy").
  2. **Vocabulary for the chosen intent** — 3–5 target-language chips with
     glosses.
  3. **Sentence frame** — "Me duele ___ y tengo ___."
  4. **Model sentence** — full sentence with audio. Never auto-sent; the
     learner says or types it themselves.
- An **"end conversation"** button is always available; ending early still
  produces a debrief.

### 4. Debrief

1. **Outcome** — goals reached (✓/✗ each), turns, hints used.
2. **Top issues (max 3), ranked by impact:**
   `breakdown` (the interlocutor had to ask back, or a goal failed because of
   it) > `recurring` (same error ≥2 times) > `slip`. Each shows the learner's
   line → the better version, a one-sentence English explanation, the grammar
   point if one applies, and audio for the better version (the #807
   phrase-audio path).
3. **"Sound more natural"** — at most one line that was correct but stilted,
   with a more idiomatic version.
4. **Words you looked up** — every vocab chip revealed during the dialog, with
   a "practice these" action (queue into vocab review if the lemma maps to a
   `vocab_target`; otherwise show the list only).
5. **Replay with a twist** — same scenario, a different **variant** (other
   symptom, other destination, other constraint).

Nothing is corrected during the dialog except in character: an unclear
utterance gets a natural clarification request ("¿Perdón, desde cuándo?"),
and the interlocutor may echo a correct form while replying (a recast).

---

## Content: scenarios

### Schema

Scenarios are hand-authored in v1, as typed TS modules in
`packages/shared/src/conversation-scenarios/` (shared by the Lambda prompt
builder and the web brief screen; `ai` must not import `db`). A later phase
moves them into a generated pool (Phase 3).

```ts
interface ConversationScenario {
  key: string;                    // 'es-b1-pharmacy'
  version: number;                // bump on any edit; stored on the session
  language: 'ES';
  cefr: 'A2' | 'B1' | 'B2';
  title: string;                  // target language
  settingEn: string;              // one line, English
  learnerRoleEn: string;
  interlocutor: {
    roleEn: string;               // 'pharmacist in a small neighbourhood pharmacy'
    name: string;
    register: 'usted' | 'tú';
    mannerEn: string;             // 'busy but kind; brisk sentences'
  };
  goals: Array<{
    id: string;
    descriptionEn: string;        // shown on the card
    doneWhenEn: string;           // judge criterion, hidden
  }>;
  variants: Array<{               // ≥3; one picked per session, rotated on replay
    id: string;
    learnerFactsEn: string[];     // persona sheet — supplies WHAT to say
    interlocutorFacts: string[];  // hidden info sheet — the information gap
  }>;
  warmupVocab: Array<{ term: string; glossEn: string }>;
  targetGrammarPoints: string[];  // curriculum keys this scenario naturally exercises
  opener: 'interlocutor' | 'learner';
  maxLearnerTurns: number;        // hard cap; default 12
  complicationEn?: string;        // B2: introduced mid-dialog
}
```

`targetGrammarPoints` is validated against the curriculum in a unit test
(no dangling keys), as `book-coverage.test.ts` does for ledgers.

### v1 set — 8 Spanish scenarios

| CEFR | Scenario | Interaction type |
|---|---|---|
| A2 | Order at a café (and fix a wrong order) | Transaction |
| A2 | Buy a train ticket | Transaction + information gap |
| B1 | Pharmacy (above) | Information gap |
| B1 | Ask for directions to a place | Information gap |
| B1 | Return a faulty item | Problem-solving |
| B1 | Book a table with constraints | Polite requests (conditional) |
| B2 | Negotiate a repair with your landlord | Negotiation + complication |
| B2 | Give directions to a lost tourist (role reversal: learner holds the info) | Information giving |

Each has ≥3 variants, so replay never repeats the facts.

---

## Architecture

### Data model (`packages/db`)

```
conversation_sessions
  id uuid pk
  user_id text → users (cascade)
  language text
  scenario_key text, scenario_version int, variant_id text
  status text            -- active | completed | abandoned
  goals_state jsonb      -- { [goalId]: { done: bool, turnIdx: int|null } }
  hints_used int
  debrief jsonb null     -- the debrief tool output, verbatim
  pending_hints jsonb null -- hint ladder generated for the learner turn not yet
                         --   sent; lets /hints stay idempotent per turn, then moves
                         --   onto that learner turn's `hints` when it is sent
  started_at, ended_at timestamptz
  index (user_id, language, started_at)

conversation_turns
  id uuid pk
  session_id uuid → conversation_sessions (cascade)
  idx int                -- 0-based, unique (session_id, idx)
  role text              -- learner | interlocutor
  text text
  input_mode text null   -- text | voice (learner only)
  asr_confidence real null
  audio_key text null    -- S3 key of the learner's raw clip (Phase 2)
  hints jsonb null       -- the generated hint ladder + highest level revealed
  meta jsonb null        -- interlocutor turns: { clarification, goalsCompleted } from
                         --   the tool output; the debrief ranks `breakdown` issues
                         --   by which learner turns drew a clarification
  created_at timestamptz
```

Cascades come from `users`, so Clerk `user.deleted` erasure sweeps both.

### API (`infra/lambda`, new `routes/conversations.ts`)

| Endpoint | Does |
|---|---|
| `GET /conversations/scenarios?language=ES` | Scenario list + the user's last result per scenario |
| `POST /conversations` `{scenarioKey}` | Meter + create session, pick a variant (rotate past ones), return card + warm-up; if `opener = interlocutor`, the first interlocutor turn |
| `POST /conversations/:id/turns` `{text, inputMode, asrConfidence?, audioKey?}` | Store learner turn → interlocutor call → store reply → return reply + goals_state + `shouldEnd` |
| `POST /conversations/:id/hints` | Generate the 4-level ladder for the current learner turn (idempotent per turn); the client reveals levels locally and reports the highest level reached with the next turn |
| `POST /conversations/:id/end` | Close the session, run the debrief, store and return it |
| `GET /conversations/:id` | Resume / view a finished debrief |

Interlocutor audio uses Polly directly from the turn handler (one reply is
1–2 sentences) and returns a short-lived URL, reusing the
`reading-audio-synth` helper.

### LLM surfaces (`packages/ai`)

Three new prompts. Each is a `*_SYSTEM_PROMPT` + `*_PROMPT_VERSION`, gets a
PROMPTS-manifest entry (or it is fallback-only), is registered in Langfuse,
and builds its request through `shapeToolRequest`.

1. **Interlocutor** (`conversation-interlocutor-prompts.ts`). Per turn, tool
   output:
   ```ts
   { reply: string; goalsCompleted: string[]; clarification: boolean; shouldEnd: boolean }
   ```
   System prompt (cached): role, manner, register, the variant's
   `interlocutorFacts`, the goals with `doneWhenEn`, CEFR grading, and the
   rules:
   - At most 2 sentences; a natural spoken register; no lists.
   - Never praise, never teach, never comment on the learner's Spanish, never
     switch to English.
   - Unintelligible or ambiguous turn → a short clarification request in
     character; don't guess generously.
   - Recasts allowed only as natural echoing, never as a correction.
   - Reveal a hidden fact only when asked for it (or when a real person
     would volunteer it).
   - Mark a goal done only when the information has actually been
     exchanged.
   - End naturally once every goal is done (`shouldEnd`). The server also
     ends the session at `maxLearnerTurns`.

   Model: start with **Haiku 5.5** for latency; A/B against Sonnet 5.5 on the
   naturalness eval (below) before shipping.
   *Settled 2026-12-07:* switched to **Sonnet 5.5**. On the naturalness eval
   it passed 13/20 against Haiku's 6/20, and Haiku read scripted (recaps, 3–4
   sentence turns, guessing through garbled input). The trade-off is p50 3.3 s
   against 1.4 s per turn, so the turn route's timeout went to 12 s.

2. **Hint ladder** (`conversation-hint-prompts.ts`). Input: the scenario,
   the transcript so far, the unmet goals. Output: `intents[2..4]`, each with
   `vocab[3..5]`, `frame` and `model`. Haiku 5.5. Metered against the
   existing `writing_helper` bucket.

3. **Debrief** (`conversation-debrief-prompts.ts`). One call at the end over
   the full transcript (learner turns flagged with `inputMode` and
   `asrConfidence`). Output: goal outcome, `issues[≤3]` with
   `kind: breakdown | recurring | slip`, `turnIdxs`, `learnerText`, `better`,
   `explanationEn`, `grammarPointKey | null`, plus `naturalTip | null`. Rules:
   rank by impact, merge repeats into one `recurring` issue, never flag
   register variants that are correct, treat a low-confidence voice turn's
   grammar as uncertain (prefer an issue from a typed or high-confidence
   turn). Sonnet 5.5. One call, not one per turn: the per-turn result is
   never shown, so annotating each turn as it happens buys nothing.

   Latency: one call over ≤12 short turns should land well under API
   Gateway's 30 s cap. If eval shows otherwise, move `/end` onto the
   `EvalSubmit` Function URL the way free-writing submits were moved.

### Metering

A new `MeteredEventType` `'conversation'`, counted **per started session**
(free 5/day, boosted 50/day). Turns within a session are not metered
separately; `maxLearnerTurns` bounds the per-session cost. Hints use
`writing_helper`; debrief is included in the session. Covered by the global
kill switch / daily cap like the other AI buckets.

### Web (`apps/web`)

- `(dashboard)/conversation` — scenario list.
- `(dashboard)/conversation/[sessionId]` — brief → dialog → debrief in one
  client component with three states.
- Nav entry under practice. A new public page would also need the middleware
  route, but this surface is authenticated only.

---

## Voice layer (Phase 2)

- **Input:** `MediaRecorder` push-to-talk → AWS Transcribe **streaming**
  (`es-ES`). The browser opens the stream with a short-lived presigned
  WebSocket URL from a new `POST /conversations/:id/asr-url`, so the text is
  ready on release. Per-word confidences are kept; their mean becomes
  `asr_confidence`.
- **Raw audio** is uploaded to S3 (`conversation-audio/<userId>/<sessionId>/<idx>.webm`,
  30-day lifecycle) for the debrief's second look and the spike below.
- **Output:** Polly — evaluate the **generative** Spanish voices against
  neural for naturalness (verify current availability for es-ES first). One
  fixed voice per interlocutor, set in the scenario.
- **Streaming:** move `/turns` to a `RESPONSE_STREAM` Function URL (the
  `annotate-stream` pattern), stream the reply as it is generated, and send
  each completed sentence to Polly. Target: first interlocutor audio
  ≤ 1.5 s after the learner releases the button. Show an in-character
  "thinking" state meanwhile.
- **Learner-speech normalization (the known risk):** measure how often
  Transcribe "fixes" learner errors (Phase 2 exit criterion). If it is
  material, add a verbatim-transcription pass over the stored audio for the
  debrief only — candidates: an audio-capable model asked for a verbatim
  transcript with errors preserved.

---

## Quality gates

- **Interlocutor naturalness eval** — a fixture of ~20 transcripts-in-progress
  across the 8 scenarios (including deliberately broken learner turns). Check
  per reply: sentence count ≤ 2, no English, no praise/teaching phrases
  (lexicon check), clarification on the broken turns, no hidden fact revealed
  unasked, and `goalsCompleted` matching hand labels. Deterministic checks
  where possible, an LLM judge for "sounds like a real person". Runs for the
  Haiku-vs-Sonnet A/B and on every interlocutor prompt bump.
- **Debrief eval** — ~10 hand-labelled transcripts with planted errors:
  does the top issue match the planted `breakdown`, no false flags on correct
  register variants, ≤ 3 issues.
- Unit tests: scenario schema + curriculum keys, goals_state transitions,
  turn cap, variant rotation, metering, cascade delete.

## Phases

1. **Text prototype** — 8 scenarios, typed learner input, interlocutor text
   + Polly audio (non-streamed), hint ladder, debrief, metering. Exit: the
   author completes all 8 and reports whether the format is engaging; the
   naturalness and debrief evals pass.
2. **Voice** — push-to-talk + Transcribe streaming, blurred-text listening
   mode, streamed replies, raw-audio capture, normalization measurement,
   voice-model spike. Exit: first-audio latency ≤ 1.5 s at p50; the
   normalization rate is measured and has a decision attached.
3. **Scale & integrate** — a generated scenario pool through the
   generate → validate pipeline, debrief issues as mastery evidence, role
   reversal and complications across more scenarios, DE/TR.
   *Schema note:* `error_observations.exercise_id` and
   `exercise_history_id` are `NOT NULL`, so conversation errors need either
   nullable FKs + a `conversation_turn_id`, or a sibling table. Decide when
   this phase starts.

## Open questions

- **Voice-model spike (Phase 2):** run the pharmacy scenario through the
  streamed cascade and through Gemini Live (and Nova Sonic, which reportedly
  supports Spanish but not Turkish). Score (a) reply length / naturalness /
  scenario adherence, (b) whether the transcript keeps learner errors,
  (c) how responsive it feels to the author. Adopt S2S only if it wins (c)
  without losing (a) and (b).
- Interlocutor model: Haiku 5.5 vs Sonnet 5.5. Settled by the naturalness
  eval: Sonnet 5.5 (see "Model" under the interlocutor).
- Should looked-up words that are not `vocab_target` lemmas get their own
  review queue, or is a list enough? (v1: list only.)
