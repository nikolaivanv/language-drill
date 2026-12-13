# Topic reading — generated texts built from your vocabulary and phrase lists

**Status:** design approved 2026-12-13 (approach 1)
**Author:** Nikolai + Claude

Decisions marked *(Claude's call)* were not discussed; everything else was
stated by Nikolai or shown to him in the conversation.

## Why

The app now has curated vocabulary and phrase topics, studied by browsing a
list and drilling. Meeting the same words inside a text is another way to learn
them: in context they should stick better than after browsing the list.

That purpose drives three rules:

- the items in a text are ones the learner **still needs**;
- they are **marked**, so the learner notices them;
- the next text on the topic brings **different** items.

## Goals

- In Read's "generate a passage", choose a vocabulary or phrase topic instead
  of typing a prompt. The text uses a subset of that topic's approved items at
  the topic's CEFR level.
- Items are marked in the text, with their meaning one tap away and no AI call.
- "Read a text with these" on every vocabulary and phrase topic page.

## Non-goals

- Mixing several topics in one text, or hand-picking the items.
- Counting reading as practice: mastery, coverage states and "strong" are
  untouched. Reading is exposure; only producing the item proves it.
- Showing "met in a text" on the topic pages.
- New topics or phrases (today phrases exist only for ES B1: 11 topics, 246
  phrases; vocabulary covers A1–B2 in ES/DE/TR, 10 topics per level).
- Changing free-prompt generation, pasted texts or the public pages.

## Anti-goals (failure even if it works)

- A word list dressed up as a text. Natural prose beats hitting the item count.
- Marking something in the text that is not the listed item.
- A text that keeps reusing the same items, or ones the learner already knows.

## Approaches

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **1** | Written for the learner on request: the app picks items by need, Claude writes the passage and reports what it used | Short wait; each text counts toward the daily limit | **Picked by Nikolai** — choosing what you still need is what makes it better than the list |
| 2 | 3–5 texts per topic prepared in advance, jointly covering the list | Instant and reviewable, but identical for everyone, finite, stale when lists change | Rejected |
| 3 | On request with random items and today's shared cache | Smallest change, but repeats and known words | Rejected |

## Design

### Composer

`GenerateView` gets a two-way switch at the top: **my own idea** (today's form,
unchanged, the default) and **a topic**.

```
generate a passage
  [ my own idea ]  [ a topic ]
  PHRASES     At a restaurant · Renting a home · …
  VOCABULARY  Travel & tourism · Media & news · …
  LENGTH      short · medium · long
  LEVEL       A1 A2 [B1] B2
  you'll get a medium (~160 word) text at B1 using about 9 phrases from
  "At a restaurant".
```

- The list shows the topics of the selected level, which starts at the
  learner's level. Topics exist for A1–B2, so only those levels are offered and
  a C1/C2 learner starts at B2. Changing the level changes the topics listed
  and clears the selection.
- A group with no topics at that level (phrases outside ES B1 today) is hidden.
- Data: the existing `GET /vocab/topics` and `GET /phrases/topics`; both already
  omit topics without approved items. Classify by the curriculum point's
  `kind`, not the key's spelling (`es-b1-environment-vocab` breaks the pattern).
- Topic page button: `/read?topic=<umbrellaKey>` opens the composer with that
  topic and level selected. It does **not** generate by itself, because a text
  costs one of the day's generations. *(Claude's call.)* An unknown key, or one
  whose language is not the active language, opens the composer with nothing
  selected. The parameter must win over the page's first-load behaviour of
  opening the most recent entry, and is dropped from the URL once applied.

### Choosing the items (server)

The server picks; the client sends only `umbrellaKey` and `length`.

Candidates are the topic's approved items (for phrases,
`listedPhraseTargetFilter()`). Order: *(exact order is Claude's call within
"ones you haven't met or practised first, then weak ones")*

1. never met in a text **and** not practised (`not-yet` / `untested`);
2. everything else that is not `practiced-strong`, fewest readings first, weak
   before unpractised on a tie;
3. `practiced-strong`, fewest readings first.

Random within ties. Coverage states come from the existing derivations
(`loadWordStats` + `deriveWordCoverage`, `loadPhraseStats` +
`derivePhraseState`); `loadWordStats` moves out of `routes/vocab.ts` to a
shared lib.

