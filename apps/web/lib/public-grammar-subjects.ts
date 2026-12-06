import { FALLBACK_CATEGORY_ID, THEORY_CATEGORIES, type TheoryCategoryId } from '@language-drill/shared';
import type { PublicTopicSummary } from '@language-drill/api-client';

/**
 * Subject grouping for the public grammar library.
 *
 * Search Console showed learners look grammar up by SUBJECT ("imperfect tense
 * spanish", "que vs cual", "personal pronouns german"), never by CEFR level, so
 * the hub groups by the shared theory taxonomy (`THEORY_CATEGORIES`, the same
 * buckets the signed-in /theory library uses) and the level becomes a tag on
 * each row. Pure functions — no fetching — so both the hub and the topic page
 * (breadcrumb, "more in this subject" list) share one ordering.
 */

const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const KNOWN_IDS = new Set<string>(THEORY_CATEGORIES.map((c) => c.id));

export type SubjectGroup = { id: TheoryCategoryId; label: string; topics: PublicTopicSummary[] };

/**
 * The wire carries `category` as a plain string. Anything the taxonomy does not
 * know (a newer server, a stray value) lands in `other` rather than vanishing —
 * the whole point of the hub is that every topic is reachable.
 */
export function subjectIdFor(category: string): TheoryCategoryId {
  return KNOWN_IDS.has(category) ? (category as TheoryCategoryId) : FALLBACK_CATEGORY_ID;
}

/**
 * Taxonomy labels are lowercase to suit the app's in-product voice; the public
 * pages are headings and breadcrumbs read by strangers, so sentence case.
 */
export function subjectLabel(id: TheoryCategoryId): string {
  const label = THEORY_CATEGORIES.find((c) => c.id === id)?.label ?? 'other';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function levelRank(cefr: string): number {
  const i = LEVEL_ORDER.indexOf(cefr);
  return i === -1 ? LEVEL_ORDER.length : i;
}

/**
 * Within a subject: easiest first (CEFR), then the curriculum's own order, a
 * null order last, title as the stable tie-break — an unstable sort would
 * reorder the list on every cache refresh.
 */
export function compareWithinSubject(x: PublicTopicSummary, y: PublicTopicSummary): number {
  return (
    levelRank(x.cefr) - levelRank(y.cefr) ||
    (x.order ?? Number.MAX_SAFE_INTEGER) - (y.order ?? Number.MAX_SAFE_INTEGER) ||
    x.title.localeCompare(y.title)
  );
}

/** One group per subject in taxonomy order, empty subjects dropped. */
export function groupTopicsBySubject(topics: PublicTopicSummary[]): SubjectGroup[] {
  const byId = new Map<TheoryCategoryId, PublicTopicSummary[]>();
  for (const topic of topics) {
    const id = subjectIdFor(topic.category);
    const bucket = byId.get(id);
    if (bucket) bucket.push(topic);
    else byId.set(id, [topic]);
  }
  return THEORY_CATEGORIES.filter((c) => byId.has(c.id)).map((c) => ({
    id: c.id,
    label: subjectLabel(c.id),
    topics: [...byId.get(c.id)!].sort(compareWithinSubject),
  }));
}

/** Every topic sharing `category`, in subject order. */
export function sameSubjectTopics(
  topics: PublicTopicSummary[],
  category: string,
): PublicTopicSummary[] {
  const id = subjectIdFor(category);
  return topics.filter((t) => subjectIdFor(t.category) === id).sort(compareWithinSubject);
}
