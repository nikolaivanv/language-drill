# Turkish Verb Conjugation Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish statically generated `/turkish/verbs` and `/turkish/verbs/<infinitive>` pages whose conjugation tables come from a rule-based Turkish engine, each linking to the existing grammar pages and public drill.

**Architecture:** A pure-TS conjugation engine plus a committed, hand-reviewed verb list live in `packages/shared/src/tr-conjugation/`. The Next.js app renders the pages at build time (`generateStaticParams`, `dynamicParams = false`) with no API or DB call. A local, uncommitted-data cross-check script diffs the engine against Wiktionary (kaikki) forms.

**Tech Stack:** TypeScript, Vitest, Next.js App Router (apps/web), Testing Library, tsx (scripts).

**Spec:** `docs/superpowers/specs/2026-12-07-tr-verb-conjugation-pages-design.md`

## Global Constraints

- Forms are never produced by an LLM. Notes/glosses may be LLM-drafted but are reviewed by the author before merge.
- Each section shows **exactly** the cells in the spec's "Cells per section" table; nothing else.
- No request-time API/DB call from the verb pages; `next build` must not call the live API either.
- URLs keep Turkish letters: `/turkish/verbs/görmek`, `/turkish/verbs/yardım-etmek`; links built with `encodeURIComponent`; slugs derived with `toLocaleLowerCase('tr')`. No ASCII aliases or redirects.
- All public URLs via `apps/web/lib/public-paths.ts`; metadata via `publicPageMetadata`.
- Practice link only for the 6 points: `tr-a1-present-continuous`, `tr-a1-dili-past`, `tr-a1-future`, `tr-a2-aorist`, `tr-b1-past-continuous-iyordu`, `tr-b1-real-conditional` — and only if Task 3's prod check confirms approved `conjugation` rows.
- Verb list size 50–80; every pattern represented (all 13 -r aorist verbs: al-, bil-, bul-, dur-, gel-, gör-, kal-, ol-, öl-, san-, var-, ver-, vur-; t→d verbs; de-/ye-; olmak; etmek + ≥2 -etmek compounds).
- Pre-push: `pnpm lint && pnpm typecheck && pnpm test` from repo root, zero failures.

## Review Focus

1. **Non-ASCII slug round-trip** — `/turkish/verbs/görmek` must render whether Next hands the param raw or percent-encoded; an unknown slug 404s. Test in Task 6.
2. **Turkish dotted/dotless i** — harmony and casing on `ı`/`i` stems (ısınmak → ısınıyorum, içmek → içiyorum; slug of `İçmek` is `içmek`). Test in Tasks 1 and 4.
3. **Question-particle placement differs by tense** — `gittin mi` (past) but `gidiyor musun` (present) and `gidiyorlar mı` (3pl); `gidiyor muydum` in past continuous. Test in Task 2.
4. **Compound verbs keep their nominal part in every cell, including questions and negatives** — `yardım etmiyor musun`. Test in Task 2.
5. **Practice link must not appear for non-drillable sections** (imperative, -mIş, optative, ability/necessity). Test in Task 6.

---

### Task 1: Engine types and phonology

**Files:**
- Create: `packages/shared/src/tr-conjugation/types.ts`
- Create: `packages/shared/src/tr-conjugation/phonology.ts`
- Test: `packages/shared/src/tr-conjugation/phonology.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type TrPerson = '1sg' | '2sg' | '3sg' | '1pl' | '2pl' | '3pl';
  export type TrPolarity = 'pos' | 'neg';
  export type TrSectionId =
    | 'present-continuous' | 'past' | 'future' | 'imperative' | 'aorist'
    | 'reported-past' | 'optative' | 'ability' | 'necessity'
    | 'past-continuous' | 'real-conditional';
  export type TrAoristClass = 'r' | 'Ir' | 'Ar';
  export interface TrVerbLexeme {
    infinitive: string;          // 'gitmek', 'yardım etmek'
    aorist: TrAoristClass;       // stored, never inferred
    softens: boolean;            // git- → gid- before a vowel
    special?: 'de' | 'ye';       // diyor/yiyor, diyecek/yiyecek
  }
  ```
