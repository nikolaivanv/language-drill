# Admin review of flagged vocabulary and phrases — design

Date: 2026-12-12. Status: approved (short design).

## Why

Curated vocabulary and phrases (`vocab_target`) are authored by an LLM and land
`status='flagged'` for human review. The only review path today is the
`review-flagged-vocab` CLI, which can approve but not edit, and edits mean hand
SQL through the Neon MCP. The first ES B1 phrase batch (246 rows, 2026-12-11)
needs edits, not just verdicts: avoid entries that mark correct Spanish as wrong
(`dividir la cuenta`, `estar en construcción`, `agarrar el autobús`) and broken
example sentences. An avoid entry is taught to learners as an error, so this
review is the quality gate for Phrases.

## Goals / non-goals

- Goal: review flagged vocabulary and phrases in `/admin/moderation`, with
  approve, reject, **edit in place, then approve**, and topic-scoped bulk approve.
- Non-goal: editing exercises or theory (their tabs are unchanged); editing
  already-approved targets (exercises copy a phrase's variants/avoid at
  generation time, so a post-approval edit would leave them stale — the runbook's
  demote-and-refill path covers that case); personal favourites.
- Anti-goal: a bulk action that can reach beyond the selected topic.

## Approaches

- **Extend `/admin/moderation` (chosen).** It already has filters, approve/reject
  plumbing, the duplicate-demotion outcome and audit logging for exercises and
  theory.
- New standalone page — duplicates all of the above.
- Keep the CLI and add edit flags — no scannable view; the review of 246 rows
  needs a list.
- Approve/reject only (option B) — rejected by the user: fixes would still need
  SQL and rejecting loses otherwise-good phrases.

## Design

- **Tabs:** Exercises · Theory · Vocabulary · Phrases. Vocabulary = flagged
  `vocab_target` rows with `pos` not `'phrase'` (incl. null); Phrases =
  `pos='phrase'`. Filters: language, level, topic (umbrella), the topic options
  from the curriculum (vocab-kind for Vocabulary, phrases-kind for Phrases).
- **Row card:** display form, English gloss, example sentence, variants, avoid
  list (struck through), topic key. Approve · Reject · Edit.
- **Edit:** inline form for `displayForm`, `gloss`, `exampleSentence`,
  `variants[]`, `avoid[]` (chip add/remove; variants/avoid shown for both tabs).
  Save · Save & approve. `lemma` is not editable (unique key
  `(language, umbrella_key, lemma)` and the dedup key).
- **Bulk:** "Approve all N in this topic", visible only when a topic filter is
  set, behind a confirm step showing the count.
- **API** (admin-gated, existing admin router):
  - `GET /admin/flagged/vocab?language&level&umbrella&kind=vocab|phrase&limit`
    → `{ items, total }`, oldest first.
  - `POST /admin/flagged/vocab/:id/approve|reject` → `{ outcome }` with the same
    outcome vocabulary as exercises (`approved` / `rejected` / `not_found` /
    `already_resolved`).
  - `PATCH /admin/flagged/vocab/:id` body = any subset of the editable fields
    (+ optional `approve: true`) → the updated item. Validation: non-empty
    trimmed strings; arrays of non-empty trimmed strings, deduped, capped; a
    variant may not equal an avoid entry.
  - `POST /admin/flagged/vocab/approve-all { umbrella, kind }` → `{ approved }`.
  - Every write acts only on rows still `status='flagged'` (a concurrent
    resolution yields `already_resolved`, never an overwrite).
  - Approve sets `status='approved'` (the value generation and the topic pages
    read). Reject sets `status='rejected'`.
- **Audit:** new actions `vocab.edit`, `vocab.approve-all`; approve/reject reuse
  `flagged.approve` / `flagged.reject`; new target type `vocab_target`. Both
  must be added to the lambda union **and** the hardcoded lists in
  `apps/web/app/(admin)/admin/audit/page.tsx`.
- **api-client:** `useFlaggedVocab`, `useResolveFlaggedVocab`,
  `useEditFlaggedVocab`, `useApproveAllFlaggedVocab` + Zod schemas; resolving
  invalidates the flagged-vocab list and the phrases topic queries.

## Testing

Route tests (filters and kind split, flagged-only guard, PATCH validation and
lemma immutability, approve-all scoped to one umbrella, audit rows); api-client
schema tests; component tests (card, edit form, bulk confirm); a screenshot of
the Phrases tab with mocked data.

## Left to the builder

Card layout and styling (follow the existing flagged cards); pagination beyond
the existing `limit` pattern; chip-input interaction details.
