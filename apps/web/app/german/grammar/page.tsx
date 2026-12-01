import type { Metadata } from 'next';
import { GrammarIndex } from '../../../components/public/grammar/grammar-index';
import { publicPageMetadata } from '../../../lib/public-metadata';

// `next build` must not call the live API — see `GrammarIndex` / F2 in the
// final-fix findings — so this page renders at request time. The topic-list
// fetch inside it is still served from Next's Data Cache: `force-dynamic` only
// downgrades fetches that carry no cache config of their own, and
// `lib/public-theory.ts` passes an explicit `revalidate`. A page-level
// `revalidate` export would be ignored here, so there is none.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'German grammar explained — every topic, A1 to B2',
  description:
    'Clear explanations of German grammar, ordered the way a course teaches it: '
    + 'cases, verb forms, word order and adjective endings, each with examples. Free, no signup.',
  path: '/german/grammar',
});

export default function GermanGrammarIndexPage() {
  return <GrammarIndex lang="DE" />;
}
