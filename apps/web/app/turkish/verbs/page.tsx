import type { Metadata } from 'next';
import { TR_SECTIONS } from '@language-drill/shared';
import { VerbIndex } from '../../../components/public/verbs/verb-index';
import { verbIndexHref } from '../../../lib/public-paths';
import { publicPageMetadata } from '../../../lib/public-metadata';

export const metadata: Metadata = publicPageMetadata({
  title: 'Turkish verb conjugation — core tenses, every person',
  description:
    `Conjugation tables for common Turkish verbs in ${TR_SECTIONS.length} core tenses and moods: ` +
    'positive, negative and question forms for each person. Free, no account.',
  path: verbIndexHref('TR'),
});

export default function TurkishVerbIndexPage() {
  return <VerbIndex />;
}
