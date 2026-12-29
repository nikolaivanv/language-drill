# Runbook — rolling out Phrases

How to take the Phrases feature (curated collocations and situational phrases,
studied on `/phrases`, drilled as English→target translation) from merged code
to a live, filled pool, and how to retire the old collocations & idioms vocab
topics afterwards.

Design: `docs/superpowers/specs/2026-12-11-phrases-design.md` (sections
"Rollout" and "Existing collocation topics move to Phrases"). Read this instead
of reconstructing the order from the spec.

**Scope.** Rollout and retirement only. Prompt syncing mechanics live in the
CLAUDE.md "Prompt Editing" block; a prompt change plus pool re-pass lives in
`docs/runbooks/prompt-update-and-revalidate.md`.

---

## 0. What ships, and why it is inert at merge

Merging adds the `phrases` curriculum kind, ES A2–B2 topic entries (so the
"every conversation scenario is linked from a phrase topic" invariant holds),
the grading change, and the pages. Nothing is visible or generated until a topic
has **approved** phrases: `/phrases` hides topics with none, and generation
skips cells with zero approved phrases. Do not expect anything to happen after
merge until step 3.

**Migration 0047** (`vocab_target.variants` / `avoid`) applies through the
normal deploy migrate step (`deploy.yml`, before CDK). Nothing manual.

---

## 1. Before merging: two gates

```bash
pnpm eval:phrase-use                 # the phrase-use grading fixtures
pnpm verify:model-requests --surfaces
```

- `pnpm eval:phrase-use` runs `packages/ai/scripts/fixtures/eval-phrase-use.json`
  through the real evaluator (one fixture per `phraseUse` value: used, inflected
  variant, avoided, calque). It must pass; it was **15/15 on 2026-12-11**. Any
  later edit to the evaluation prompt re-opens this gate.
- `verify:model-requests --surfaces` sends each surface's real tool schema to
  the API. **Known pre-existing failures, not caused by Phrases:** the
  theory-generation surface 400s (circular schema), and Sonnet 5.5 refuses the
  evaluation surface (production evaluation runs on Sonnet 5, so this is not a
  production path). Anything beyond those two is new; investigate it.

---

## 2. After merge: sync prompts, per environment (prod AND dev)

Two different operations. Neither takes effect until run; the runtime keeps
serving whatever Langfuse holds.

| Prompt | Source | Operation |
|---|---|---|
| Phrase-target generation + validation (NEW) | `packages/ai/src/phrase-target-prompts.ts` (`PHRASE_TARGET_GENERATION_PROMPT_VERSION`, `PHRASE_TARGET_VALIDATION_PROMPT_VERSION`) | `bootstrap-prompts` (create-only) |
| Exercise generation (EDITED: system template gained `{{phraseSection}}`, `GENERATION_PROMPT_VERSION` = `generate@2026-12-13`; the bumps after `2026-12-11` changed only the per-draft phrase user prompt) | `generation-prompts.ts` | `push-prompts` |
| Answer evaluation (version bumped to `evaluate@2026-12-11`) | `prompts.ts` | `push-prompts` if it reports drift |
| Exercise validation (version bumped to `validate@2026-12-11`) | `validation-prompts.ts` | `push-prompts` if it reports drift |

Notes:

- The phrase rules for evaluation and validation live in the **code-built user
  prompt**, not the system body, so for those two the system body may be
  byte-identical to what Langfuse holds. That is why the rule is "run
  `push-prompts --dry-run` and push only what it reports drifted", not "assume
  all three drifted". Generation is the one that certainly drifted.
- `{{phraseSection}}` is a template variable: Langfuse stores the template, the
  value ships with the code. The generation prompt must be pushed *before* the
  new code could reference the variable on a stale body, so do this right after
  the deploy lands, before step 5.
- Push from **fresh `main`**, not this worktree or any stale one.
- Credentials: follow the CLAUDE.md "Prompt Editing" block (Secrets Manager,
  `language-drill/` for prod, `language-drill-dev/` for dev). Do not duplicate
  that procedure here.

Per environment, in order:

```bash
# creds exported as in CLAUDE.md "Prompt Editing"
pnpm --filter @language-drill/ai bootstrap-prompts --dry-run   # expect the 2 phrase-target prompts to be created
pnpm --filter @language-drill/ai bootstrap-prompts
pnpm --filter @language-drill/ai push-prompts --dry-run        # expect generation (+ maybe evaluation/validation)
pnpm --filter @language-drill/ai push-prompts
pnpm --filter @language-drill/ai bootstrap-prompts --check     # exit 0 = in sync
```

