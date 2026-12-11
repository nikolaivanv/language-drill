# Admin vocab/phrase review — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review, edit and approve flagged vocabulary and phrases in `/admin/moderation`.

**Architecture:** New admin routes on `vocab_target` in the existing admin router, api-client hooks mirroring the flagged exercise/theory hooks, and two new tabs on the existing moderation page.

**Tech Stack:** Hono + Drizzle (infra/lambda), Zod + TanStack Query (packages/api-client), Next.js client components (apps/web), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-admin-vocab-review-design.md`

## Global Constraints

- Every write acts only on rows still `status='flagged'`; a row resolved concurrently → `already_resolved`, never overwritten.
- Approve → `status='approved'`; reject → `status='rejected'`.
- `lemma`, `language`, `umbrella_key`, `pos` are never editable.
- Editable: `displayForm`, `gloss`, `exampleSentence` (non-empty trimmed strings), `variants[]`, `avoid[]` (non-empty trimmed strings, deduped case-insensitively, max 12 each; no entry may appear in both lists, compared case-insensitively).
- Kind split: `kind=phrase` ⇔ `pos='phrase'`; `kind=vocab` ⇔ `pos IS DISTINCT FROM 'phrase'`.
- Approve-all requires `umbrella` and `kind`, and only touches flagged rows of that umbrella and kind.
- Audit: approve/reject → existing `flagged.approve` / `flagged.reject`; new actions `vocab.edit`, `vocab.approve-all`; new target type `vocab_target`. Add them to `infra/lambda/src/lib/admin-audit.ts` AND the hardcoded lists in `apps/web/app/(admin)/admin/audit/page.tsx`.
- No DB migration (audit columns are text).

## Review Focus

1. Approve-all with a umbrella of the other kind (phrases umbrella + kind=vocab) touches nothing.
2. PATCH on a non-flagged row returns `already_resolved` and writes nothing.
3. PATCH with `lemma` (or other immutable keys) in the body is rejected 400, not silently ignored.
4. An empty `variants: []` / `avoid: []` is a valid edit (clearing the list).
5. After approving in the Phrases tab, the `/phrases` topic page shows the phrase without a reload (query invalidation of `['phrases', ...]`).

---

### Task 1: Lambda routes

**Files:** Modify `infra/lambda/src/routes/admin.ts`, `infra/lambda/src/routes/admin.test.ts`, `infra/lambda/src/lib/admin-audit.ts`.

**Produces:**
- `GET /admin/flagged/vocab?language=ES|DE|TR&level=A1..C2&umbrella=<key>&kind=vocab|phrase&limit=1..200` → `{ items: FlaggedVocabItem[], total: number }`, ordered `created_at asc`. `FlaggedVocabItem = { id, language, level, umbrellaKey, lemma, displayForm, gloss, exampleSentence, pos: string|null, variants: string[], avoid: string[], source, createdAt: string }`. `kind` defaults to `vocab`.
- `POST /admin/flagged/vocab/:id/approve|reject` → `{ outcome: 'approved'|'rejected'|'not_found'|'already_resolved' }`; audit on effective outcome, targetType `vocab_target`.
- `PATCH /admin/flagged/vocab/:id` body (strict Zod object): optional `displayForm`, `gloss`, `exampleSentence`, `variants`, `avoid`, `approve?: boolean`; at least one field. → `{ outcome: 'edited'|'approved'|'not_found'|'already_resolved', item?: FlaggedVocabItem }`. Audits `vocab.edit` (metadata: changed field names + before/after for variants/avoid), plus `flagged.approve` when `approve` is true.
- `POST /admin/flagged/vocab/approve-all` body `{ umbrella, kind }` → `{ approved: number }`; audit `vocab.approve-all` with metadata `{ umbrella, kind, count }`, targetId null.

- [ ] Step 1: Tests in admin.test.ts (follow the existing flagged exercise route tests' mocking): list filters + kind split; approve/reject outcomes incl. already_resolved; PATCH: normalisation (trim, dedupe), overlap → 400, unknown key `lemma` → 400, empty body → 400, `[]` clears, non-flagged → already_resolved with no update, approve:true → status approved + two audit calls; approve-all scoped (where clause has umbrella + kind + flagged), returns count, audits once. Run → FAIL.
- [ ] Step 2: Implement. Run lambda tests + typecheck → PASS (delete `infra/lambda/dist` first; never build lambda).
- [ ] Step 3: Commit `feat(lambda): admin review routes for flagged vocab and phrases`.

### Task 2: api-client

**Files:** Modify `packages/api-client/src/schemas/flagged.ts` (+test), `packages/api-client/src/hooks/useFlaggedQueue.ts` (+test), `packages/api-client/src/index.ts`.

**Produces:** `FlaggedVocabItemSchema`, `FlaggedVocabResponseSchema`, types `FlaggedVocabItem`, `FlaggedVocabFilters = { language?, level?, umbrella?, kind: 'vocab'|'phrase' }`, `FlaggedVocabEdit`; hooks `useFlaggedVocab({ fetchFn, filters, enabled })`, `useResolveFlaggedVocab({ fetchFn })` (mutate `{ id, action }`), `useEditFlaggedVocab({ fetchFn })` (mutate `{ id, edit }`), `useApproveAllFlaggedVocab({ fetchFn })` (mutate `{ umbrella, kind }`). Each mutation invalidates the flagged-vocab list key and the `['phrases','topics']` / `['phrases','topic']` prefixes.

- [ ] Step 1: Tests: schemas parse Task 1 payloads; hooks call the right URL/method/body and invalidate the keys (mirror existing tests in useFlaggedQueue.test.ts). Run → FAIL.
- [ ] Step 2: Implement mirroring the exercise/theory hooks. PASS; build api-client (`pnpm --filter @language-drill/api-client build`) so web sees it.
- [ ] Step 3: Commit `feat(api-client): flagged vocab hooks`.

### Task 3: Web — moderation tabs, card, edit form, bulk approve, audit lists

**Files:** Modify `apps/web/app/(admin)/admin/moderation/page.tsx`, `apps/web/app/(admin)/admin/audit/page.tsx`. Create `apps/web/app/(admin)/admin/moderation/_components/flagged-vocab-card.tsx` (+ `__tests__/flagged-vocab-card.test.tsx`), page test if the folder has a pattern for it.

- [ ] Step 1: Tests: card renders display form, gloss, example, variants, avoid in `<s>`, topic key; Edit opens the form prefilled; removing an avoid chip and Save calls edit with the new array; Save & approve passes `approve: true`; validation message when a value is in both lists; Reject/Approve call resolve. Page: Vocabulary and Phrases tabs exist; the topic filter lists vocab-kind topics on Vocabulary and phrases-kind on Phrases; "Approve all N in this topic" appears only with a topic selected and requires a confirm click before calling approve-all. Audit page filter lists include `vocab.edit`, `vocab.approve-all`, `vocab_target`. Run → FAIL.
- [ ] Step 2: Implement reusing the existing flagged-card styling and `FilterSelect` / `GrammarPointCombobox` (topic options from `useCurriculum`, filtered by `kind`). PASS; web typecheck + lint.
- [ ] Step 3: Screenshot the Phrases tab with mocked API (throwaway Playwright route mocks, not committed; dev DB lacks prod's data), inspect.
- [ ] Step 4: Commit `feat(web): review and edit flagged vocab and phrases in moderation`.
