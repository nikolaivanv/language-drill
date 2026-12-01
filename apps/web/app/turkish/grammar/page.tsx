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
  title: 'Turkish grammar explained — every topic, A1 to B2',
  description:
    'Clear explanations of Turkish grammar, ordered the way a course teaches it: '
    + 'vowel harmony, cases, suffixes and tenses, each with examples. Free, no signup.',
  path: '/turkish/grammar',
});

export default function TurkishGrammarIndexPage() {
  return <GrammarIndex lang="TR" />;
}
