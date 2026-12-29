# Spanish theory pages: the three left open on 2026-11-15

`es-a1-gender-agreement`, `es-a2-direct-object-pronouns` and
`es-a2-tonic-pronouns-prepositions` were the only pages the
[2026-11-15 scope repair](../theory-scope-audit-2026-11-15/README.md) did not fix.
These hand-written drafts cover every gap in that audit's `scope-report.json`.
Ivan approved the write on 2026-12-29.

- New rules were checked against Butt & Benjamin 5.2, 13.1, 13.3, 14.2, 14.3, 14.6.1,
  8.4.2 and 2.3.1. The general written-accent rule was only partly checked there.
- The theory validator and the scope audit were **not** run (no API key in the
  cloud environment), so `quality_score` still holds the old page's score.

## Files

- `<key>.before.json`: the live page before the write (`md5` is of `content_json::text`).
  **The rollback artifact.**
- `<key>.draft.json`: the page written (`base_md5`, `after_md5`).
- `<key>.apply.sql`: the UPDATE. It splices the new text into the stored text and
  writes only if both the old and the new md5 match.

Rollback: set `content_json` to `content` from `before.json`, guarded on `after_md5`.

## Curriculum follow-ups (`packages/db/src/curriculum/es.ts`)

- Fixed in the same PR: `*se le acercó` was listed as an error in all cases. Butt &
  Benjamin 14.6.1 rejects it for things but quotes it for people (colloquial).
- Fixed in a follow-up PR: `*tres botones naranjas` was listed as an error. Butt &
  Benjamin 5.2.4 says the plural exists but is generally avoided, especially in Spain.
  Three approved clozes accepted only *naranja* after a plural noun. They now list
  *naranjas* in `acceptableAnswers`, and one had it as a wrong option (now *anaranjada*).
  `naranjas-clozes.json` holds the before/after content and md5s. **Rollback artifact.**
