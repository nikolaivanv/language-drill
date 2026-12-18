import type { Metadata } from 'next';
import { GrammarTopic } from '../../../../components/public/grammar/grammar-topic';
import { fetchPublicTopic } from '../../../../lib/public-theory';
import { grammarTopicHref } from '../../../../lib/public-paths';
import { publicPageMetadata } from '../../../../lib/public-metadata';
import { topicSearchTitle } from '../../../../lib/public-topic-titles';

// One week — must stay a literal for Next, and should match
// `TOPIC_REVALIDATE_SECONDS` in `lib/public-theory.ts` (see why there).
export const revalidate = 604800;

// Required for `revalidate` to cache the PAGE: without it a dynamic segment is
// rendered on every request and only the fetches inside are cached. Empty, so
// `next build` never calls the live API; each topic is built on first visit.
export function generateStaticParams(): { topicId: string }[] {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ topicId: string }>;
}): Promise<Metadata> {
  const { topicId } = await params;
  const slug = decodeURIComponent(topicId);
  const { topic, metaDescription } = await fetchPublicTopic('ES', slug);
  return publicPageMetadata({
    title: topicSearchTitle('ES', slug, topic.title),
    description: metaDescription,
    // The URL slug (`a2-ser-vs-estar`), NOT `topic.id` — that carries the full
    // grammar-point key (`es-a2-ser-vs-estar`) and would build a canonical URL
    // that 404s.
    path: grammarTopicHref('ES', slug),
  });
}

// `generateMetadata` and the page both call `fetchPublicTopic`; Next dedupes
// identical `fetch` calls within a render, so this is one request per visit.
export default async function SpanishGrammarTopicPage({
  params,
}: {
  params: Promise<{ topicId: string }>;
}) {
  const { topicId } = await params;
  return <GrammarTopic lang="ES" topicId={decodeURIComponent(topicId)} />;
}
