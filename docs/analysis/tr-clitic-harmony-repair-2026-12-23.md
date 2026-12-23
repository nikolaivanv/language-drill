# TR question clitic — in-place repair of five rows (2026-12-23)

Learner-reported: `Biz bugün açık ___ ?` keyed `miyiz`; `açık` takes `mıyız`.
A scan of the approved TR pool (1,416 word + standalone `mI`/`dA` pairs) found
that one wrong key plus four rows whose printed text carries the wrong clitic.

**Cause:** `checkTurkishCloze` only ran on suffixal blanks (`domat___`). The
clitics harmonise with the previous word across a space, so they were never
checked. `checkTurkishClitics` now covers them.

## Change (production, `content_json` only; `review_status` unchanged)

| id | field | before | after |
|---|---|---|---|
| `578825a7-5452-5e93-b1fe-afefa31060ea` | `correctAnswer` | `miyiz` | `mıyız` |
| `79cfee4e-6eaf-54fc-ac4c-ec20828b0511` | `sentence`, `_dedupKey` | `___ mı?` | `___ mi?` |
| `0606bea0-fca5-577a-bad1-7976c21a5c8f` | `sentence` / `_dedupKey` | `___ misin?` | `___ müsün?` / `___ musun?` |
| `ed862e7d-4a40-5b41-b8f6-f1fd430ab798` | `sentence` / `_dedupKey` | `___ misiniz?` | `___ müsünüz?` / `___ musunuz?` |
| `d3d21a10-77a8-5fa4-baa0-b97855545165` | `task` | `her gün mi` | `her gün mü` |

(`_dedupKey` is diacritic-folded, hence `musun`.) No learner score changes: the
one attempt on the mis-keyed row answered `mısız`, which is wrong either way.

## Rollback

```sql
UPDATE exercises SET content_json = content_json || '{"correctAnswer":"miyiz"}'::jsonb
 WHERE id = '578825a7-5452-5e93-b1fe-afefa31060ea';
UPDATE exercises SET content_json = content_json || '{"sentence":"Siz hâlâ kahvaltı ___ mı? (etmek)","_dedupKey":"siz hala kahvaltı ___ mı? (etmek)"}'::jsonb
 WHERE id = '79cfee4e-6eaf-54fc-ac4c-ec20828b0511';
UPDATE exercises SET content_json = content_json || '{"sentence":"Beni havalimanına kadar ___ misin? (götürmek)","_dedupKey":"beni havalimanına kadar ___ misin? (goturmek)"}'::jsonb
 WHERE id = '0606bea0-fca5-577a-bad1-7976c21a5c8f';
UPDATE exercises SET content_json = content_json || '{"sentence":"Bu elbise biraz pahalı. Fiyatı ___ misiniz? (düşürmek)","_dedupKey":"bu elbise biraz pahalı. fiyatı ___ misiniz? (dusurmek)"}'::jsonb
 WHERE id = 'ed862e7d-4a40-5b41-b8f6-f1fd430ab798';
UPDATE exercises SET content_json = jsonb_set(content_json, '{task}', to_jsonb(replace(content_json->>'task', 'her gün mü', 'her gün mi')))
 WHERE id = 'd3d21a10-77a8-5fa4-baa0-b97855545165';
```