`push-prompts` logs each prompt's prior version: that is the revert target.

---

## 3. Author ES B1 phrases, then review

`phrases:author` writes nothing unless you pass `--apply`; it requires exactly
one of `--dry-run` or `--apply`. A dry-run still makes the two Claude calls
(generate + validate) and writes nothing, so budget it like an apply.

```bash
pnpm phrases:author --language es --level B1 --dry-run
pnpm phrases:author --language es --level B1 --apply       # writes rows as status 'flagged'
# narrow with --umbrella <phrases-key>; --count defaults to 25
```

`--apply` inserts survivors as `flagged`, `pos='phrase'`, for human review;
nothing is learner-visible or generated against until approved. The local `.env`
points at the **dev** branch; a prod apply needs an explicit prod
`DATABASE_URL` (see memory: prod DB via Neon MCP only, never pull the URL from
Secrets Manager).

### Review checklist (this is the quality gate; the validator is not)

For every flagged phrase check, in this order:

1. **Is it the natural rendering?** A native would choose it for this gloss.
   This is the anti-goal that matters most: a learner graded against a phrase a
   native would not pick is worse than no feature. Watch rejection reason
   `target-phrase-unnatural` afterwards (section 6).
2. **`variants`** are genuinely equivalent, not merely related.
3. **`avoid` list: scrutinise hardest.** An avoid entry is **taught as an error**
   (shown to the learner and graded `avoided`). Remove any collocation natives
   accept. Worked example: `jugar un papel` is RAE/Fundéu-accepted, so listing
   it as an error for `desempeñar un papel` would teach a falsehood. Decide
   deliberately whether to keep it (it is common as a calque, but "wrong" is not
   true); when in doubt, delete the entry. Never leave it to default.
4. It belongs in this topic at this level; no duplicate of a phrase the language
   already holds.

### Review, edit, approve: which tool does what

- **Read (CLI, read-only):** list one topic's flagged rows. Phrase rows print
  their `variants` and `avoid` lists, which is what checks 2 and 3 above need:

  ```bash
  pnpm --filter @language-drill/db review:flagged-vocab --language ES \
    --umbrella es-b1-phrases-restaurant-cafe
  ```

  The CLI never edits a row. It reads `DATABASE_URL` from the environment
  (the dev branch locally); for prod, read the same rows through the Neon MCP
  `run_sql` instead.
- **Edit (reviewed SQL):** fix a gloss, a variant or an avoid entry, or delete a
  row, with an explicit `UPDATE vocab_target SET ... WHERE id = '<uuid>'` (or
  `DELETE`) keyed on the row id. Write the statements down, have them reviewed,
  run them on prod **through the Neon MCP** (never with a `DATABASE_URL` pulled
  from Secrets Manager), and read the rows back afterwards.
- **Approve (CLI):** one row with `--approve <id>`, or a reviewed topic with
  `--approve-all --umbrella <key>`.

  > **`--approve-all` without `--umbrella` approves every flagged row of the
  > language: vocab targets and phrases together**, including topics nobody
  > reviewed. Always pass `--umbrella`. The command prints the scope it approved.

Repeat per topic.

### Editing or un-approving a phrase after approval

At generation time a phrase's `variants` and `avoid` are **copied into each
exercise's `content_json.targetPhrase`**, and grading reads that copy, not the
`vocab_target` row. So editing an approved phrase does not update its existing
exercises; they keep grading against the old lists. Un-approving a phrase takes
its exercises out of the drill (the targeted pull keeps only rows whose phrase
is still listed), but the rows stay in the approved pool.

So **any post-approval edit to a phrase's `variants`, `avoid`, `lemma` or gloss,
and any un-approval, must be followed by demoting that phrase's exercises.** The
scheduler then refills the phrase from the edited row (an un-approved phrase is
not refilled).

1. Capture the ids **in the repo** (`demote:pool` has no rollback artifact),
   with a read-only query through the Neon MCP:

   ```sql
   SELECT id FROM exercises
   WHERE grammar_point_key = '<phrases-key>'
     AND type = 'translation'
     AND review_status IN ('auto-approved', 'manual-approved')
     AND content_json->'targetPhrase'->>'targetId' = '<vocab_target id>';
   ```

   Save one id per line to e.g. `docs/analysis/phrases-edits/<phrase-slug>-ids.txt`
   and commit it.
