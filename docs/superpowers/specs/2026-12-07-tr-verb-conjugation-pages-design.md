# Turkish verb conjugation pages — design

Date: 2026-12-07 · Status: draft for approval

## Intent

People search "gitmek conjugation", "gitmek past tense", "yemek present
continuous" because they can't produce the form. Publish one public page per
Turkish verb that answers that search immediately, then shows that the form
follows a small number of rules, and hands the visitor on to the tense theory
page and the practice drill that already exist.

**Success** is a visitor moving on to a theory page or the drill, not just a
lookup. Secondary: these pages earn indexing and links in a niche (Turkish)
where the existing public grammar pages already rank 6–10 on long-tail
queries, while ES/DE head terms are dominated by SpanishDict/Reverso/
verbformen.

Turkish first. ES/DE may follow later on the same pattern; this design does not
build for them.

## Goals

- ~50–80 Turkish verb pages at `/turkish/verbs/<infinitive>` (e.g.
  `/turkish/verbs/gitmek`), each with:
  - the verb, its English gloss, and a short hand-reviewed **"what's tricky
    about this verb"** note (gitmek → gidiyorum t→d, aorist *gider*; yemek →
    *yiyor*; etc.). This note is what makes the page more than a table.
  - one section per tense the curriculum teaches, each showing **exactly the
    cells its grammar point teaches** (see "Cells per section"), a **"How it works"**
    link to the matching public grammar page, and a **"Practice"** link to
    `/try/forms?lang=TR&level=<cefr>&point=<key>` where that point has a
    public drill.
- A `/turkish/verbs` index listing every verb page.
- **URLs keep Turkish letters** (user decision): `/turkish/verbs/görmek`,
  `/turkish/verbs/yardım-etmek` (two-word infinitives joined with `-`). The
  path segment is the lowercase Turkish infinitive, percent-encoded in links via
  `encodeURIComponent` (as `grammarTopicHref` does) and decoded in the route;
  the canonical is the same form. No ASCII-folded aliases or redirects.
  Use Turkish-locale lowercasing (`toLocaleLowerCase('tr')`, İ→i, I→ı) wherever
  a slug is derived.
- Forms produced by a **rule-based conjugation engine**, never by an LLM.
- Every page indexable: canonical URL, metadata, sitemap entries, internal
  links in both directions (grammar topic pages → example verb pages, verb
  pages → grammar topic pages).

### Tenses / moods covered (each maps to an existing grammar point)

| Section | Grammar point | Public topic slug |
|---|---|---|
| Present continuous (-Iyor) | `tr-a1-present-continuous` | `a1-present-continuous` |
| Past (-DI) | `tr-a1-dili-past` | `a1-dili-past` |
| Future (-(y)AcAk) | `tr-a1-future` | `a1-future` |
| Imperative | `tr-a1-imperative` | `a1-imperative` |
| Aorist (-r / -Ir / -Ar) | `tr-a2-aorist` | `a2-aorist` |
| Reported past (-mIş) | `tr-a2-mis-evidential` | `a2-mis-evidential` |
| Optative (-(y)A) | `tr-a2-optative` | `a2-optative` |
| Ability (aorist -(y)Abil-ir / -(y)AmA-z) + necessity (-mAlI) | `tr-a2-ability-necessity` | `a2-ability-necessity` |
| Past continuous (-Iyordu) | `tr-b1-past-continuous-iyordu` | `b1-past-continuous-iyordu` |
| Real conditional (-(I)rsA: gelirse / gelmezse) | `tr-b1-real-conditional` | `b1-real-conditional` |

All ten keys exist in `packages/db/src/curriculum/tr.ts`; public slug = key
minus `tr-` (checked during review).

### Cells per section (Claude's call, following each point's own scope)

A page must never show a form the linked "How it works" page calls wrong, so
each section shows only what its point teaches:

| Section | Persons | + | – | ? |
|---|---|---|---|---|
| Present continuous, past, future, aorist, -mIş, past continuous | all 6 | ✓ | ✓ | ✓ |
| Imperative | 2sg, 2pl (gel / gelin) | ✓ | ✓ | — |
| Optative | 1sg, 1pl (gideyim / gidelim) | ✓ | ✓ | ✓ (gideyim mi) |
| Ability (aorist only) | all 6 | ✓ yapabilirim | ✓ yapamam | ✓ yapabilir misin |
| Necessity -mAlI | all 6 | ✓ | ✓ | ✓ |
| Real conditional -(I)rsA | all 6 | ✓ | ✓ | — |

