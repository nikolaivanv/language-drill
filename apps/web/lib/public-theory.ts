import { notFound } from 'next/navigation';
import {
  PublicTopicListResponseSchema,
  PublicTopicEnvelopeSchema,
  type PublicTopicSummary,
  type PublicTopicEnvelope,
} from '@language-drill/api-client';
import {
  parseTheoryTopicJson,
  THEORY_TAXONOMY_FINGERPRINT,
  type PublicLanguage,
  type TheoryTopicJson,
  type TheoryBlockJson,
  type TheoryInlineJson,
} from '@language-drill/shared';
import { renderTheoryTopicJson } from '../components/theory/render-json';
import type { TheoryTopic } from '../components/theory/types';

/**
 * Server-side reads for the public theory surface.
 *
 * The error policy is the whole point of this module, and it differs from
 * `language-landing.tsx` on purpose. That page degrades to an empty points list
 * because the list is an enhancement; here the content IS the page, so:
 *
 *   - a 404 from the API means the topic genuinely does not exist → notFound()
 *   - anything else (5xx, non-JSON, network failure, schema violation) THROWS
 *
 * A thrown error renders Next's error boundary and is not cached. Returning a
 * 404 for a transient outage would teach a crawler that 312 live URLs are gone,
 * and that is expensive to undo.
 */

/**
 * How long a fetched topic / topic list stays in Next's Data Cache.
 *
 * Every cache miss here is a Lambda call that wakes the Neon compute, and the
 * readers of this surface are overwhelmingly crawlers walking all ~312 topics
 * around the clock. At the original 1-hour window that kept the production
 * database awake in ~74% of all 5-minute windows (Nov 2026) and exhausted the
 * free-plan compute quota, which took the signed-in app down with it. Theory
 * content only changes on a manual repair, so a stale page costs nothing.
 *
 * Topics are held for a week. The list is held for a day: it gates which slugs
 * are fetched at all (see `fetchPublicTopic`), so it is the one that decides
 * how soon a newly approved topic becomes reachable.
 */
export const TOPIC_REVALIDATE_SECONDS = 7 * 24 * 3600;
export const LIST_REVALIDATE_SECONDS = 24 * 3600;

/**
 * Part of the topic list's Data Cache key. That cache outlives deployments, and
 * the list gates which slugs render at all — so after a slug is renamed or a
 * topic removed in the database, a stale list 404s the new slug for up to a
 * day. Bump this in the PR that ships alongside such a data change.
 *
 * History: 2 — `b1-comparatives-superlatives` → `a2-comparatives-superlatives`
 * (2026-12-07).
 */
export const LIST_CACHE_VERSION = 2;

function apiBase(): string {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) {
    throw new Error(
      'public theory: NEXT_PUBLIC_API_URL is not set, so no topic can be fetched server-side',
    );
  }
  return base;
}

async function getJson(
  path: string,
  onNotFound: 'notFound' | 'throw',
  revalidate: number,
): Promise<unknown> {
  const url = `${apiBase()}${path}`;
  // The explicit `revalidate` is what keeps this cached on the `force-dynamic`
  // index pages and sitemap: Next only downgrades a fetch to no-store under
  // `force-dynamic` when the fetch itself carries no cache config.
  const res = await fetch(url, { next: { revalidate } });

  // A 404 is a genuine "this topic does not exist." A 400 VALIDATION_ERROR
  // means the topicId failed the API's slug-shape check — reachable from a
  // mistyped, capitalised or scanner-generated path — and for the topic
  // fetch that is the SAME outcome a reader should see: not found, not a
  // 500. The list fetch is excluded (onNotFound === 'throw' for it): its
  // `lang` comes from the route folder, not user input, so a 400 there is a
  // real bug and must keep throwing.
  if (res.status === 404 || (res.status === 400 && onNotFound === 'notFound')) {
    if (onNotFound === 'notFound') notFound();
    throw new Error(`public theory: ${url} returned ${res.status}`);
  }
  if (!res.ok) {
    throw new Error(`public theory: ${url} returned ${res.status}`);
  }
  return res.json();
}

export async function fetchPublicTopicList(
  lang: PublicLanguage,
): Promise<PublicTopicSummary[]> {
  // `v` and `taxonomy` are ignored by the API; they change the Data Cache key
  // when slugs change (`LIST_CACHE_VERSION`) or the shared category taxonomy
  // does (`THEORY_TAXONOMY_FINGERPRINT`). That cache outlives deployments.
  const body = await getJson(
    `/public/theory/${lang}?v=${LIST_CACHE_VERSION}&taxonomy=${THEORY_TAXONOMY_FINGERPRINT}`,
    'throw',
    LIST_REVALIDATE_SECONDS,
  );
  return PublicTopicListResponseSchema.parse(body).topics;
}