- Produces (`phonology.ts`):
  - `splitCompound(infinitive: string): { prefix: string; verb: string }` — `'yardım etmek'` → `{ prefix: 'yardım ', verb: 'etmek' }`; `'gitmek'` → `{ prefix: '', verb: 'gitmek' }`.
  - `stemOf(verb: string): string` — strips `-mek/-mak`.
  - `lastVowel(s: string): string | null`
  - `harmony2(s: string): 'e' | 'a'` and `harmony4(s: string): 'i' | 'ı' | 'u' | 'ü'`
  - `isVoiceless(ch: string): boolean` — `f s t k ç ş h p`
  - `attach(base: string, suffix: string): string` — resolves archiphonemes in `suffix` against `base`: `A` (2-way), `I` (4-way), `D` (d/t after voiceless), `C` (c/ç after voiceless), `(y)`/`(n)`/`(s)` buffers kept after a vowel, dropped after a consonant, `(I)` dropped after a vowel.
  - `soften(stem: string): string` — final `t→d`, `k→ğ`, `p→b`, `ç→c` (used only when `lexeme.softens`).

- [ ] **Step 1: Write the failing tests** in `phonology.test.ts`:
  ```ts
  expect(splitCompound('yardım etmek')).toEqual({ prefix: 'yardım ', verb: 'etmek' });
  expect(stemOf('gitmek')).toBe('git'); expect(stemOf('okumak')).toBe('oku');
  expect(harmony4('ısın')).toBe('ı'); expect(harmony4('iç')).toBe('i');
  expect(harmony4('gör')).toBe('ü'); expect(harmony4('oku')).toBe('u');
  expect(attach('git', 'DI')).toBe('git' + 'ti');   // gitti
  expect(attach('gel', 'DI')).toBe('geldi');
  expect(attach('oku', '(y)AcAk')).toBe('okuyacak');
  expect(attach('gel', '(y)AcAk')).toBe('gelecek');
  expect(attach('iç', 'Iyor')).toBe('içiyor');
  expect(attach('ısın', 'Iyor')).toBe('ısınıyor');
  expect(soften('git')).toBe('gid');
  ```
- [ ] **Step 2:** Run `pnpm --filter @language-drill/shared test -- phonology` → FAIL (module not found).
- [ ] **Step 3:** Implement `types.ts` and `phonology.ts` with the signatures above. Vowel sets: back `a ı o u`, front `e i ö ü`; rounded `o u ö ü`. Never use `toLowerCase()` without the `'tr'` locale.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Commit `feat(shared): Turkish conjugation phonology helpers`.

---

### Task 2: Conjugation engine with hand-written G&K fixture

**Files:**
- Create: `packages/shared/src/tr-conjugation/conjugate.ts`
- Create: `packages/shared/src/tr-conjugation/sections.ts`
- Create: `packages/shared/src/tr-conjugation/index.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from './tr-conjugation';`)
- Test: `packages/shared/src/tr-conjugation/conjugate.test.ts`
- Test fixture: `packages/shared/src/tr-conjugation/fixture.ts`

**Interfaces:**
- Consumes: Task 1 types and helpers.
- Produces (`sections.ts`):
  ```ts
  export interface TrSectionSpec {
    id: TrSectionId;
    title: string;               // 'Present continuous (-Iyor)'
    grammarPointKey: string;     // 'tr-a1-present-continuous'
    topicSlug: string;           // 'a1-present-continuous'
    cefr: 'A1' | 'A2' | 'B1';
    persons: TrPerson[];
    hasQuestion: boolean;
  }
  export const TR_SECTIONS: readonly TrSectionSpec[]; // page order = spec table order
  ```
  Values exactly as the spec's two tables: imperative `persons: ['2sg','2pl'], hasQuestion: false`; optative `['1sg','1pl'], true`; real-conditional all 6, `false`; ability and necessity both `grammarPointKey: 'tr-a2-ability-necessity'`, all 6, `true`; the six finite tenses all 6, `true`.
- Produces (`conjugate.ts`):
  ```ts
  export function conjugate(
    lex: TrVerbLexeme, section: TrSectionId, person: TrPerson,
    polarity: TrPolarity, question: boolean,
  ): string;  // throws RangeError for a cell the section does not show
  ```
