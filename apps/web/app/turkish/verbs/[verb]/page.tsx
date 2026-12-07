import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TR_SECTIONS, TR_VERBS, findTrVerb, type TrVerbEntry } from '@language-drill/shared';
import { keyForms, VerbPage } from '../../../../components/public/verbs/verb-page';
import { verbHref } from '../../../../lib/public-paths';
import { publicPageMetadata } from '../../../../lib/public-metadata';

// The verb list is committed data (`TR_VERBS`), so every page is built at
// `next build` and any other slug 404s — no runtime render, no API call.
export const dynamicParams = false;

export function generateStaticParams(): { verb: string }[] {
  return TR_VERBS.map((v) => ({ verb: v.slug }));
}

type Params = { params: Promise<{ verb: string }> };

/**
 * `findTrVerb` takes the raw (`görmek`) or percent-encoded (`g%C3%B6rmek`)
 * segment and NFC-normalises it, so either form of a non-ASCII slug resolves.
 */
async function resolveVerb(params: Params['params']): Promise<TrVerbEntry> {
  const { verb } = await params;
  const entry = findTrVerb(verb);
  if (!entry) notFound();
  return entry;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const verb = await resolveVerb(params);
  const forms = keyForms(verb)
    .map((f) => `${f.label.toLowerCase()} ${f.form}`)
    .join(', ');
  return publicPageMetadata({
    // "core", not "all": the page shows the TR_SECTIONS tenses and moods, not
    // e.g. the pluperfect or the future-in-the-past.
    title: `${verb.infinitive} conjugation — core Turkish tenses`,
    description:
      `${verb.infinitive} (${verb.gloss}) conjugated in ${TR_SECTIONS.length} core Turkish tenses and moods: ${forms}. ` +
      'Positive, negative and question forms for each person.',
    path: verbHref('TR', verb.slug),
  });
}

export default async function TurkishVerbPage({ params }: Params) {
  return <VerbPage verb={await resolveVerb(params)} />;
}