2. Demote, dry-run first:

   ```bash
   pnpm demote:pool --language ES --cefr B1 --type translation \
     --grammar-point <phrases-key> --reason pool-hygiene --ids-file <file>
   # same command plus --apply
   ```

   **`--reason pool-hygiene`**, not `quality`: the exercises were fine for the
   phrase as it stood, so learners keep the credit they earned.

---

## 4. Resume generation

Generation has been paused since #801 (low ROI on the vocab tail). Resuming is
the user's decision (2026-12-11): **delete the
`enableScheduledExerciseGeneration: false` line (and its comment) in
`infra/bin/app.ts`**, merge, let CDK deploy. That restores only the exercise
refill EventBridge rule.

**Phrases only (2026-12-29):** prod sets `exerciseGenerationScope: "phrases"`,
so the nightly run refills phrase topics and leaves the rest of the pool alone.
Delete that line to refill everything; to stop the cron, set
`enableScheduledExerciseGeneration: false`.

How phrase cells behave once it is on:

- A cell with **zero approved phrases never generates** (so un-reviewed topics
  stay quiet and cost nothing).
- The target is **2 approved exercises per phrase**, written **one per run**: the
  second draft is shown the first one's sentence and told to differ, so a topic
  needs at least two nights to fill. The scheduler keeps
  converging as new phrases are approved, so approving more later needs no
  further switch.
- A manual trigger is possible without the cron: see memory
  "Trigger one prod generation cell" (raw SQS needs `topicTargets`).

### Before resuming the cron: one dev cell end to end