Not shown: 3rd-person -sIn imperative, formal -(y)InIz, 2nd/3rd-person
optative (the point lists *gelesin* as an error), ability in other tenses,
lazım/gerek (periphrastic, not conjugation), bare -sA (belongs to
`tr-b1-conditional-irrealis`). The builder re-reads each point's
description/examples/commonErrors before fixing a section's cells.

## Non-goals

- Spanish and German pages (later, separate design).
- A verb-specific drill ("conjugate gitmek across tenses"). Natural follow-up
  once click-through is measured; the engine makes it possible, this project
  does not build it.
- Voice (passive/causative/reciprocal) tables, compound tenses beyond -Iyordu
  (-mIştI, -AcAktI, -rdI …), participles, converbs. Could be added later as
  extra sections.
- Every Turkish verb. The list is capped so every page can be reviewed.
- Search / lookup box for arbitrary verbs.

## Anti-goals (failure even if it "works")

- **A single wrong form on a public page.** The site's pitch includes
  "academic rigour"; a wrong table costs more trust than the page earns.
- **Thin, near-duplicate pages.** Thousands of auto-generated tables would
  deepen the crawl-starvation problem (2026-12-06 GSC baseline: 262 of 333
  known URLs "discovered – not indexed", one backlink) instead of helping it.
- **Database or Lambda load from crawlers.** The 2026-11-29 Neon compute-quota
  outage came from crawlers on public pages reaching the DB. These pages must
  not touch the API at request time.
- Practice links that land on an empty drill (a point without public drill
  content).

## Constraints

- Monorepo conventions (`CLAUDE.md`): pure TS shared code lives in
  `packages/shared`; web is Next.js App Router in `apps/web`.
- `/turkish/:path*` is already in `isPublicRoute` (`apps/web/proxy.ts`), so
  `/turkish/verbs/*` is public with no middleware change. Verify, don't assume.
- All public URLs go through `apps/web/lib/public-paths.ts`; metadata through
  `publicPageMetadata` (`apps/web/lib/public-metadata.ts`), which sets the
  canonical.