- Produces (`index.ts`): re-exports types, `TR_SECTIONS`, `conjugate`, and (Task 4) `TR_VERBS`, helpers.

- [ ] **Step 1: Write `fixture.ts` by hand from Göksel & Kerslake** — NOT by running the engine. Shape: `Record<infinitive, { lexeme: TrVerbLexeme; cells: Array<[TrSectionId, TrPerson, TrPolarity, boolean, string]> }>`. Representative verbs, every cell of every section each: `gitmek` (softening, Ar aorist), `gelmek` (r aorist), `yapmak` (back, Ar), `konuşmak` (polysyllabic Ir), `beklemek` (vowel stem, -Iyor vowel drop), `okumak` (back rounded vowel stem), `içmek` (ç, front i), `ısınmak` (ı), `görmek` (ü, r aorist), `olmak`, `yemek`, `demek`, `yardım etmek`. Mark any cell G&K does not settle with a `// unsettled:` comment and leave it out.
- [ ] **Step 2: Write the failing tests** in `conjugate.test.ts`: one `it.each` over every fixture cell asserting `conjugate(...)` equals the fixture string, plus these pinned cases (Review Focus 3 & 4):
  ```ts
  ['gitmek','past','2sg','pos',true,'gittin mi'],
  ['gitmek','present-continuous','2sg','pos',true,'gidiyor musun'],
  ['gitmek','present-continuous','3pl','pos',true,'gidiyorlar mı'],
  ['gitmek','past-continuous','1sg','pos',true,'gidiyor muydum'],
  ['gitmek','past-continuous','3pl','pos',false,'gidiyorlardı'],
  ['gitmek','future','1sg','pos',false,'gideceğim'],
  ['gelmek','aorist','1sg','neg',false,'gelmem'],
  ['gelmek','aorist','1pl','neg',false,'gelmeyiz'],
  ['gelmek','aorist','2sg','neg',true,'gelmez misin'],
  ['gitmek','aorist','3sg','pos',false,'gider'],
  ['konuşmak','aorist','1sg','pos',false,'konuşurum'],
  ['beklemek','present-continuous','1sg','pos',false,'bekliyorum'],
  ['yemek','present-continuous','1sg','pos',false,'yiyorum'],
  ['demek','future','3sg','pos',false,'diyecek'],
  ['gitmek','ability','1sg','neg',false,'gidemem'],
  ['gitmek','ability','2sg','pos',true,'gidebilir misin'],
  ['gitmek','necessity','1sg','pos',true,'gitmeli miyim'],
  ['gitmek','optative','1pl','pos',true,'gidelim mi'],
  ['gitmek','imperative','2pl','neg',false,'gitmeyin'],
  ['gitmek','real-conditional','1sg','neg',false,'gitmezsem'],
  ['gitmek','reported-past','1sg','pos',true,'gitmiş miyim'],
  ['yardım etmek','present-continuous','2sg','neg',true,'yardım etmiyor musun'],
  ```
  And: `expect(() => conjugate(git, 'imperative', '1sg', 'pos', false)).toThrow(RangeError)`; same for `('optative','3sg',…)` and any `question: true` on imperative / real-conditional.
- [ ] **Step 3:** Run `pnpm --filter @language-drill/shared test -- conjugate` → FAIL.
- [ ] **Step 4:** Implement `sections.ts` and `conjugate.ts`. Approach: build the stem (apply `special` for de-/ye- before `-Iyor`/`-(y)AcAk`/optative; apply `soften` before a vowel-initial suffix), add tense + negation, then person ending by group — type I (`-Im -sIn -Ø -Iz -sInIz -lAr`) for -Iyor/-AcAk/-r/-mIş/-mAlI/-(y)Abil; type II (`-m -n -Ø -k -nIz -lAr`) for -DI/-sA. Question: the particle `mI` is a separate word harmonised to the last vowel; for type I tenses the person ending moves onto it (`gidiyor musun`), except 3pl keeps `-lAr` on the verb (`gidiyorlar mı`); for -DI the person stays on the verb (`gittin mi`); past continuous puts `-(y)DI` + type II ending on the particle (`gidiyor muydum`) with 3pl `gidiyorlar mıydı`. Negative aorist uses `-mAz` with 1sg `-mAm` and 1pl `-mAyIz`; negative ability uses `-(y)AmA-` + negative aorist (`gidemem`).
- [ ] **Step 5:** Re-run → PASS. Any fixture mismatch is resolved by re-checking G&K, never by editing the fixture to the engine's output.
- [ ] **Step 6:** Commit `feat(shared): rule-based Turkish conjugation engine`.

