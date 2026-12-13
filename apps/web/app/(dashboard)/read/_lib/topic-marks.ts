import type { ReadingTopicItem } from '@language-drill/shared';

export type MarkedSegment = { start: number; end: number; item: number | null };

/**
 * Cut `[start, end)` wherever a topic item begins or ends, and say which item
 * (by index) each piece belongs to. One stretch of punctuation can hold the end
 * of one item and the start of the next ("? ¿"), so a single answer per token
 * would not do.
 */
export function splitByItem(
  start: number,
  end: number,
  items: readonly ReadingTopicItem[],
): MarkedSegment[] {
  const hits = items
    .flatMap((item, index) => item.ranges.map((r) => ({ ...r, index })))
    .filter((r) => r.start < end && r.end > start)
    .sort((a, b) => a.start - b.start);
  const segments: MarkedSegment[] = [];
  let at = start;
  for (const hit of hits) {
    const from = Math.max(hit.start, at);
    const to = Math.min(hit.end, end);
    if (from > at) segments.push({ start: at, end: from, item: null });
    if (to > from) segments.push({ start: from, end: to, item: hit.index });
    at = Math.max(at, to);
  }
  if (at < end) segments.push({ start: at, end, item: null });
  return segments;
}
