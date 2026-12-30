# Language Drill — Project Guide

## What This Is

A serverless, AI-powered language learning app focused on **active production practice** for intermediate+ learners. The primary user is the author (learning EN/ES/TR/DE at varying levels); designed to be portfolio-quality and shareable.

Full docs: `docs/tech.md` (architecture and full tech-stack rationale), `docs/progress-tracking.md`. Deeper context: `docs/product.md` (positioning, competitive landscape, scope).

---

## Positioning

Target: **intermediate plateau** — learners past A2 who've exhausted Duolingo but can't yet speak fluently. Tagline: _"What you do between italki sessions."_

Differentiators (only powerful together):

- Forces **written and spoken production**, not multiple-choice recognition
- **Skill-based mastery tracking** (not XP/streaks/lessons) mapped to CEFR and real exams
- Designed from the start for **polyglots** — multiple languages at different levels
- Combines proven methods (spaced repetition, Cloze, Pimsleur-style audio) with AI evaluation

Out of scope: accent reduction, gamification, social features, delta learning (learn Italian via Spanish).

---

## Tech Stack

| Layer                 | Choice                                                         |
| --------------------- | -------------------------------------------------------------- |
| Web frontend          | Next.js (App Router) + TypeScript, hosted on Vercel            |
| Mobile (later)        | Expo / React Native                                            |
| Backend API           | AWS Lambda + API Gateway v2, Hono framework                    |
| IaC                   | AWS CDK (TypeScript)                                           |
| Database              | Neon (serverless Postgres) + Drizzle ORM                       |
| Cache / rate limiting | Upstash Redis                                                  |
| Auth                  | Clerk (passwordless + Google OAuth, invite codes)              |
| Storage               | S3 + CloudFront                                                |
| LLM                   | Anthropic Claude API with prompt caching; the model is set per surface (`*_MODEL` constants in `packages/ai/src/`) |
| TTS                   | AWS Polly (neural voices — EN/ES/DE/TR all supported)          |
| STT                   | AWS Transcribe (speaking exercises)                            |
| Background jobs       | EventBridge Scheduler + SQS + Lambda                           |
| Frontend monitoring   | Sentry (`@sentry/nextjs`) — frontend only; Lambda errors remain in CloudWatch |
| Monorepo              | pnpm workspaces + Turborepo                                    |

**Why a separate Lambda API (not Next.js API routes):** the mobile app needs the same backend from day one; Lambda is easier to rate-limit and meter independently of Vercel.

**Why Neon over DynamoDB:** progress tracking and spaced repetition state are relational. Neon also provides per-PR database branches for the CI pipeline.

---

## Monorepo Layout

```
apps/web          — Next.js
apps/mobile       — Expo (later)
packages/api-client — TanStack Query hooks + Zod types (shared web/mobile)
packages/db       — Drizzle schema + migrations
packages/ai       — Claude client wrapper + prompt templates
packages/shared   — Common types, constants
infra/lambda      — Hono API (AWS Lambda) + local dev server
infra/            — AWS CDK stack
```

---

## Git Worktrees

**Always create worktrees under `.claude/worktrees/<branch-slug>/`.** This is the
single canonical location.

- **Never create a worktree in the repo root** (e.g. `./feat-foo`). Root worktrees
  clutter `ls`, get mistaken for source dirs, and pollute `git status`.
- **Never write to `.claire/worktrees/`** — that path is debris from a misfiring
  agent base-path; it is not a real worktree location.
- `.claude/worktrees/` is gitignored, so worktree contents never get accidentally
  staged into the main repo.

Removing a worktree (`git worktree remove .claude/worktrees/<slug>`) deletes only
the working directory — the branch ref survives. Push branches before cleanup so
nothing is recoverable only from the worktree.

---

## Running Locally

Both servers are started from the repo root. They read `DATABASE_URL`, `ANTHROPIC_API_KEY`, and Clerk keys from `.env` (see `.env.example`).