After step 3 has approved phrases for an ES B1 topic **on the dev branch**, run
one cell through the dev stack's generation queue. This exercises the whole
phrase path (seed loading, phrase prompt, `targetPhraseSpan` parsing, the
validator's phrase check and deterministic rejection, insert) on real models,
which no local test does.

```bash
Q=$(aws --region eu-central-1 sqs list-queues \
  --queue-name-prefix LanguageDrillStack-dev-GenerationQueue \
  --query 'QueueUrls[0]' --output text)
echo "$Q"   # must be the dev queue, not the DLQ and not prod
aws --region eu-central-1 sqs send-message --queue-url "$Q" --message-body '{
  "jobId":"<fresh uuid>","trigger":"admin",
  "spec":{"language":"ES","cefrLevel":"B1","exerciseType":"translation",
          "grammarPointKey":"es-b1-phrases-restaurant-cafe","topicDomain":null,
          "count":4,"batchSeed":"phrases-dev-smoke-1",
          "topicTargets":["food","travel","work","family"]},
  "maxCostUsd":2}'
```

- Send the message literally (no shell loop building the JSON). `topicTargets`
  must have exactly `count` entries from `TOPIC_DOMAINS`; the phrase prompt
  does not use the topic domain (the topic's situation is fixed), but the
  scheduler always sends the array, so the smoke test matches what the cron
  will send.
- The cell asks only for as many drafts as its approved phrases can seed
  (1 per phrase per run), so `requested_count` on the job row may be lower than
  `count`.
- **Send the job twice**, the second after the first has finished, with `count`
  equal to the number of approved phrases. A single run never writes a phrase's
  second exercise, so it cannot show whether pairs are near-duplicates.
- Check, on the dev branch: the `generation_jobs` row for that `jobId`
  (status, cost, approved count), and the new rows' `content_json.targetPhrase`
  (target id, `englishSpan` a substring of `sourceText`) and their sentences.
  The two exercises of one phrase should sit in different contexts.

### Known gap: `eval:gen` does not exercise phrase mode yet

`packages/ai/scripts/fixtures/cells-phrases.json` exists, but
`eval-gen-run.ts` does **not** load phrase seeds, so
`pnpm eval:gen --dataset-file <that file>` will not run the phrase-mode prompt
path and its approval-rate number means nothing for phrases. **Follow-up to do
before relying on that number:** teach `eval-gen-run.ts` to load phrase seeds
for `phrases` cells. Until then, judge phrase generation from the dev smoke
cell above and the first real nightly run (next section), not from `eval:gen`.

---

## 5. Watch the first nightly run

- **Approval rate of the phrase cells** (generation_jobs per cell; compare with
  the translation baseline, not the all-pool average).
- **Rejection reason `target-phrase-unnatural`**: the validator saying the
  target phrase was not the natural rendering of the sentence. A cluster of it
  on one phrase means the phrase or its gloss is wrong, not the generator:
  demote the phrase, fix the row, let it refill.
- **Read a sample of exercises** (a dozen across topics). Check the English cue
  invites the phrase without handing it over, and that the target phrase is
  what a native would write.
- Learner side, as a sanity check on grading: an `avoided` verdict earns **no
  mastery credit and no phrase credit** (`evidence_weight` 0); a correct
  workaround is accepted but does not credit the phrase.

If the pool misbehaves, the lever is the pause flag above, not a code revert.

---

## 6. Then the rest, one PR per language/level

1. Remaining ES levels (A2, B2): author -> review -> approve (section 3).
2. DE and TR: curriculum entries with scenario links (so the scenario-link
   invariant holds), a `CURRICULUM_VERSION_*` bump, merge, then author as in
   section 3. Separate PRs from ES.
3. Once a language's **B2** phrase topics are approved, retire its collocations
   topic (next section).

---

## 7. Retiring `{es,de,tr}-b2-vocab-collocations-idioms`

Phrases is the single home for multi-word collocations; no phrase may be drilled
two ways. **One PR per language, only after that language's B2 phrase topics are
approved.** Single words and fixed single-unit expressions stay in vocab (A1
"Greetings & phrases", `expressions`, `connectors`).

1. **Capture first.** `demote:pool` has no rollback artifact. Write the approved
   exercise ids of the retiring cell to a file **in the repo** (not the
   worktree scratch, not `/tmp`), e.g. `docs/analysis/phrases-retirement/<lang>-collocations-ids.txt`
   (one id per line, `#` comments allowed), plus a dump of the topic's approved
   `vocab_target` rows (lemma, displayForm, gloss, exampleSentence, notes). Query
   prod through the Neon MCP only. Commit them.
2. **Re-home.** For each approved target that fits a phrase topic, insert it
   there as a phrase row with `source='edited'`, `status='flagged'`, `pos='phrase'`,
   and `avoid` filled from the old topic's calque notes (apply the section 3
   review checklist: an avoid entry is taught as an error). Idioms that fit no
   topic are **dropped** (idioms are a non-goal). Re-homed rows go through
   normal review and approval.
3. **Remove the curriculum entry** `<lang>-b2-vocab-collocations-idioms` from
   `packages/db/src/curriculum/{es,de,tr}.ts` and bump that language's
   `CURRICULUM_VERSION_*`. Since #816, pool draws use `inCurriculumFilter`, so
   its vocab_recall rows stop being served as soon as this deploys. Check for
   any other reference to the key (grep the repo, including theory-categories,
   book-coverage ledgers and tests) before removing.
4. **Demote the pool, after step 3 is deployed:**

   ```bash
   pnpm demote:pool --language <LANG> --cefr B2 --type vocab_recall \
     --grammar-point <lang>-b2-vocab-collocations-idioms \
     --reason pool-hygiene --ids-file <captured file>            # dry-run
   # same command plus --apply
   ```

   Use **`--reason pool-hygiene`, never `quality`**: `quality` revokes learners'
   credit for past attempts, and these rows were not defective. The ids file
   narrows on top of the cell filters and aborts on any id outside the cell, so
   a stale list cannot reach another cell. Confirm the exercise type of the cell
   with the dry-run output before applying.
5. **Stop the themed-vocab prompt proposing multi-word verb-noun collocations.**
   In `packages/ai/src/vocab-target-prompts.ts`, the generation prompt currently
   allows multi-word items as fixed expressions (`pos "phrase"`) or verbs with
   pronoun/preposition; tighten it so `phrase` means fixed expressions only and
   collocations belong to Phrases, and bump
   `VOCAB_TARGET_GENERATION_PROMPT_VERSION` (`vocab-target-generate@<date>`).
   This prompt is registered in Langfuse: after merge run `push-prompts` per
   environment (section 2). Do this once, in the first language's retirement PR.
6. **Verify:** the topic is gone from the vocab topic index, re-homed phrases
   are listed on `/phrases`, and `pnpm audit:collapse --dry-run` shows no new
   findings for the touched languages.
