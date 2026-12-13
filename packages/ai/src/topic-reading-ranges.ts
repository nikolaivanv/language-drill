import type { LearningLanguage } from "@language-drill/shared";

/** Character offsets into a text, end-exclusive. */
export type TextRange = { start: number; end: number };

/** What the writer reports: an item and the exact words that realise it. */
export type UsedItem = { id: string; pieces: string[] };

/** An item confirmed to be in the text, and where. */
export type LocatedItem = { id: string; ranges: TextRange[] };

const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
const SENTENCE_BREAK = /[.!?…\n]/u;

function onWordBoundary(text: string, start: number, end: number): boolean {
  // A boundary only matters where the piece itself has a word character at its
  // edge; "¿En" may follow anything.
  const splitsStart =
    start > 0 && WORD_CHAR.test(text[start]) && WORD_CHAR.test(text[start - 1]);
  const splitsEnd =
    end < text.length && WORD_CHAR.test(text[end - 1]) && WORD_CHAR.test(text[end]);
  return !splitsStart && !splitsEnd;
}

function findPiece(text: string, piece: string, from: number): TextRange | null {
  for (let at = text.indexOf(piece, from); at !== -1; at = text.indexOf(piece, at + 1)) {
    const end = at + piece.length;
    if (onWordBoundary(text, at, end)) return { start: at, end };
  }
  return null;
}

/** The first place where every piece occurs in order within one sentence. */
function findPieces(text: string, pieces: readonly string[]): TextRange[] | null {
  const [head, ...rest] = pieces;
  for (
    let first = findPiece(text, head, 0);
    first !== null;
    first = findPiece(text, head, first.start + 1)
  ) {
    const ranges = [first];
    for (const piece of rest) {
      const previousEnd = ranges[ranges.length - 1].end;
      const next = findPiece(text, piece, previousEnd);
      // Only the gap is checked: a piece may itself end in "?".
      if (next === null || SENTENCE_BREAK.test(text.slice(previousEnd, next.start))) break;
      ranges.push(next);
    }
    if (ranges.length === pieces.length) return ranges;
  }
  return null;
}

/** Every place where one of `words` stands on its own, whatever its case. */
export function findEveryOccurrence(
  text: string,
  words: readonly string[],
  language: LearningLanguage,
): TextRange[] {
  const locale = language.toLowerCase();
  const lowered = text.toLocaleLowerCase(locale);
  const ignoreCase = lowered.length === text.length;
  const haystack = ignoreCase ? lowered : text;
  return [...new Set(words)].flatMap((word) => {
    const needle = ignoreCase ? word.toLocaleLowerCase(locale) : word;
    const found: TextRange[] = [];
    if (needle === "") return found;
    for (let r = findPiece(haystack, needle, 0); r; r = findPiece(haystack, needle, r.end)) {
      found.push(r);
    }
    return found;
  });
}

function overlaps(a: TextRange, b: TextRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Confirm which reported items are really in the text. An item is kept only if
 * all of its pieces occur on word boundaries, in order, inside one sentence,
 * without overlapping an item kept before it. Returned in text order.
 *
 * This proves the words are there, not that they carry the item's meaning.
 */
export function locateUsedItems(
  text: string,
  used: readonly UsedItem[],
  language: LearningLanguage,
): LocatedItem[] {
  const locale = language.toLowerCase();
  const lowered = text.toLocaleLowerCase(locale);
  // Offsets found in the lowered text are only valid if casing kept the length.
  const canIgnoreCase = lowered.length === text.length;

  const kept = new Map<string, LocatedItem>();
  for (const { id, pieces: rawPieces } of used) {
    if (kept.has(id)) continue;
    const pieces = rawPieces.map((p) => p.trim()).filter((p) => p !== "");
    if (pieces.length === 0) continue;

    const ranges =
      findPieces(text, pieces) ??
      (canIgnoreCase
        ? findPieces(lowered, pieces.map((p) => p.toLocaleLowerCase(locale)))
        : null);
    if (ranges === null) continue;

    const taken = [...kept.values()].flatMap((item) => item.ranges);
    if (ranges.some((r) => taken.some((t) => overlaps(r, t)))) continue;
    kept.set(id, { id, ranges });
  }

  return [...kept.values()].sort((a, b) => a.ranges[0].start - b.ranges[0].start);
}