| Command | What it does |
| --- | --- |
| `pnpm dev` | API (port 3001) + streaming-annotate Lambda (port 3002) + web (port 3000), colored output |
| `pnpm dev:api` | Local Lambda API only, loads `.env` automatically |
| `pnpm dev:stream` | Streaming-annotate Lambda only (port 3002), loads `.env` automatically |
| `pnpm dev:web` | Next.js only, points `NEXT_PUBLIC_API_URL` at `localhost:3001` and `NEXT_PUBLIC_ANNOTATE_STREAM_URL` at `localhost:3002` |
| `pnpm db:migrate` | Run Drizzle migrations |
| `pnpm db:studio` | Browse the DB in Drizzle Studio |
| `pnpm db:seed:exercises` | Seed the exercise pool (36 idempotent exercises) |
| `pnpm revalidate:cloze` | One-off CLI to re-score stored clozes through the current validator and demote failures. Dry-run by default; pass `--apply` to write. **A dry-run costs the same as an apply** — only writes are gated, so budget one pass, not two (the whole cloze pool is ~13k rows at ~$0.008/row). Narrow the sweep with `--grammar-point <key>` (repeatable, validated against the curriculum) or `--ids-file <path>` (one exercise id per line, `#` comments allowed — lets a read-only SQL pre-filter pick the rows so no token is spent outside the defect class). `--deterministic-only` runs **only** the pure checkers (answer/stem overlap any language, Turkish vowel harmony incl. standalone mI/dA clitics) — zero LLM calls, no `ANTHROPIC_API_KEY` needed, and it never overwrites a row's `quality_score` or drops its existing `flagged_reasons`. Also supports `--language`, `--cefr`, `--limit`, `--concurrency`, `--max-cost-usd`. **Validator model A/B (dry-run only):** `--validator-model <id>` / `--validator-effort <level>` re-score the rows on a candidate model instead of `VALIDATION_MODEL` — the parser refuses them with `--apply`, so a non-production validator can never write the pool; cost is priced at that model. `--verdicts-out <path>` writes one JSON line per scored row (stored status, routed status, score, flags, or `error` + `errorKind`), so two dry-runs over the same `--ids-file` can be diffed row by row. |
| `pnpm revalidate:promote` | The **promote-only** mirror of `revalidate:cloze`: re-scores already-stored `flagged` rows through the current validator and promotes the ones that now auto-approve to `manual-approved` (clearing `flagged_reasons`). It never lowers a status, and `auto-approved` / `manual-approved` / `rejected` rows are skipped entirely. Use it **only after fixing a specific validator over-flag bug** — the parser enforces that rather than trusting a comment: `--type <exercise-type>` is **required** (no pool-wide sweep by omission) and `--grammar-point <key>` (repeatable, curriculum-validated) is **required for every type except `sentence_construction`**, the one type whose whole-pool sweep is the historical PR #606 case. A dry-run costs the same as an apply (only the write is gated). Dry-run by default; `--apply` writes. Also supports `--language`, `--cefr`, `--limit`, `--concurrency`, `--max-cost-usd`. |
| `pnpm demote:pool` | One-off CLI to demote a single cell's approved exercises back out of the pool. Requires `--reason quality\|learner-flag\|duplicate\|pool-hygiene` — `quality` and `learner-flag` also revoke learners' credit for past attempts on those rows (and print a reminder to re-run `backfill:mastery`), while `duplicate` and `pool-hygiene` leave scores untouched. Supports `--limit <n>` to cap demotion at the oldest `n` matching rows (by `created_at`), leaving the rest in the pool. `--ids-file <path>` names the rows outright (one exercise id per line, `#` comments allowed — same format as `revalidate:cloze`), for a subset the other filters cannot express: `--content-ilike` reads `content_json`, so a selection driven by `coverage_tags` (`case`/`number`, a separate column) is otherwise unreachable. Ids narrow **on top of** the cell filters, so a stale worklist cannot reach another cell; the flag is mutually exclusive with `--limit` and `--content-ilike`; and any id that does not match an approved row in the named cell **aborts the run** naming the offenders, rather than silently demoting fewer rows than the file lists. Dry-run by default; pass `--apply` to write. |
| `pnpm backfill:demotion-reason` | One-off classifier filling `exercises.demotion_reason` for rows demoted before the column existed: validator/revalidator flagged reasons → `quality`, upheld learner flags → `learner-flag`, everything else → `pool-hygiene`. Dry-run by default; pass `--apply` to write. Idempotent. |
| `pnpm backfill:vocab-target-pos` | One-off tag of `vocab_target.pos` (word class) for rows authored before the column existed. Per row with `pos IS NULL`: an ES/DE article display form → `noun`; one unambiguous class from `vocab_lemma.pos_all` → that class; everything else (multi-token, no corpus match, ambiguous tags) → batched Claude classification (40/call, per language). **Dry-run still makes Claude calls** unless `--no-llm`; `--apply` writes `pos` only where it is still null. Every run writes `./backfill-runs/vocab-target-pos-<timestamp>.json`; `--out-dir <path>` sets the artifact directory (default `./backfill-runs`). Under `pnpm --filter` the default `./backfill-runs` and any relative `--out-dir` / `--revert` path resolve against `packages/db/`, and a prod `--apply` should pass an absolute `--out-dir` outside the worktree (worktree removal deletes the artifact); the artifact is written before applying and rewritten after every successful write with `writtenIds` (a run that dies partway still lists every id it wrote except the single in-flight update). `--revert <artifact> --apply` nulls exactly the rows an applied run wrote (`writtenIds`), only where `pos` still holds the planned value; refuses a dry-run artifact or one without `writtenIds`. |
| `pnpm backfill:coverage-tags` | Replays the validator over approved rows and writes `exercises.coverage_tags`. **Costs API calls even in dry-run** (only the write is gated by `--apply`), like `revalidate:cloze`. Default selection is `coverage_tags IS NULL`; `--include-partial` **also** takes rows whose tags exist but lack an axis the point's `coverageSpec` declares — the case a spec axis added *after* a cell was generated creates, where every row is tagged, none carries the new key, and `audit:collapse` reports the axis as 0-realized over sound content. `IS NULL` alone never reaches those rows (the same blind spot as the `seedWord IS NULL` guard that made the #631 variant backfill a no-op on 96% of its rows), so **scope `--include-partial` with `--grammar-point`/`--type`** or it sweeps most of the pool. Writes **merge** over existing tags, never replacing, so re-tagging can only add axes. Dry-run by default; `--apply` writes. Supports `--language`, `--cefr`, `--grammar-point`, `--type`, `--include-partial`, `--limit` (rows), `--concurrency`, `--max-cost-usd`. |
| `pnpm backfill:variant-seeds` | One-off CLI labelling the approved cloze / translation / **sentence-construction** pool of the `constructionVariants` points with the variant id each row actually realizes (SC joined 2026-08-20: `seedKindFor` has routed it to variant seeding since #652, but the legacy SC pool was unreachable, leaving those cells at zero measured coverage — which `pickVariantSeeds` reads as "nothing is covered" and answers by spreading drafts evenly) — the prerequisite for the PR #631 repass. Batches ~20 rows per Claude call within a cell (the point's variant list is the cached system block) and writes `content_json.seedWord` **keyed on the row's primary key**, never on a content pattern. A `null` classification never writes, and only `high` confidence writes unless `--min-confidence medium`. Dry-run by default; `--apply` additionally requires `--snapshot <neon-branch-id>` or an explicit `--no-snapshot`. Every run writes a replayable rollback artifact to `./backfill-runs/<name>.json`; `--revert <artifact> --apply` restores it (only the rows an applied run actually wrote). **Name every applied run** with `--name <run>` — the artifact is the only fine-grained record of its rows' original `seedWord`, so a second default-named run would clobber it; overwriting an applied artifact is refused unless `--force`. Supports `--language`, `--cefr`, `--grammar-point` (validated against the curriculum), `--max-cells N` (caps **N cells**, not rows — `--limit` is an alias, but note it means rows in `revalidate:cloze` / `backfill:coverage-tags`), `--batch-size`, `--concurrency`, `--max-cost-usd`, `--name`, `--force`. Verify with `pnpm audit:collapse --dry-run` afterwards. |
| `pnpm phrases:author` | Claude-backed authoring of curated **phrases** (curriculum kind `phrases`, stored as `vocab_target` rows with `pos='phrase'`, `variants`, `avoid`). Per umbrella: one generation call, dedupe against every phrase the language already holds, one validation call, then inserts survivors as `flagged` for human review. `--language` is required; narrow with `--level` / `--umbrella <phrases-key>` (a non-phrases key is an error); `--count` (default 25). Exactly one of `--dry-run` (prints phrases, **still makes the two Claude calls**, writes nothing) or `--apply`. A failed Claude call aborts that umbrella only, with no partial insert. |
| `pnpm eval:phrase-use` | Pre-rollout gate for phrase grading: runs the fixtures in `packages/ai/scripts/fixtures/eval-phrase-use.json` (one per `phraseUse` value: used / inflected variant / avoided / calque) through the real evaluator. Real API calls (needs `ANTHROPIC_API_KEY`); must pass (15/15 on 2026-12-11) before rollout and after any evaluation-prompt edit. |
| `pnpm backfill:mastery` | Rebuild `user_grammar_mastery` by replaying every learner's evidence — host history **and** incidental error observations. Dry-run by default; `--apply` writes; `--include-demoted` restores the pre-#629 evidence selection (the rollback path). Can **delete** rows whose every attempt was on a defect-demoted exercise. A nightly Lambda runs the same core at 03:00 UTC with a 5-row delete circuit breaker, so manual runs are only for immediate corrections. |
| `pnpm bootstrap-prompts` | Idempotently register every prompt in its `PROMPTS` manifest in Langfuse from the in-repo fallback strings. Supports `--dry-run` and `--check` (drift detection vs. live `production` label). **Create-only** — does not update prompts that already exist. |
| `pnpm push-prompts` | Push a new `production`-labeled version of every prompt that has **drifted** from the in-repo source (the update `bootstrap-prompts` can't do). Detects drift the same way `--check` does, logs each prompt's prior version as the revert target, then writes; in-sync prompts are skipped. Selects the env via `LANGFUSE_*` keys — run once per environment. Supports `--dry-run`. |
| `pnpm eval:export` | Sample evaluation traces from Langfuse over a date window and write them as items into a Langfuse dataset (joined back to `user_exercise_history` for the user answer + exercise). |
| `pnpm eval` | Run a candidate prompt against a Langfuse dataset as a Langfuse experiment (one trace per item, grouped under the dataset run), and write a quality/cost/latency summary to `./eval-runs/<runName>.json`. `--model <id>` runs the arm on a different Anthropic model than the production evaluator constant, enabling model A/Bs (cost is priced at the evaluated model). `--effort <low|medium|high|xhigh|max>` sets the arm's effort. Prints and records a `requestMode`. |
| `pnpm eval:seed` | Write hand-curated failure cases from a fixture (`scripts/fixtures/eval-hard-morphology.json` by default, or `--file <path>`) into a Langfuse dataset for `pnpm eval`. Each item's `expectedOutput` is the observed **bad** baseline, so the eval diff shows verdict movement against the recorded failure. Idempotent — dedupes on `metadata.seedKey`. |
| `pnpm eval:gen` | The **generation-quality** gate (distinct from `pnpm eval`, which only covers the answer-evaluation prompt). Compares two generation-prompt sources (`--baseline` / `--candidate`, each `repo` \| `file:<path>` \| `langfuse:<name>@<label>`) over a cell dataset (`--dataset-file`): generates N drafts per cell per arm, validates each, routes via `routeValidationResult`, and writes approval-rate / rejection-reason / flag-tag deltas to `./eval-runs/<runName>.json`. Supports `--drafts-per-cell` (default 5), `--limit`, `--max-cost-usd`, `--allow-prod`. `--pool-history` A/Bs the cell-history section: the candidate sees each cell's approved stems (read from `DATABASE_URL` — `--allow-prod` guards Langfuse, **not** the database; the local `.env` `DATABASE_URL` is the **dev** branch, so pass an explicit prod `DATABASE_URL` inline for a meaningful run), both arms get prod's seeds, and the summary adds hot-token reuse / max-Jaccard and a pre-registered verdict (ship-ready iff reuse ≤ 0.7× baseline and approval Δ ≥ −5pp). cloze / translation / sentence_construction cells only; dataset `packages/ai/scripts/fixtures/cells-pool-history.json`. `--candidate-model <id>` / `--candidate-effort <level>` change only the candidate arm's **generator** (both arms validate with the production validator); costs are priced per model and a `requestMode` is recorded. |
| `pnpm eval:gen:export` | Build a failure-prone cell dataset for `eval:gen` by sampling the lowest-approval cells from `generation_jobs` (read-only). Supports `--sample`, `--out`, `--language`, `--cefr`, `--allow-prod`. |
| `pnpm eval:fw-dedup-judge` | Measures the free-writing duplicate judge against the #757 human clusters (`docs/analysis/fw-round3-dedup-proposals-2026-10-07.json`): the judge runs once per row against the cell's other rows; row-level precision/recall against the bar (precision ≥ 0.9, recall ≥ 0.8). Reads prod content via `DATABASE_URL` (read-only; the local `.env` is the dev branch, so pass a prod URL inline). Writes `./eval-runs/<name>.json` (`passed` field). Exits 1 below the bar. ~$1–2. Supports `--limit`, `--out`, `--max-cost-usd`. `--effort <level>`; cost is priced at the judge model; records a `requestMode`. |
| `pnpm eval:fw-dedup` | Offline A/B of free-writing generation (never writes): baseline = title-only history, title dedup; candidate = the shipped `title — task` history + duplicate judge + serial outcomes + refreshed-history retries. Scored by an independent judge (`FW_DEDUP_SCORER_MODEL`, `claude-opus-4-7` — a different model from the pipeline's Opus 4.8 judge). Requires `--judge-report <abs path>` from `eval:fw-dedup-judge`. Verdict: ship-ready iff judge passed, candidate dup ≤ 5%, baseline dup ≥ 20%, approval Δ ≥ −10pp; inconclusive if baseline dup < 20%. Paths must be absolute (pnpm `--filter` runs from `packages/ai`). Reports `redundant rows` (within-arm pairs counted once) alongside the row-level duplicate rate, which flags both members of a pair. ~$3–5. |
| `pnpm eval:conversation` | The conversation quality gate. `--surface interlocutor` runs the 20 transcript prefixes in `packages/ai/scripts/fixtures/conversation-interlocutor.json` (8 scenarios, 5 ending in an unintelligible learner turn) through `generateInterlocutorReply` and checks each reply deterministically: ≤2 sentences (one leading opener such as "Buenos días." / "Sí, claro." is exempt), ≤40 words (`too-long`), ≤1 question, no English, no praise lexicon, a clarification on exactly the broken turns (`missed-clarification` / `false-clarification`), no forbidden hidden fact, and `goalsCompleted` against the hand label (ids already done are dropped first, as the route's merge does). `--surface debrief` runs the 10 transcripts in `conversation-debrief.json` (one planted `breakdown` each, followed by a clarification turn) through `generateDebriefAnalysis` and checks the top issue's kind and turn, no false flag on the listed correct register/dialect variants, ≤3 issues, and no explanation copying a 6-word span of a goal's `doneWhenEn` (`criterion-leak`). Always uses the **in-repo** prompt (drops the Langfuse keys first). Prints every reply for a human read plus pass rate, failures by label and latency p50/p95 (debrief: calls over 10 s / the route's 12 s), writes `./eval-runs/<name>.json`, exits 1 below 0.9. `--model <id>` (default: the surface's production model), `--effort <level>` (interlocutor default: `low`), `--out <name>`, `--max-cost-usd` (default 1.5). Run it for the Haiku-vs-Sonnet A/B and on every interlocutor/debrief prompt bump. Cents per run. |
| `pnpm eval:transcription` | Pre-build gate for the timed monologue drill: does speech recognition hide or invent learner mistakes? `--audio-dir <abs path>` holds recordings of the ten texts in `packages/ai/scripts/fixtures/transcription-es.json` (`01.m4a` … `10.m4a`, 60 planted mistakes) plus optional free talks (`free-1.m4a` …, with what was really said in `free-1.said.txt`). Each goes through Amazon Transcribe `TranscribeAudio`, is aligned with what was read, then through the conversation debrief (a stand-in for the future feedback prompt), once on the transcript and once on the exact text. Limits: ≤12 of 60 mistakes hidden, ≤2 false corrections, ≥8 of 10 texts with only real corrections. Exits 1 if a limit fails or a text is missing. `--misread <ids>` leaves out mistakes not read as written; `--no-feedback` skips Claude; `--region` (default `eu-central-1`); `--out <name>` (transcripts are cached under `eval-runs/<name>/`, so a rerun pays for no audio twice). Uses the AWS credential chain (`transcribe:TranscribeAudio`). Under $1 a run. **Keep recordings out of the repo — it is public.** |
| `pnpm --filter @language-drill/ai eval:validator` | Validator A/B over the arms in `scripts/eval-validator-run.ts`. `--model <id>` replaces the production validator model in the `model-only` / `both` arms (arms with a pinned `modelOverride` keep theirs); `--effort <level>` sets effort on those same unpinned arms only (pinned arms stay fixed references). `--arms <a,b>` runs a subset: for a model A/B run `--arms both` once without `--model` (the production validator: current prompt on `VALIDATION_MODEL`, Sonnet 5.5 since 2026-10-09) and once per candidate with `--model <candidate>` (~$2 per run vs ~$9 for all five arms); `prompt-only` stays pinned to Sonnet 4.6, the pre-switch reference. Errors are counted per arm by kind (`refusal`, `no_tool_call:<stop_reason>`, `other`) so `max_tokens` truncation is not mistaken for a tool skip; `eval:gen` labels malformed drafts the same way. Prints and records a `requestMode`. |
| `pnpm --filter @language-drill/ai eval:theory-validator` | Theory-validator A/B over labelled pages: `--bad-dir` (pages with known factual errors; success = not auto-approved) and `--good-dir` (repaired pages; success = approved), each a dir of `<grammar_point_key>.json` with the page under `content`. Paths must be absolute. Runs the real `validateTheoryDraft` against the current curriculum and writes `./eval-runs/<name>.json`; read-only. `--model` / `--thinking off\|adaptive` / `--effort` pick the arm, `--keys-file` narrows the pages, `--max-cost-usd` (default $10). The 2026-11-01 audit pages (`docs/analysis/theory-audit-2026-11-01/`) are the reference set. |
| `pnpm verify:model-requests` | One small real call per model family (Haiku 4.5 / 5.5, Sonnet 4.6 / 5 / 5.5, Opus 4.8 / 5.5) through `shapeToolRequest` + `extractToolUse` (`packages/ai/src/model-request.ts`); prints PASS/FAIL with each family's request mode and exits 1 on any failure. Run before any model A/B or model switch. ~$0.10. `--surfaces` instead sends each migrated surface's REAL tool schema (evaluation, validation, generation, free-writing eval, dedup, theory generation/validation, qa crafter, conversation interlocutor/hints/debrief) through `shapeToolRequest` for Sonnet 5.5 and Opus 5.5 (not Haiku 5.5, so the hints surface's production model is covered only by the per-family run) and exits 1 on any 4xx (PASS = request accepted; a reply without a tool call is reported separately) — run it before an A/B of that surface; a few cents. |
| `pnpm qa:sample` | QA spot-check of the approved pool. Samples a couple of approved exercises per grammar point, has an Opus solver craft a correct / wrong / alternative answer per exercise, runs each through the real `evaluateAnswer`, and flags (exercise→evaluator) contract defects (false-negative / false-positive / acceptableAnswers-gap) plus a secondary learner-ambiguity note to `./qa-runs/<name>.json`. A spotlight, not a gate. Supports `--language`, `--cefr`, `--per-point`, `--grammar-point`, `--type`, `--limit`, `--max-cost-usd`, `--model`, `--seed`, `--dry-run`. |
| `pnpm audit:collapse` | Read-only audit of the approved pool for **distributional collapse** — the failure neither the generator (one draft at a time) nor the validator (one draft against the spec) can see. Three signals: spec-agnostic answer-surface concentration (the metric that found PR #631's 49 collapsed points), deterministic declared-but-unrealized checks against `coverageSpec` floors and `constructionVariants` quotas, and a calibration-phase stem-monotony hint. Flagged cells get one Claude triage call returning a verdict **and the mechanism that fixes it** (`coverage-spec` / `construction-variants` / `seed-pool`); cells whose declared mechanism is simply unrealized skip triage, and known-legitimate concentrations are suppressed by the committed dismissals ledger (`packages/db/src/curriculum/collapse-dismissals.ts`). Writes JSON + markdown to `./audit-runs/`. Supports `--language`, `--cefr`, `--type`, `--grammar-point`, `--limit`, `--min-rows`, `--threshold`, `--monotony-threshold`, `--max-cost-usd`, `--dry-run`. A spotlight, not a gate. |
| `pnpm audit:gloss` | **Read-only, never writes to the pool.** Sweeps approved cloze rows carrying a learner-visible `glossEn` for spoilage — a gloss that states a rule's TRIGGER or OUTCOME (e.g. "(a current condition)" handing over `está`) instead of only conveying meaning the learner must still convert into a form. Two signals keep the ~1,568-row sweep affordable: a per-point triage call (does English even mark the distinction this point's blanks test — "The coffee is on the table" cannot leak ser/estar) that excludes a whole point when it doesn't, and a per-row judge over every row of a surviving point **plus every row carrying a parenthetical regardless of its point's verdict**, since a parenthetical can leak inside an otherwise-safe point. A failed triage call never excludes a point's rows — a missing verdict is treated as "judge them." Writes JSON + markdown to `./audit-runs/`, with a `loadBearing` row section called out separately (the offending span is the only thing forcing the reading, so trimming it would make the blank ambiguous — authoring work, not a data edit). Remedy (editing or dropping a gloss) is a separate reviewed step. Supports `--language`, `--cefr`, `--grammar-point`, `--limit`, `--max-cost-usd`, `--dry-run` (no API calls; prints a rough would-judge estimate, writes no report). A spotlight, not a gate. |
| `pnpm audit:constructions` | **Read-only, never writes to the pool.** Sweeps the approved cloze/translation pool for points whose description claims several constructions but whose pool realizes one — the PR #664 defect class, invisible to `audit:collapse` (two of its three signals read declared mechanisms a spec-less point lacks by definition; the other two are lexical, so 45 rows of one construction over 45 different nouns look diverse). Four stages: enumerate the constructions a point claims and label each must-represent vs. illustrative; classify a deterministic, seeded per-cell sample against them; flag any must-represent construction at 0 or ≤5% of classified rows; and, for confirmed findings, print a paste-ready `constructionVariants` / `coverageSpec` snippet for human review. A cell whose sampled rows are >33% unresolved reports as `enumeration-suspect` and raises **no** finding — a high unresolved rate means the construction list was wrong, not that the pool collapsed. **`--dry-run` makes no API calls and costs nothing** (unlike `revalidate:cloze` / `backfill:coverage-tags`, where a dry-run costs the same as an apply) and prints a rough dollar estimate; `--max-cost-usd` **defaults to $2**, well under a full sweep's ~$19, so an unflagged run truncates — check the `--dry-run` estimate first. `--concurrency` parallelizes classification batches **within** one cell; cells and points are still processed serially. `--max-points` caps points selected from the curriculum **before** filtering to those with an approved cell, so fewer than N may actually be examined. `--out <name>` names the run (`audit-runs/<name>.json`/`.md`), not a literal path. `--enumeration-model` overrides only the enumeration-stage model — the cost cap and every reported cost figure stay Sonnet-priced regardless, so an Opus enumeration run can silently overspend the cap; the CLI prints a warning when the flag is set. Writes JSON + markdown to `./audit-runs/`. Supports `--language`, `--cefr`, `--grammar-point`, `--type`, `--max-points` (**not** `--limit`), `--min-rows`, `--sample-per-cell`, `--seed`, `--max-cost-usd`, `--concurrency`, `--enumeration-model`, `--out`, `--check-fixture`. A spotlight, not a gate. |
| `pnpm --filter @language-drill/ai propose:coverage-spec` | LLM-assisted coverage-spec authoring (Pool Coverage Controller, Phase 2). Reads a grammar point (`--grammar-point <key>`), asks Claude to propose the 1–2 coverage axes + absolute per-value floors a diverse pool should vary along, validates the proposal, and prints a paste-ready `coverageSpec` snippet for human review + commit into the curriculum. `--with-pool-stats` grounds the proposal in the current approved distribution (read-only). In-repo prompt (not Langfuse). |
| `pnpm --filter @language-drill/ai propose:book-coverage` | LLM-assisted book-coverage ledger authoring (see `docs/superpowers/specs/2026-07-15-book-coverage-ledger-design.md`). `--book-dir <mirror> --language es\|de\|tr --emit-toc` generates the vendored TOC snapshot from the reference-grammar mirror's `index.json`; `--chapter <n>` proposes one claim/exclude/GAP decision per section of that chapter, grounded in the chapter text + the language's grammar points, and prints a paste-ready ledger fragment for human review + commit into `packages/db/src/curriculum/book-coverage/`. Ledgers registered there are enforced by `book-coverage.test.ts` (every book section accounted for; no dangling point keys). Ledger edits do **not** bump `CURRICULUM_VERSION_*`. In-repo prompt (not Langfuse). |
| `pnpm --filter @language-drill/db crosscheck:tr-conjugation` | **Report-only** cross-check of the Turkish conjugation engine (`conjugate`, behind `/turkish/verbs`) against Wiktionary, for every published cell of every `TR_VERBS` verb: `--kaikki <abs path to the kaikki.org Turkish wiktextract JSONL> --out <abs path>`. Always exits 0 once the report is written — a disagreement is a lead to check in Göksel & Kerslake (the authority), not a verdict. The kaikki data and the reports are CC BY-SA: keep both **out of the repo** (`crosscheck-runs/` is gitignored). Wiktionary has no question forms, so question cells always report as missing. The mapper is **positional**, not tag-based — wiktextract's person tags on the `tr-conj` tables are shifted — and anchors every table on its infinitive row before trusting it. |

First-time setup:

```bash
pnpm install
pnpm db:migrate
pnpm db:seed:exercises
pnpm dev
```

**In a cloud container** (Claude Code on the web) secrets are environment variables,
not a `.env` file. To reach Neon, set `NODE_USE_ENV_PROXY=1` (the container's only way
out is `HTTPS_PROXY`; `packages/db/src/client.ts` then sends the driver's WebSocket
through it) and allow the database hosts in the environment's network settings. Use
the **dev** branch URL, never production. Before the first run:
`pnpm turbo run build --filter='./packages/*'` (not a plain `pnpm build`: it also emits
`infra/lambda/dist`, whose compiled tests then fail `pnpm test`). CI forks PR databases
from dev, so try unmerged migrations on a throwaway Neon branch.

Local dev conventions:

- **Auth is bypassed in the local API.** `infra/lambda/src/dev.ts` injects `userId = dev_user_001` (override via `DEV_USER_ID`). The auth middleware skips JWT extraction when a `userId` is already set — production is unaffected. The dev server auto-upserts the user row on startup.
- **Web → local API wiring.** `pnpm dev:web` sets `NEXT_PUBLIC_API_URL=http://localhost:3001` and `NEXT_PUBLIC_ANNOTATE_STREAM_URL=http://localhost:3002` inline, overriding anything in `apps/web/.env`.
- **Streaming-annotate auth bypass.** `infra/lambda/src/annotate-stream/dev.ts` honors `DEV_USER_ID` exactly like the Hono dev server — Clerk JWT verification short-circuits to the env value when it is set.
- **Answer submission calls Claude for real.** Ensure `ANTHROPIC_API_KEY` is set — otherwise `POST /exercises/:id/submit` returns 502. Exercise retrieval works without it.

---

## Package Management

- Always use the latest stable version of packages unless there's a specific
  reason to pin (document the reason in a comment if so)
- Before installing a package, verify it is actively maintained and not deprecated
- Prefer packages with recent releases (within the last 6 months) and active
  GitHub activity
- If a package is deprecated, use the recommended replacement instead
- Avoid packages with known security vulnerabilities

---

## Prompt Editing

When editing any `*_SYSTEM_PROMPT` constant in `packages/ai/src/`, bump the
matching `*_PROMPT_VERSION` constant to today's date (`<surface>@YYYY-MM-DD`)
in the same commit. Langfuse dashboards cohort traces by `promptVersion`, so
failing to bump means old and new traces collapse into one population and
A/B-style comparisons become impossible. The version constants live alongside
each prompt and are re-exported from `packages/ai/src/index.ts`:

| Prompt file | Version constant |
|---|---|
| `prompts.ts` | `EVALUATION_SYSTEM_PROMPT_VERSION` |
| `annotate.ts` | `ANNOTATE_SYSTEM_PROMPT_VERSION` |
| `generation-prompts.ts` | `GENERATION_PROMPT_VERSION` |
| `validation-prompts.ts` | `VALIDATION_PROMPT_VERSION` |
| `theory-prompts.ts` | `THEORY_GENERATION_PROMPT_VERSION` |
| `theory-validation-prompts.ts` | `THEORY_VALIDATION_PROMPT_VERSION` |
| `read-span.ts` | `READ_SPAN_PROMPT_VERSION` |
| `free-writing-prompts.ts` | `FREE_WRITING_EVAL_PROMPT_VERSION` |
| `free-writing-generation-prompts.ts` | `FREE_WRITING_GENERATION_PROMPT_VERSION` |
| `free-writing-validation-prompts.ts` | `FREE_WRITING_GENERATION_VALIDATION_PROMPT_VERSION` |
| `free-writing-dedup-prompts.ts` | `FREE_WRITING_DEDUP_PROMPT_VERSION` |
| `writing-helper-prompts.ts` | `BRAINSTORM_PROMPT_VERSION` |
| `writing-helper-prompts.ts` | `VOCAB_BOOST_PROMPT_VERSION` |
| `writing-helper-prompts.ts` | `START_MY_PARAGRAPH_PROMPT_VERSION` |
| `conversation-interlocutor-prompts.ts` | `CONVERSATION_INTERLOCUTOR_PROMPT_VERSION` |
| `conversation-hints-prompts.ts` | `CONVERSATION_HINTS_PROMPT_VERSION` |
| `conversation-debrief-prompts.ts` | `CONVERSATION_DEBRIEF_PROMPT_VERSION` |
| `reading-generation-prompts.ts` | `READING_GENERATION_PROMPT_VERSION` |
| `dictation-prompts.ts` | `DICTATION_EVAL_PROMPT_VERSION` |
| `dictation-generation-prompts.ts` | `DICTATION_GENERATION_PROMPT_VERSION` |
| `dictation-validation-prompts.ts` | `DICTATION_VALIDATION_PROMPT_VERSION` |
| `vocab-target-prompts.ts` | `VOCAB_TARGET_GENERATION_PROMPT_VERSION` |
| `phrase-target-prompts.ts` | `PHRASE_TARGET_GENERATION_PROMPT_VERSION` |
| `phrase-target-prompts.ts` | `PHRASE_TARGET_VALIDATION_PROMPT_VERSION` |
| `word-hint-prompts.ts` | `WORD_HINT_PROMPT_VERSION` |

**Switching a surface's model.** The eleven A/B surfaces (generation, validation, answer and free-writing evaluation, dedup judge, theory generation/validation, qa-sample, conversation interlocutor/hints/debrief) build their tool, thinking and sampling fields through `shapeToolRequest` (`packages/ai/src/model-request.ts`). A model switch is a one-constant change, but run `pnpm verify:model-requests` and that surface's A/B first. Opus 5.5 / Sonnet 5.5 use `tool_choice: auto` + strict tools + a one-line instruction, so a reply without a tool call is possible; it surfaces as `NoToolCallError`.

Langfuse is now the live source for these prompts; the in-repo
`*_SYSTEM_PROMPT` constant is the fallback. Bumping
`*_SYSTEM_PROMPT_VERSION` is still required (drives the fallback cohort tag
and signals reviewers that the local fallback also changed).

Editing the in-repo constant alone is **not enough** — the runtime fetches
the body from Langfuse, so a merged prompt edit keeps serving the old body
until you mirror it. `bootstrap-prompts` won't help here (it's create-only).
After merging a prompt change, sync each environment's Langfuse project from
the in-repo source:

```bash
# Pull the target env's Langfuse creds from Secrets Manager (region is
# eu-central-1; prefix `language-drill/` for prod, `language-drill-dev/` for dev).
PK=$(aws --region eu-central-1 secretsmanager get-secret-value \
  --secret-id language-drill/LANGFUSE_PUBLIC_KEY --query SecretString --output text)
SK=$(aws --region eu-central-1 secretsmanager get-secret-value \
  --secret-id language-drill/LANGFUSE_SECRET_KEY --query SecretString --output text)

# Preview, then apply. Inline creds bypass `.env`; only drifted prompts push.
LANGFUSE_PUBLIC_KEY="$PK" LANGFUSE_SECRET_KEY="$SK" LANGFUSE_BASE_URL=https://cloud.langfuse.com \
  pnpm --filter @language-drill/ai push-prompts --dry-run
LANGFUSE_PUBLIC_KEY="$PK" LANGFUSE_SECRET_KEY="$SK" LANGFUSE_BASE_URL=https://cloud.langfuse.com \
  pnpm --filter @language-drill/ai push-prompts

# Confirm in sync (exit 0 = no drift). Repeat the whole block for dev.
LANGFUSE_PUBLIC_KEY="$PK" LANGFUSE_SECRET_KEY="$SK" LANGFUSE_BASE_URL=https://cloud.langfuse.com \
  pnpm --filter @language-drill/ai bootstrap-prompts --check
```

The runtime picks up the new body within ~5 min (Lambda module-scope cache
TTL). To revert, re-point the `production` label at the prior version
(logged by `push-prompts`) in the Langfuse dashboard.

For a generation/validation bug that needs a prompt update **and** a
re-pass over the existing exercise pool, follow
[`docs/runbooks/prompt-update-and-revalidate.md`](docs/runbooks/prompt-update-and-revalidate.md).

For the different problem where every row is individually valid but the pool is
collectively narrow — one construction, one axis combination, or one scene —
follow [`docs/runbooks/pool-diversity-sweep.md`](docs/runbooks/pool-diversity-sweep.md).
It covers the audit → triage → author → deploy → label → demote → verify
sequence, the three distinct defect classes (and which tool can see which), and
the rejection taxonomy that keeps roughly a quarter of audit findings from being
acted on wrongly.

---

## Pre-Push Checks

Before pushing to GitHub, **always** run the full suite from the repo root and confirm zero failures:

```bash
pnpm lint        # ESLint across all packages
pnpm typecheck   # tsc --noEmit across all packages
pnpm test        # Vitest across all packages
```

Do not push if any of these fail. Fix issues locally first.

---

## Testing

- Each spec task includes its tests, and they pass before the task is marked
  complete or the next one starts
- Add tests to the existing test file for that module, don't create
  orphaned test files
- Report any failing test by name, with a proposed fix

### End-to-end (Playwright)

The E2E suite lives in `apps/web/e2e/` and runs via
`pnpm --filter @language-drill/web test:e2e`. Default project is
`authenticated` (tests start already signed in via the shared
storageState produced by `auth.setup.ts`); only smoke tests that
exercise the Clerk-hosted sign-in surface should use the
`unauthenticated` project. Full guide: `docs/testing.md`.

### Verifying UI/animation changes in a browser

Use `pnpm --filter @language-drill/web shoot --route <path>` to render an
authenticated screen with seeded content and capture a screenshot (or
`--animate` for a frame sequence) to `apps/web/e2e/.shots/`. The dashboard
landing is `/home` (`/` is the public marketing page, which redirects to `/home`
when signed in). This reuses the `auth.setup.ts` storageState, so it does **not**
hit the Clerk dev-browser handshake loop that blocks `localhost:3000` in the
connected Chrome. Connected Chrome is for the deployed Vercel preview, not
localhost. Full guide: `docs/testing.md` → "Verifying UI changes in a browser".

---

## Progress Tracking Model

The core differentiator. Full design: `docs/progress-tracking.md`.

> **As-shipped differs from the vision below.** The bullets here describe design
> intent; the live system is narrower (grammar-point mastery only, no competency /
> macro-skill rollups, no CEFR probability distribution, no read-time Ebbinghaus decay).
> See the "Implementation status" section of `docs/progress-tracking.md` for what's
> actually built vs. roadmap, with the source-of-truth files.

**Spine: CEFR (A1–C2).** All progress maps here; exam readiness (IELTS, DELE, Goethe, YDS) is derived automatically.

**3-layer skill taxonomy:**

1. **Macro-skills** — Listening, Reading, Writing, Speaking (maps to exam sub-scores)
2. **Enabling competencies** — vocabulary breadth/depth, grammar accuracy/range, discourse, pragmatics, phonology
3. **Grammar points** — individual rules per language, each tagged to a CEFR level, individually tracked

**Measurement principles:**

- Claude evaluates free-form answers and returns structured JSON scores per dimension
- Mastery score `[0,1]` + confidence value per competency; updated via simplified Bayesian rule
- Harder exercises produce stronger signals; recency-weighted; decays over time (Ebbinghaus)
- CEFR estimate is a probability distribution, not a hard level; shown with confidence interval
- **Evidence-based, not time-based** — lesson count is irrelevant

**Key UI elements:** skill radar chart, grammar mastery map (grid of grammar points, green/yellow/red), vocabulary frequency coverage, exam readiness panel (opt-in).

**What we never show:** streaks, XP, lesson completion counts.

---

## Content Strategy

- **Pre-generated pool (default):** background Lambda batches exercises per `(language, skill, difficulty)` using Claude, TTS via Polly → stored in S3 + Postgres. Reused across all users. Dramatically reduces AI cost.
- **Real-time AI (metered):** answer evaluation, explanations, custom exercise creation, level assessment. Rate-limited per user via Upstash Redis counters.
- **Prompt caching:** system prompts (language profile + exercise format) are cached with Anthropic — ~80% cost reduction on prompt tokens within a session.
- **Phrases:** curated collocations and situational phrases per topic (curriculum kind `phrases`), stored as `vocab_target` rows with `pos='phrase'` plus `variants` / `avoid`. Learners study a topic's list at `/phrases` (`apps/web/app/(dashboard)/phrases/`) and drill it as English→target translation; the phrase is the target, a correct workaround is accepted but earns no phrase credit, and an `avoided` verdict earns no mastery credit. Authored with `pnpm phrases:author`, gated by `pnpm eval:phrase-use`. Phrases is the single home for multi-word collocations. Rollout and the collocations-topic retirement: [`docs/runbooks/phrases-rollout.md`](docs/runbooks/phrases-rollout.md).

---

## Access Control & Monetization

Invite codes are a **usage perk, not a gate**: anyone can sign up free, and an
invite code (or admin status) unlocks a 10× daily limit. This is the stand-in
for paid subscriptions until billing is possible; a future Stripe `'pro'` tier
maps to the same boosted limits.

- **Tiers** — stored on `users.plan` (`'free'` / `'boosted'`). Effective plan is
  resolved at request time as `isAdmin(userId) || users.plan === 'boosted'`, so
  admins (listed in the `ADMIN_USER_IDS` env var) are always boosted without a DB
  write. Redeeming a code (`POST /invites/redeem`) sets `plan = 'boosted'`.
- **Per-bucket daily limits** (single source of truth: `infra/lambda/src/usage/limits.ts`).
  Each AI feature meters a **separate** bucket; boosted = 10× each:

  | Bucket (`usage_events.event_type`) | Endpoint | Free | Boosted |
  |---|---|---|---|
  | `ai_evaluation` | `POST /exercises/:id/submit` | 50/day | 500/day |
  | `read_annotation` (skim) | `POST /read/annotate` | 50/day | 500/day |
  | `read_span_annotation` (deep) | `POST /read/annotate-span` | 150/day | 1500/day |
  | `read_tts` | `POST /read/:entryId/audio` | 50/day | 500/day |
  | `text_generation` | `POST /read/generate` | 20/day | 200/day |
  | `writing_helper` | `POST /exercises/:id/brainstorm`, `/vocab-boost`, `/start-my-paragraph` | 50/day | 500/day |
  | `translation_word_hint` | `POST /exercises/:id/word-hints` | 50/day | 500/day |
  | `phrase_tts` | `POST /exercises/:id/submissions/:submissionId/audio` | 100/day | 1000/day |
  | `conversation` | `POST /conversations` (one per session started) | 5/day | 50/day |

- **Global AI cost brakes** (`infra/lambda/src/usage/global-capacity.ts`, env-driven,
  checked before the per-user cap; both default off):
  - `AI_KILL_SWITCH=on` — hard-stops AI for all non-admins (emergency brake; you keep working).
  - `AI_GLOBAL_DAILY_CAP=<int>` — soft cap: once total AI events in the trailing 24h
    reach it, **free** users get `503 GLOBAL_CAPACITY` while boosted/admin keep going.
  Wired into the API + annotate-stream Lambdas via CDK (`aiKillSwitch` / `aiGlobalDailyCap` stack props).
- **Admin** — generate / list / revoke codes via `POST|GET /admin/invites` (+ `/:id/revoke`),
  gated by `ADMIN_USER_IDS`; the web admin page is at `/admin/invites`. Codes are
  canonical uppercase 8-char alphanumeric. `GET /me` returns the caller's plan,
  limits, and today's usage.
- `/admin/labeling` — hand-label evaluator output on real submissions. Only the
  `random` stratum may be quoted as a quality rate; never blend it with `targeted`.
  See `docs/superpowers/specs/2026-09-29-evaluator-labeling-design.md`.
- `/spanish/grammar`, `/german/grammar`, `/turkish/grammar` (+ `/<lang>/grammar/<topic-id>`)
  — the public, unauthenticated theory library: 312 server-rendered pages served from
  `GET /public/theory/*`. Only 38 topics have a public conjugation drill, so the
  per-topic pill on the index is load-bearing — never promise a drill on a topic page
  without `hasConjugationDrill`. See
  `docs/superpowers/specs/2026-10-04-public-theory-pages-design.md`.
- `/turkish/verbs` (+ `/turkish/verbs/<verb>`) — public Turkish verb conjugation
  pages: an index plus 72 statically generated verb pages (`dynamicParams = false`),
  rendered at build time from committed data (`TR_VERBS` / `conjugate` in
  `@language-drill/shared`) — no API call at request time. See
  `docs/superpowers/specs/2026-12-07-tr-verb-conjugation-pages-design.md`.
- **Later:** Stripe subscriptions add a paid `'pro'` tier (same boosted limits) for
  users without an invite.
- Bot protection: Clerk at signup; per-user daily caps on the AI endpoints.

> Note: the gate-era `infra/lambda/src/middleware/invite.ts` (`403 NO_INVITE`) is
> dead code — it was never mounted. The Clerk webhook no longer auto-claims invites.

> **The public drill is the one exception to "every surface needs an account."**
> `GET /public/conjugation/set` (`/try/conjugation` on the web) carries no
> `authMiddleware`, no per-user or per-bucket usage metering, and makes no AI
> call — client-side grading means there is nothing to meter. Its only cost
> ceiling is the module-scope pool cache (5-min TTL, plus a 20s negative entry
> so a failing database is not re-queried at the open-web request rate), not the
> invite/plan system above.
>
> **Rate limiting:** `GET /public/{proxy+}` carries an API Gateway stage route
> throttle (20 rps / 50 burst), which is the only layer that rejects anonymous
> traffic before the Lambda is invoked. The bucket is **shared across all
> anonymous callers, not per-IP** — a scraper above the limit will 429 real
> visitors too. API Gateway v2 has no per-IP setting and WAF does not attach to
> HTTP APIs, so per-IP fairness would have to run inside the Lambda, after the
> invocation is already paid for; that is a deliberate follow-up, not an
> oversight.
>
> The throttle's `RouteSettings` entry **must** keep its explicit stage→route
> `DependsOn` (`addRouteThrottling` in `infra/lib/constructs/api-gateway.ts`). A
> `RouteSettings` key must name a route that already exists, and without the
> dependency CloudFormation updates the stage first: that failed PR #740's prod
> deploy with `Unable to find Route by key GET /public/{proxy+}`, then failed the
> rollback on the same resource and left the stack in `UPDATE_ROLLBACK_FAILED`,
> blocking every later deploy until a manual
> `continue-update-rollback --resources-to-skip`. `cdk synth`, the snapshot test
> and `hasResourceProperties` all passed on the broken version — they validate the
> template, not deployability — so **changes to stage route settings must be
> proven against the dev stack (`pnpm --filter @language-drill/infra deploy:dev`)
> before merging.**

---

## CI/CD

```
PR  → lint + typecheck + tests
    → Neon branch created (ephemeral DB)
    → Drizzle migrate on branch
    → Vercel preview deploy

Merge → Drizzle migrate (production Neon)
      → CDK deploy (Lambda + API Gateway + S3 + SQS) — waits for migrate
      → Vercel production deploy — waits for CDK
      → Neon branch deleted (cleanup workflow)
```

All infra via CDK — no console click-ops. Migrations are forward-only.

### Environment matrix

Production and dev share the same code via a single `LanguageDrillStack` class instantiated twice in `infra/bin/app.ts`; data, auth, and runtime resources are isolated per env.

| Service | Production | Dev |
|---|---|---|
| API domain | `api.langdrill.app` | `api-dev.langdrill.app` |
| CDK stack name | `LanguageDrillStack` | `LanguageDrillStack-dev` |
| Neon branch | `production` | `dev` |
| Clerk instance | prod (`pk_live_*`, `sk_live_*`) | dev (`pk_test_*`, `sk_test_*`) |
| AWS Secrets Manager prefix | `language-drill/` | `language-drill-dev/` |
| Vercel env scope | Production | Preview |

### Production domain: `langdrill.app`

| Service | Domain | DNS |
|---|---|---|
| Frontend (Vercel) | `langdrill.app`, `www.langdrill.app` | CNAME → `cname.vercel-dns.com` |
| API (Lambda + API Gateway) | `api.langdrill.app` | CNAME → API Gateway custom domain |
| Auth (Clerk) | `clerk.langdrill.app`, `accounts.langdrill.app` | CNAMEs from Clerk dashboard |

DNS is managed in **Cloudflare** (registrar + DNS). All records are **DNS-only** (grey cloud) — Vercel, AWS, and Clerk handle their own TLS.

### API Gateway auth architecture

- JWT authorizer (Clerk) is applied **per-route** on API methods (GET/POST/PUT/PATCH/DELETE)
- OPTIONS routes have **no authorizer** (CORS preflight doesn't carry tokens)
- `/webhooks/clerk` has **no authorizer** (uses SVIX signature verification instead)
- CORS is handled in **Hono middleware** (not API Gateway) to support wildcard matching for `*.vercel.app` preview deploys
- The `POST /read/annotate` endpoint is served by a **separate** Lambda Function URL with `InvokeMode: RESPONSE_STREAM` (not API Gateway) because the response is SSE. JWT verification happens inside that Lambda via `@clerk/backend`. The Function URL is exposed by CDK as the `AnnotateStreamUrl` CloudFormation output and synced into Vercel as `NEXT_PUBLIC_ANNOTATE_STREAM_URL` by `.github/workflows/deploy.yml`.
- **Free-writing submits** (`POST /exercises/:id/submit` for `free_writing`) are served by a **second** Function URL (`EvalSubmit`, `InvokeMode: BUFFERED`, 300s timeout) because grading an essay takes ~50s and API Gateway HTTP API hard-caps integrations at 30s — behind API Gateway every essay submit timed out. The handler (`infra/lambda/src/eval-submit/handler.ts`) mounts the same Hono `exercises` router, allow-lists only the submit path, verifies the Clerk JWT itself (same verifier as annotate-stream) and answers CORS via Hono's origin matching *before* the JWT gate, so a 401 stays readable. URL is the `EvalSubmitUrl` CFN output, synced as `NEXT_PUBLIC_EVAL_SUBMIT_URL`; when unset (local dev) the web falls back to `NEXT_PUBLIC_API_URL`. Its logs are in the `EvalSubmit` log group, not the API's. If you raise `FREE_WRITING_EVAL_REQUEST_TIMEOUT_MS`/`MAX_RETRIES` in `@language-drill/ai`, keep `EVAL_SUBMIT_TIMEOUT_SECONDS` ≥ timeout × (1 + retries).

### Required secrets

**AWS Secrets Manager** (runtime values for Lambda):

| Secret name | Source |
|---|---|
| `language-drill/DATABASE_URL` | Neon connection string |
| `language-drill/CLERK_SECRET_KEY` | Clerk dashboard → API Keys |
| `language-drill/CLERK_WEBHOOK_SECRET` | Clerk dashboard → Webhooks |
| `language-drill/ANTHROPIC_API_KEY` | Anthropic console |
| `language-drill/UPSTASH_REDIS_REST_URL` | Upstash console → REST API tab |
| `language-drill/UPSTASH_REDIS_REST_TOKEN` | Upstash console → REST API tab |
| `language-drill/LANGFUSE_PUBLIC_KEY` | Langfuse console → Project Settings → API Keys |
| `language-drill/LANGFUSE_SECRET_KEY` | Langfuse console → Project Settings → API Keys |
| `language-drill/RESEND_API_KEY` | Resend console → API Keys |

**GitHub Actions secrets** (production deploy-time credentials; `.github/workflows/` also uses `*_DEV`, E2E and Neon secrets):

| Secret | Purpose |
|---|---|
| `AWS_ACCESS_KEY_ID` | IAM user for CDK deploy |
| `AWS_SECRET_ACCESS_KEY` | IAM user for CDK deploy |
| `AWS_REGION` | e.g. `eu-central-1` |
| `CLERK_ISSUER_URL` | Clerk production instance URL (e.g. `https://clerk.langdrill.app`) |
| `CLERK_AUDIENCE` | Leave empty — defaults to `language-drill` |
| `API_DOMAIN_NAME` | `api.langdrill.app` (optional — omit to skip custom domain) |
| `VERCEL_TOKEN` | From vercel.com/account/tokens |
| `VERCEL_ORG_ID` | From Vercel dashboard |
| `VERCEL_PROJECT_ID` | From Vercel dashboard |
| `DATABASE_URL` | Production Neon connection string — used by `deploy.yml` to apply Drizzle migrations before CDK + Vercel deploy |
| `ADMIN_USER_IDS` | Admin user ids passed to the production deploy |

**Vercel environment variables:**

| Variable | Production | Preview |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_...` (prod Clerk) | `pk_test_...` (dev Clerk) |
| `CLERK_SECRET_KEY` | `sk_live_...` (prod Clerk) | `sk_test_...` (dev Clerk) |
| `NEXT_PUBLIC_API_URL` | `https://api.langdrill.app` | `https://api.langdrill.app` |
| `NEXT_PUBLIC_ANNOTATE_STREAM_URL` | auto-synced from `LanguageDrillStack` CFN output | auto-synced from `LanguageDrillStack-dev` CFN output |
| `NEXT_PUBLIC_SENTRY_DSN` | prod Sentry project DSN | dev Sentry project DSN |
| `SENTRY_AUTH_TOKEN` | server-only; from Sentry → Settings → Auth Tokens (scopes: `project:releases`, `project:write`) | same token |
| `SENTRY_ORG` | Sentry org slug | same |
| `SENTRY_PROJECT` | Sentry project slug | same |
| `NEXT_PUBLIC_LANGFUSE_TRACE_URL_TEMPLATE` | prod Langfuse traces-URL template with `{cellKey}` placeholder (admin deep-link; unset → link hidden) | dev Langfuse traces-URL template with `{cellKey}` placeholder |

### Observability boundaries

Sentry covers browser, React render, and Next.js server-side / edge errors in `apps/web`. **Lambda API errors stay in CloudWatch**; **LLM call traces stay in Langfuse**; **email send failures stay in CloudWatch** (send and dispatcher Lambdas). The tools do not overlap — when triaging an incident, pick the inbox that matches the runtime where the error originated. See `docs/runbooks/email-dns-setup.md` for email setup and troubleshooting.

Traces reach Langfuse over OpenTelemetry (`packages/ai/src/observability.ts`), on whenever both `LANGFUSE_*` keys are set; `LANGFUSE_TRACING_ENABLED=false` stops them but keeps prompt fetching. If Langfuse rejects traces, the Lambda logs one `[observability] Langfuse trace export failed` warning per cold start: check for it when dashboards go quiet.

> **Where the API Lambda actually logs.** The Hono API handler (`LambdaConstruct`) writes to an **explicit** CloudWatch log group, **not** the default `/aws/lambda/<function-name>` one. Look in `LanguageDrillStack-LambdaLogGroup*` (prod) / `LanguageDrillStack-dev-LambdaLogGroup*` (dev), e.g. via `aws logs tail "$(aws logs describe-log-groups --query "logGroups[?contains(logGroupName,'LanguageDrillStack-LambdaLogGroup')].logGroupName" --output text)" --since 30m`. The legacy `/aws/lambda/LanguageDrillStack-LambdaHandler*` group is **orphaned** — it stopped receiving events when the explicit group was introduced, so an empty/stale view there does **not** mean logging is broken (it misled a prod incident triage once). Caught handler throws return a 500 via Hono but leave the Lambda `Errors` metric at 0 — confirm an incident from API-Gateway `5xx` + Lambda `Invocations` metrics, then read the explicit log group.

> **Requests that never reach the Lambda.** On routes that have the JWT authorizer,
> unauthenticated requests are rejected *before* the handler runs.
> They emit no Lambda metric and write nothing to the log group above; they exist
> only as `AWS/ApiGateway 4xx` and in the **access log group**
> (`LanguageDrillStack-ApiGatewayAccessLogs*`, one JSON object per request).
> **Triage by `path` + `ip`, not by `errorResponseType`:** every method routes
> through `/{proxy+}`, so a scan for `/.env` reports `UNAUTHORIZED` exactly like an
> expired session, and `NOT_FOUND` essentially never appears. One ip spraying
> secret paths (`/.env`, `/gcp-key.json`, `/actuator/*`) behind a rotating set of
> spoofed crawler user agents is a credential sweep; it reaches nothing.
>
> `/public/*` has no authorizer, so anonymous traffic there, scanner probes
> included, reaches the Lambda and logs normally; an unmatched sub-path gets
> Hono's 404 and costs a real invocation. Filter the access log by `path` first,
> then compare per-hour API-Gateway `Count` with Lambda `Invocations`:
>
> - Authenticated or public use: `Count ≈ Invocations`, `4xx ≈ 0`.
> - Rejected at the authorizer: `Count == 4xx`, `Invocations == 0` (and no CORS
>   preflight, so it is not a browser).
> - Probes under `/public/*`: `Invocations > 0` together with `4xx`.
>
> Alarms on the shared SNS topic: any `5xx` on **both** stacks, and
> `4xx >= 200/hour` on **prod only** — dev has no real users, so a dev 4xx spike
> can only mean background scanning (`enableApiClientErrorAlarm` in
> `infra/bin/app.ts`).

### Clerk JWT setup

The Clerk production instance must have a **JWT template** named `api` with these claims:

```json
{
  "aud": "language-drill",
  "sub": "{{user.id}}"
}
```

The frontend requests tokens via `getToken({ template: 'api' })`. API Gateway validates the JWT against Clerk's JWKS endpoint.

A **webhook** must be configured in Clerk pointing to `https://api.langdrill.app/webhooks/clerk` (subscribe to `user.created` **and** `user.deleted`). `user.created` creates the user row on signup; `user.deleted` deletes it (FK cascades sweep all dependent rows — right-to-erasure).

---

## Phase Plan

- **Phase 0**: monorepo scaffold, CDK skeleton, Neon schema v1, Clerk auth, CI/CD, invite codes
- **Phase 1**: core exercises (cloze, translation, vocab recall), Claude eval pipeline, pre-generation Lambda, SM-2 spaced repetition, progress dashboard
- **Phase 2**: audio — listening exercises (Polly), speaking (MediaRecorder → Transcribe → Claude)
- **Phase 3**: personalization (interests/profession), "app decides" playlist mode, level assessment
- **Phase 4**: Stripe + usage tiers, Expo mobile app, push notifications

---

## Key Decisions Already Made — Don't Revisit Without Good Reason

- Separate Lambda backend (not Next.js API routes)
- Neon over DynamoDB or Aurora
- Clerk over Auth.js / Cognito
- CEFR as the single progress spine (not custom scoring)
- Pre-generate content pool rather than generate-on-demand per user
- No streaks, XP, or gamification
