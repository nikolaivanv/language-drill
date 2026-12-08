import type { Metadata } from 'next';
import { LanguageLanding } from '../../components/public/language-landing';
import { publicPageMetadata } from '../../lib/public-metadata';

export const metadata: Metadata = publicPageMetadata({
  title: 'Turkish grammar practice online — tenses, cases, suffixes',
  description:
    'Free Turkish grammar practice: type tense, case and possessive forms and get them graded instantly, no signup. With a free account: cloze, translation, dictation and free writing with feedback.',
  path: '/turkish',
});

// Three explicit routes rather than one `[language]` segment at the app root:
// a root-level dynamic segment would capture every otherwise-unmatched path and
// turn 404s into this page, and it would have to coexist with the Clerk
// middleware's public-route matcher. Explicit is cheaper to reason about than
// clever here, and each language gets its own metadata anyway.
export default function TrLandingPage() {
  return <LanguageLanding lang="TR" />;
}