---

### Task 3: Practice-drill allow-list, verified against prod

**Files:**
- Create: `packages/shared/src/tr-conjugation/practice.ts`
- Test: `packages/shared/src/tr-conjugation/practice.test.ts`

**Interfaces:**
- Consumes: `TR_SECTIONS`.
- Produces: `export const TR_PRACTICE_POINTS: ReadonlySet<string>;` and `export function practicePointFor(section: TrSectionId): string | null;` (key if in the set, else null).

- [ ] **Step 1: Verify against prod (read-only)** via the Neon MCP `run_sql` on the production branch (see memory: prod DB via Neon MCP only):
  ```sql
  SELECT grammar_point, count(*) FROM exercises
  WHERE language = 'TR' AND type = 'conjugation'
    AND review_status IN ('auto-approved','manual-approved')
    AND grammar_point IN ('tr-a1-present-continuous','tr-a1-dili-past','tr-a1-future',
      'tr-a2-aorist','tr-b1-past-continuous-iyordu','tr-b1-real-conditional')
  GROUP BY 1;
  ```
  (Confirm column names with `describe_table_schema` first.) Keep only points with ≥ 1 row; record the result and date in a comment above `TR_PRACTICE_POINTS`.
- [ ] **Step 2: Failing tests:** `practicePointFor('imperative')`, `('reported-past')`, `('optative')`, `('ability')`, `('necessity')` are `null`; every member of `TR_PRACTICE_POINTS` is the `grammarPointKey` of some `TR_SECTIONS` entry.
- [ ] **Step 3:** Implement; run `pnpm --filter @language-drill/shared test -- practice` → PASS.
- [ ] **Step 4:** Commit `feat(shared): TR verb-page practice allow-list`.

---

### Task 4: Verb list (content)

**Files:**
- Create: `packages/shared/src/tr-conjugation/verbs.ts`
- Test: `packages/shared/src/tr-conjugation/verbs.test.ts`

**Interfaces:**
- Consumes: `TrVerbLexeme`, `conjugate`, `TR_SECTIONS`.
- Produces:
  ```ts
  export type TrVerbPattern = 'regular' | 'vowel-stem' | 't-to-d' | 'r-aorist' | 'de-ye' | 'compound';
  export interface TrVerbEntry extends TrVerbLexeme {
    slug: string;                // = trVerbSlug(infinitive)
    gloss: string;               // 'to go'
    cefr: 'A1' | 'A2' | 'B1';
    pattern: TrVerbPattern;
    note: string;                // 1–3 sentences, author-reviewed
    example?: { tr: string; en: string };
  }
  export function trVerbSlug(infinitive: string): string; // toLocaleLowerCase('tr'), spaces → '-'
  export const TR_VERBS: readonly TrVerbEntry[];
  export function findTrVerb(slug: string): TrVerbEntry | undefined; // accepts raw or percent-encoded
  export function verbsForTopic(topicSlug: string, max?: number): TrVerbEntry[]; // one per pattern first, default max 4
  ```

