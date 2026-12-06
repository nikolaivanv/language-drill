# ES comparatives theory row: slug + level repair (2026-12-07)

Production `theory_topics` row `f8152050-c82f-52ee-976e-e1727a89c7d3`
(`grammar_point_key = es-a2-comparatives-superlatives`) still carried the
address and level it had before the point was re-leveled from B1 to A2 on
2026-07-06. Two effects:

- The public page lived at `/spanish/grammar/b1-comparatives-superlatives`,
  tagged B1, beside the real B1 page `b1-superlatives-comparisons` — two
  similar-looking "B1" pages to Google and to readers.
- The signed-in app derives a point's page from its key
  (`topicIdForGrammarPointKey` → `a2-comparatives-superlatives`), which matched
  no row, so this A2 point showed no theory page in the app.

The two points are distinct (A2: más/menos…que, tan/tanto…como, mejor/peor;
B1: el más…de, -ísimo, igual de…que), so the pages are kept apart, not merged.

## Change (applied via Neon MCP, guarded on the row's content md5)

| field | before | after |
|---|---|---|
| `topic_id` | `b1-comparatives-superlatives` | `a2-comparatives-superlatives` |
| `cefr_level` | `B1` | `A2` |
| `content_json.id` | `es-b1-comparatives-superlatives` | `es-a2-comparatives-superlatives` |
| `content_json.cefr` | `B1` | `A2` |
| `md5(content_json::text)` | `f2ca5e276a76d1b31077e2a6c6ab6e06` | `719def639b10588185201bdc3ab7e17a` |
| `updated_at` | `2026-11-01T19:15:42.629059+00:00` | time of repair |

Readback: reverting the two content fields reproduces the before-md5 exactly,
so nothing else in the content changed.

## Rollback

```sql
UPDATE theory_topics
SET topic_id = 'b1-comparatives-superlatives', cefr_level = 'B1',
    content_json = jsonb_set(jsonb_set(content_json, '{id}', '"es-b1-comparatives-superlatives"'), '{cefr}', '"B1"')
WHERE id = 'f8152050-c82f-52ee-976e-e1727a89c7d3'
  AND md5(content_json::text) = '719def639b10588185201bdc3ab7e17a';
```

…and drop the `next.config.ts` redirect, or the old URL loops to a 404.