- Practice links must use `tryFormsHref` + `publicLevelFor` and must only be
  rendered when the point actually has a public drill. Only 6 of the 10 points
  are `conjugationSuitable` (present-continuous, dili-past, future, aorist,
  past-continuous-iyordu, real-conditional); imperative, -mIş, optative and
  ability-necessity never get a Practice link. **Decision (Claude's call):** a
  committed allow-list in the web app, verified against prod (Neon MCP,
  read-only: approved `conjugation` rows per point) when the PR is built and
  again whenever the list changes. Drift risk is low while generation is paused
  and accepted; the `/try/forms` empty state is the fallback.
- `next build` must not call the live API (sitemap.ts, "F2"), so no build-time
  fetch of the topic list either.
- Grammar-page links must only point at topics that exist in the public list
  (an unknown slug 404s).
- Public-surface design system rules (see the public grammar pages,
  `components/public/grammar/*`): reuse `PublicHeader`, breadcrumbs, type scale;
  only offer what exists.
- Sitemap (`apps/web/app/sitemap.ts`) is `force-dynamic`; verb URLs are static
  and must be added without an API call.

## Approaches considered

**A. Rule-built forms, statically generated pages — CHOSEN.** A small Turkish
conjugation engine (pure TS in `packages/shared`) + a committed, hand-reviewed
verb list with notes; pages built with `generateStaticParams` and
`dynamicParams = false`, no API/DB at request time. Trade-off: we write and own
the engine, but Turkish morphology is regular enough to keep it small, accuracy
is testable, and crawlers can never wake the database. It also makes a future
verb-specific drill (client-side grading, no AI) possible.

**B. Same engine, served via the public API like theory pages.** Rejected: the
data is static, so Lambda + Neon add cost and recreate the crawler/compute risk
for no benefit.

**C. Tables taken from Wiktionary (kaikki) data.** Rejected as the source:
uneven Turkish coverage, CC BY-SA attribution/share-alike obligations, and no
path to a verb-specific drill. Kept as one **verification reference** for
the engine's test fixture.

**Dropped: LLM-generated tables.** A plausible-but-wrong form is exactly the
anti-goal.

## Decisions made

- Turkish only; ~50–80 verbs; verb-centred pages with teaching notes; table as
  the entry point. (User.)
- Approach A. (User.)
- Practice link → existing tense drill via `?point=`; verb-specific drill is a
  follow-up. (Proposed by Claude, accepted with the playback.)
- No LLM ever writes a form. Notes and glosses may be drafted with help but are
  hand-reviewed and committed. (Claude's call, consistent with the anti-goal.)

## The engine (`packages/shared`, e.g. `src/tr-conjugation/`)

Input: an infinitive plus a small per-verb **lexical record**; output: forms for
(tense × polarity × question × person).

Per-verb lexical record (committed data, not inferred) carries the facts rules
cannot derive reliably:

- `aorist`: `'r' | 'Ir' | 'Ar'` — polysyllabic stems take -Ir, monosyllabic take
  -Ar except the ~13 that take -r (al-, bil-, bul-, dur-, gel-, gör-, kal-,
  ol-, öl-, san-, var-, ver-, vur-). Stored explicitly per verb so no rule
  guesses.
- `softens`: whether the final stem consonant voices before a vowel
  (git- → gid-, et- → ed-, tat- → tad-; but not yap-, sat-, at-).
- special stems: `de-` / `ye-` (diyor/yiyor, diyecek/yiyecek, de-/ye- elsewhere),
  `ol-` / `et-` compounds where relevant.

Rules implemented: 4-way and 2-way vowel harmony, buffer consonants (y, n, s),
consonant assimilation of suffix-initial D/C (-DI → -tI after voiceless),
stem-final vowel deletion before -Iyor (bekle- → bekliyor), negative -mA- with
its interactions (negative aorist -mAz / 1sg -mAm / 1pl -mAyIz; -mA- + -Iyor →
-mIyor), question particle mI as a separate word with harmony and its placement
per tense (gidiyor musun, gitti mi, gider misin), person endings per tense
group (type I vs type II).

**Correctness gate (Claude's call), two layers:**

1. **Committed, hand-written fixture** (in CI): for one representative verb per
   pattern (regular back/front vowel, vowel-final stem, t→d, each -r aorist
   verb, -Ir/-Ar aorist, de-/ye-, olmak, an -etmek compound), every cell of
   every section, written from Göksel & Kerslake's rules and examples, *not*
   generated by the engine. Engine ≠ fixture fails CI.
2. **Uncommitted cross-check script** (local, run on every change to the verb
   list or engine): diffs the engine's output for every verb against
   Wiktionary/kaikki forms and writes a disagreement report. kaikki data is not
   committed (keeps CC BY-SA out of the repo). Each disagreement is resolved by
   hand: a G&K rule wins over Wiktionary; a case G&K does not settle is
   decided by the author, and if still in doubt the cell or verb is dropped
   rather than published.

## Content (`verb list`)

A committed data file (JSON or TS) with, per verb: infinitive, English gloss,
lexical record (above), CEFR band, 1–3 sentence "what's tricky" note, and
optionally one example sentence. Selection: high frequency (vocab_lemma ranks
can inform it, but the list is committed, not queried), with **every irregular
pattern represented** (all 13 -r aorist verbs, t→d verbs, de-/ye-, olmak,
etmek + a couple of `-etmek` compounds). Notes may be drafted with an LLM but
every note is reviewed by the author before merge.

## Pages

- `/turkish/verbs` — index: grouped list of verbs (e.g. by pattern: regular,
  t→d, -r aorist, special), each with gloss. Linked from the Turkish landing
  and the Turkish grammar hub.
- `/turkish/verbs/<infinitive>` — `generateStaticParams` over the list,
  `dynamicParams = false` (unknown verbs 404, no fallback render).
  Layout sketch:

  ```
  gitmek — to go                            [breadcrumb: Turkish › Verbs]
  What's tricky: t→d before a vowel (gidiyorum, gidecek) · aorist gider, not *gitir
  ─ Present continuous   [How it works →] [Practice →]
      + / – / ?   tabs or columns, 6 persons
  ─ Past (-DI) …
  …
  Related verbs: same pattern (etmek, tatmak …)
  ```
- Title / meta tuned for the search shape ("gitmek conjugation — all Turkish
  tenses", with forms in the description); canonical via `publicPageMetadata`.
- Structured data: whatever the existing grammar pages use (e.g. breadcrumb
  JSON-LD), no new schema types required.
- Internal links: each verb page links to the grammar topic per section and to
  2–4 same-pattern verbs; each relevant grammar topic page gets a small
  "conjugated examples" link row to a few verb pages (this touches the theory
  page component, which reads API data, so the verb links must come from the
  static list, keyed on topic slug).
- Sitemap: add `/turkish/verbs` and every verb URL from the static list.

## Left to the builder

- Exact file layout of the engine and data, component breakdown, how
  +/–/? is presented (tabs vs columns vs stacked) within the public design
  system.
- Final verb count within 50–80 and the exact list.
- Whether to show IPA / audio (default: no).
- Test layout, following `CLAUDE.md` testing rules.

## Open after launch

- Measure: GSC impressions/indexing for `/turkish/verbs/*`; PostHog clicks
  verb page → grammar page / drill.
- If click-through is real: verb-specific drill, ES/DE versions, more sections.