- [ ] **Step 1: Failing tests:** `TR_VERBS.length` in `[50, 80]`; slugs unique and equal `trVerbSlug(infinitive)`; `trVerbSlug('İçmek') === 'içmek'`; `trVerbSlug('yardım etmek') === 'yardım-etmek'`; `findTrVerb('g%C3%B6rmek')?.infinitive === 'görmek'`; all 13 -r aorist stems present with `aorist: 'r'`; every `TrVerbPattern` has ≥ 1 verb, `compound` ≥ 2; every note non-empty and ≤ 300 chars; every verb conjugates every shown cell of every section without throwing and without an archiphoneme letter (`/[AIDC]|\(/`) in the output.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Author `verbs.ts`. Selection by frequency (optionally informed by a read-only `vocab_lemma` rank query) plus every pattern. Notes/glosses may be LLM-drafted; mark the file header "notes reviewed by: <author>, <date>" and **leave that blank for the author to fill** — it is a merge gate.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(shared): Turkish verb list for conjugation pages`.

---

### Task 5: Cross-check script against Wiktionary

**Files:**
- Create: `packages/db/scripts/crosscheck-tr-conjugation.ts`
- Modify: `packages/db/package.json` (script `"crosscheck:tr-conjugation": "npx tsx scripts/crosscheck-tr-conjugation.ts"`)
- Modify: `.gitignore` (add `crosscheck-runs/`)

**Interfaces:**
- Consumes: `TR_VERBS`, `TR_SECTIONS`, `conjugate` from `@language-drill/shared`.
- Produces: CLI `--kaikki <abs path to Turkish kaikki JSONL>` `--out <abs path>`; writes JSON `{ verb, section, person, polarity, question, engine, wiktionary }[]` of disagreements + counts of compared / missing-in-Wiktionary cells. Exit code 0 always (it's a report).

- [ ] **Step 1:** Write a unit test for the pure mapper `kaikkiFormToCell(form: {form: string; tags: string[]}): CellKey | null` in `packages/db/scripts/crosscheck-tr-conjugation.test.ts` with 3 tag sets (e.g. `['first-person','singular','present','progressive']`, a negative, an unmapped tag set → `null`). Inspect one real kaikki entry for `gitmek` first and use its exact tags.
- [ ] **Step 2:** Run → FAIL; implement mapper + CLI; run → PASS.
- [ ] **Step 3:** Download kaikki Turkish JSONL into the scratchpad (not the repo), run the script, review the report. For each disagreement: G&K wins over Wiktionary; fix the engine (with a new fixture cell from G&K in Task 2's fixture) or note it as Wiktionary-wrong; anything neither settles → list for the author and drop the cell/verb if unresolved.
- [ ] **Step 4:** Commit `chore(db): TR conjugation cross-check script` (script + test only; no kaikki data, no report).

---

### Task 6: Verb page

**Files:**
- Modify: `apps/web/lib/public-paths.ts` (add `verbIndexHref(lang: 'TR'): string` → `/turkish/verbs`, `verbHref(lang: 'TR', slug: string): string` → `/turkish/verbs/${encodeURIComponent(slug)}`)
- Create: `apps/web/app/turkish/verbs/[verb]/page.tsx`
- Create: `apps/web/components/public/verbs/verb-page.tsx`
- Create: `apps/web/components/public/verbs/conjugation-table.tsx`
- Test: `apps/web/components/public/verbs/__tests__/verb-page.test.tsx`, `apps/web/lib/public-paths.test.ts` (extend)

**Interfaces:**
- Consumes: `TR_VERBS`, `findTrVerb`, `TR_SECTIONS`, `conjugate`, `practicePointFor`, `tryFormsHref`, `grammarTopicHref`, `publicPageMetadata`, `PublicHeader`, `AppFooter`.
- Produces: `VerbPage({ verb }: { verb: TrVerbEntry })` server component; `ConjugationTable({ verb, section }: { verb: TrVerbEntry; section: TrSectionSpec })`.

Page route: `export const dynamicParams = false;` `generateStaticParams()` → `TR_VERBS.map(v => ({ verb: v.slug }))`; resolve with `findTrVerb(params.verb)`, `notFound()` if undefined. Metadata: title `${infinitive} conjugation — all Turkish tenses`, description from gloss + 3 key forms (present 1sg, past 1sg, future 1sg), `path: verbHref('TR', slug)`. Breadcrumb trail `Turkish verbs › <infinitive>` with `BreadcrumbList` JSON-LD (mirror `TopicBreadcrumbs`). Each section: heading, table (rows = `section.persons`, columns = positive, negative, and if `hasQuestion` question + negative question — layout is the builder's call within the public design system), "How it works →" `grammarTopicHref('TR', section.topicSlug)`, and "Practice →" `tryFormsHref('TR', section.cefr, key)` only when `practicePointFor(section.id)` is non-null. Footer: up to 4 same-`pattern` verbs. Server-rendered `<a>`s only.

- [ ] **Step 1: Failing tests:** `verbHref('TR','görmek') === '/turkish/verbs/g%C3%B6rmek'`; rendering `VerbPage` for `gitmek` shows `gidiyorum`, `gittin mi`, `gidemem`; imperative section has no `1sg` row and no question column; Practice links exist exactly for sections whose `practicePointFor` is non-null and none for imperative/reported-past/optative/ability/necessity (Review Focus 5); every "How it works" href equals `grammarTopicHref('TR', section.topicSlug)`; page module: `generateStaticParams()` length equals `TR_VERBS.length`; resolving params `'görmek'` and `'g%C3%B6rmek'` both render, `'nope'` calls `notFound` (Review Focus 1).
- [ ] **Step 2:** Run `pnpm --filter @language-drill/web test -- verb-page public-paths` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(web): Turkish verb conjugation page`.