export async function fetchPublicTopic(
  lang: PublicLanguage,
  topicId: string,
): Promise<{
  topic: TheoryTopic;
  envelope: PublicTopicEnvelope;
  readingMinutes: number;
  metaDescription: string;
}> {
  // A slug the (cached) hub list does not carry is answered 404 without
  // touching the API. A 404 render is never cached, so without this every
  // crawler hit on a dead URL (`/spanish/grammar/null` was ~120 a day) became
  // a database query. If the list itself cannot be loaded, fall through to the
  // topic fetch and its own error policy rather than 404 a live page.
  const known = await fetchPublicTopicList(lang).catch(() => null);
  if (known && !known.some((t) => t.id === topicId)) notFound();

  const body = await getJson(
    `/public/theory/${lang}/${encodeURIComponent(topicId)}`,
    'notFound',
    TOPIC_REVALIDATE_SECONDS,
  );
  // Envelope first (cheap, and it is what this surface added), then the article
  // through its one canonical validator.
  const envelope = PublicTopicEnvelopeSchema.parse(body);
  const json = parseTheoryTopicJson(body);
  return {
    topic: renderTheoryTopicJson(json),
    envelope,
    readingMinutes: Math.max(1, Math.round(countTopicWords(json) / 200)),
    metaDescription: topicMetaDescription(json),
  };
}

const META_DESCRIPTION_MAX = 160;
// A subtitle at least this long is a real sentence and reads well as a
// snippet; shorter ones are taglines ("buen, gran, algún…", "as / in the
// capacity of") that tell a searcher nothing.
const SUBTITLE_AS_DESCRIPTION_MIN = 100;

function inlineText(nodes: TheoryInlineJson[]): string {
  return nodes.map((n) => (n.kind === 'text' ? n.text : inlineText(n.children))).join('');
}

// Whole sentences shorter than this leave too much of the snippet unused
// ("Turkish has no prepositions."), so the text is cut mid-sentence instead.
const WHOLE_SENTENCES_MIN = 100;

/**
 * Whole sentences of `text` up to the snippet limit when they fill it well
 * enough; otherwise the text cut at a word boundary with an ellipsis.
 */
export function clampToSnippet(text: string, max = META_DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  let out = '';
  for (const sentence of clean.split(/(?<=[.!?])\s+/)) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  if (out.length >= WHOLE_SENTENCES_MIN) return out;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:—-]+$/, '')}…`;
}

/**
 * The topic page's `<meta name="description">`. The subtitle when it is a
 * full sentence, otherwise the opening paragraph of the article — its "what
 * is it?" definition, which is what a searcher wants from the snippet.
 */
export function topicMetaDescription(json: TheoryTopicJson): string {
  if (json.subtitle.length >= SUBTITLE_AS_DESCRIPTION_MIN) return clampToSnippet(json.subtitle);
  for (const section of json.sections) {
    const lead = section.body.find((b) => b.kind === 'paragraph');
    if (lead) return clampToSnippet(inlineText(lead.text));
  }
  return clampToSnippet(json.subtitle);
}

/**
 * Word count over the article JSON, not the rendered tree: `TheorySection.body`
 * is a `ReactNode` by the time `renderTheoryTopicJson` is done, and walking
 * React children to count words is both fragile and unnecessary when the source
 * data is right here.
 *
 * Conjugation-table cells are counted as one word each — they are forms, not
 * prose, and a six-row table is not 40 words of reading.
 */
function countInlineWords(nodes: TheoryInlineJson[]): number {
  let words = 0;
  for (const node of nodes) {
    if (node.kind === 'text') {
      words += node.text.split(/\s+/).filter(Boolean).length;
    } else {
      words += countInlineWords(node.children);
    }
  }
  return words;
}

function countBlockWords(block: TheoryBlockJson): number {
  switch (block.kind) {
    case 'paragraph':
      return countInlineWords(block.text);
    case 'callout':
      return block.children.reduce((n, b) => n + countBlockWords(b), 0);
    case 'example':
      return (
        countInlineWords(block.target) +
        block.en.split(/\s+/).filter(Boolean).length +
        (block.note ? countInlineWords(block.note) : 0)
      );
    case 'list':
      return block.items.reduce(
        (n, item) => n + item.reduce((m, b) => m + countBlockWords(b), 0),
        0,
      );
    case 'conjugation-table':
      return block.head.length + block.rows.reduce((n, row) => n + row.length, 0);
  }
}

export function countTopicWords(json: TheoryTopicJson): number {
  return json.sections.reduce(
    (n, section) =>
      n +
      section.title.split(/\s+/).filter(Boolean).length +
      section.body.reduce((m, block) => m + countBlockWords(block), 0),
    json.title.split(/\s+/).filter(Boolean).length +
      json.subtitle.split(/\s+/).filter(Boolean).length,
  );
}