Claude is offered more items than it must use, so it can pick a set that fits
one coherent situation: *(numbers are Claude's call, tune on the sample run)*

| Length | Aim to use | Offered |
|---|---|---|
| short (60–100 words) | 6 | 10 |
| medium (130–190) | 9 | 15 |
| long (230–320) | 12 | 20 |

### Writing the text

- Same model and same system prompt as today (`reading-generate.ts`), so no
  Langfuse push is needed. The topic instructions go in a separate user-prompt
  builder: topic name and description, level, length, and the offered items in
  priority order with id, form, meaning, variants and the `avoid` list (wrong
  renderings that must not appear).
- Instructions: aim for N items, prefer earlier ones, inflect freely, drop an
  item rather than force it, do not explain or gloss items, do not list them.
  Claude picks the form that suits the topic (story, dialogue, email, …) and
  reports it as one of the existing `ReadingCategory` values.
- The tool returns title, text, category and `used`: for each item, its
  words as listed (numbers were seen to slip by one) and the **exact pieces of text** that realise it, in order. Pieces, not one
  string, because items can be split: *ruft … an*, *pidió el libro prestado*.
- The existing `max_tokens` of 1024 is too small for a long text plus `used`;
  raise it for topic texts and treat a `max_tokens` stop as a failed draft.

**Checking.** The server keeps a used item only if its id was offered and every
piece is found in the text on word boundaries, in order, inside one sentence.
Kept items are stored as character ranges; the rest are ignored (unmarked, still
unmet). Only the first occurrence is marked. An item whose ranges overlap an
already kept item is dropped. This proves the piece is in the text, not that
it is the right word; that is checked by reading the sample run.

**Level check.** `scoreTextLevel` must skip the words inside kept ranges,
their repeats elsewhere in the text, and names of people and places.
Topic items are often rare by frequency, so counting them would brand good
texts "runs hard" and trigger a simpler rewrite that strips the very items.

**Retry.** At most one second attempt, for either reason: too hard, or fewer
than half of the aimed items kept. Take the attempt with more kept items,
unless it runs hard and the other does not. The route sits behind API
Gateway's 30s limit, so skip the retry when there is no time left for it. If no
item at all was kept, return the existing 502 and do not count it.

### API and data

- `POST /read/generate` accepts a second body shape:
  `{ language, length, umbrellaKey }`. Level comes from the topic. Unknown key,
  a point that is not `vocab`/`phrases`, or a language mismatch → 400; a topic
  with no approved items → 404.
- Topic texts **neither read nor write** the shared `generated_reading_texts`
  cache. The global brake, the `text_generation` limit (20/day free, 200
  boosted) and the usage event apply as today.
- The response adds
  `category` and `topic: { umbrellaKey, name, kind, items: [{ targetId, displayForm, gloss, variants, exampleSentence, ranges: [{start,end}] }] }`.
- **New table `user_vocab_target_reads`**: `(user_id, target_id)` primary key,
  `times_read`, `last_read_at`, both foreign keys cascading on delete. Upserted
  for the kept items when a text is generated, so an abandoned text still
  counts as a reading. *(Claude's call: it only affects rotation.)*
- **New nullable column `read_entries.topic`** (jsonb, the response shape
  above): a snapshot, so a reopened text keeps its marks after list edits. Sent
  by the client on save like the other provenance fields; the server validates
  shape and that ranges lie inside the text. `prompt` stores the topic name, so
  library cards work unchanged.

### Reader

```
Una cena inolvidable                 from "At a restaurant" · B1 · short
  …Al final, Marta [pidió la cuenta] y preguntó si el postre
  [estaba incluido]…

  IN THIS TEXT (6)
  to ask for the bill
  to be included
  …
  open "At a restaurant" →
```

- **Marks.** Topic items get their own style, distinct from rare-word flags in
  both intensities and not by colour alone. Where both apply, the topic mark
  wins. All pieces of a split item highlight together. Existing public/reader
  design tokens; exact look is the builder's.
- **Tap a marked item** → a small card with the list's form, meaning, variants
  and example, instantly and without an AI call, plus "look closer", which
  opens today's AI card for the tapped word and saves to the word bank exactly
  as it does now. Tapping any other word, and drag-selecting, work as today.
- **"In this text" panel** lists the English meanings only, so the learner can
  try to recall the item first; tapping one scrolls to it and highlights it in
  the text. Above the word bank on desktop, below the text on mobile.
- **Header** shows "from <topic>" instead of the quoted prompt.
- **Adjust bar** for topic texts: no easier/harder (a topic belongs to one
  level); "longer" and "another text" (replacing "rewrite") each write a fresh
  text with newly chosen items.
- Rare-word flagging, word bank, audio, saving and history are unchanged.
  Reopening a saved topic text restores marks, panel, header and adjust bar.

### Errors

Same states as free-prompt generation. If the topic list fails to load, the
topic tab shows "couldn't load topics" with "try again"; "my own idea" keeps
working.

### Details settled during review *(Claude's calls)*

- The Lambda times out at 29s: give the model call an explicit deadline, and
  send short item ids in the prompt rather than UUIDs.
- Topics with fewer approved items than the aim cap the aim, and the "fewer than
  half" test, at what is available.
- A `max_tokens` stop uses up the single retry.
- Pasting a text after reading a generated one must clear the generation
  details. Today `PASTE_RESET` leaves `provenance` in place, which would save
  the old topic's marks onto the pasted text.
- `user_vocab_target_reads` joins `USER_EXPORT_TABLES` (personal data export).

## Testing

- Item selection: pure function with fixtures per group, tie and rotation.
- Range finding: inflected, split, repeated, overlapping, missing, out-of-order
  and Turkish-cased pieces (`İ`/`ı`).
- Level check ignores topic items; retry choice; 502 without metering.
- Route: validation, no cache traffic, brake and limit, reads upserted.
- Reducer and page: topic round-trip through save and reopen; `?topic=` beats
  auto-open; adjust bar variants.
- **Sample run before merge** on the real model with prod list content (read
  only): about 24 texts across ES/DE/TR, A1–B2, both kinds, every length. Report
  share of aimed items kept, time taken, runs-hard rate; Nikolai and Claude read
  them for naturalness and wrong marks. Under $1.
- Screenshots of composer, reader and reopened entry, desktop and mobile.

## Rollout

One PR: forward-only migration, then API, then web, as `deploy.yml` already
orders. Old clients keep sending the old body. No flag. Nothing to seed.

## Left to the builder

- Prompt wording and item numbers after the sample run.
- Component structure, mark styling, card and panel layout.
- Whether the two body shapes are one route with a union schema or a sibling
  route.