---

### Task 7: Verb index, inbound links, sitemap

**Files:**
- Create: `apps/web/app/turkish/verbs/page.tsx`, `apps/web/components/public/verbs/verb-index.tsx`
- Create: `apps/web/components/public/verbs/topic-verb-examples.tsx`
- Modify: `apps/web/components/public/grammar/grammar-topic.tsx` (render `TopicVerbExamples` for `lang === 'TR'` after `RelatedTopicsGrid`)
- Modify: `apps/web/components/public/language-landing.tsx` (TR: link to `verbIndexHref('TR')` next to the grammar-hub link)
- Modify: `apps/web/components/public/grammar/grammar-index.tsx` (TR: one link to the verb index)
- Modify: `apps/web/app/sitemap.ts` (static entries: `/turkish/verbs` priority 0.8 weekly; each verb priority 0.6 monthly, from `TR_VERBS`, no fetch)
- Test: `verb-index.test.tsx`, extend `grammar-topic.test.tsx`, `language-landing.test.tsx`, `apps/web/app/__tests__/sitemap.test.ts`

**Interfaces:**
- Consumes: Task 4 & 6 exports.
- Produces: `VerbIndex()`; `TopicVerbExamples({ topicSlug }: { topicSlug: string })` — renders nothing when `TR_SECTIONS` has no section with that `topicSlug`, else a "Conjugated examples" row of `verbsForTopic(topicSlug)` links to `verbHref` + `#<section.id>` anchor.

- [ ] **Step 1: Failing tests:** index lists every `TR_VERBS` entry grouped by `pattern` with links equal to `verbHref`; `GrammarTopic` for TR slug `a2-aorist` renders a "Conjugated examples" link to `/turkish/verbs/gitmek#aorist` (or whichever verbs `verbsForTopic` returns) and renders none for an ES topic or a TR topic not in `TR_SECTIONS`; TR landing links to `/turkish/verbs`; sitemap contains `https://www.langdrill.app/turkish/verbs` and `https://www.langdrill.app/turkish/verbs/g%C3%B6rmek`, and the count of verb URLs equals `TR_VERBS.length`, with the theory fetch mocked to throw (verb URLs must not depend on it).
- [ ] **Step 2:** Run → FAIL; implement; run → PASS.
- [ ] **Step 3:** Commit `feat(web): Turkish verb index, inbound links, sitemap`.

---

### Task 8: Verify and ship-readiness

- [ ] **Step 1:** Confirm the 10 topic slugs exist live: `curl -s https://api.langdrill.app/public/theory/TR | jq -r '.[].id'` (adjust to the actual response shape) contains every `TR_SECTIONS[].topicSlug`. Fix any mismatch in `sections.ts`.
- [ ] **Step 2:** `pnpm --filter @language-drill/web shoot --route /turkish/verbs/gitmek` and `--route /turkish/verbs/g%C3%B6rmek` and `--route /turkish/verbs`; inspect screenshots in `apps/web/e2e/.shots/` (light + dark if the tool supports it).
- [ ] **Step 3:** `pnpm --filter @language-drill/web build` succeeds with no network access needed for verb routes, and the build output lists `/turkish/verbs/[verb]` as SSG with `TR_VERBS.length` paths.
- [ ] **Step 4:** From repo root: `pnpm lint && pnpm typecheck && pnpm test` → zero failures. Report X passed / Y failed.
- [ ] **Step 5:** Author gate (not automatable): the author reviews every note/gloss in `verbs.ts`, fills the "reviewed by" header, and reviews the Task 5 disagreement report. No merge before that.
