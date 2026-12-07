import Link from 'next/link';
import { TR_SECTIONS, TR_VERBS, type TrVerbEntry, type TrVerbPattern } from '@language-drill/shared';
import { grammarIndexHref, verbHref, verbIndexHref } from '../../../lib/public-paths';
import { SITE_NAME } from '../../../lib/public-metadata';
import { PublicHeader } from '../public-header';
import { AppFooter } from '../../shell/app-footer';

const GROUPS: readonly { pattern: TrVerbPattern; label: string }[] = [
  { pattern: 'regular', label: 'Regular verbs' },
  { pattern: 'vowel-stem', label: 'Vowel-stem verbs' },
  { pattern: 't-to-d', label: 'Verbs that soften t → d' },
  { pattern: 'r-aorist', label: 'Verbs with a bare -r aorist' },
  { pattern: 'de-ye', label: 'de- / ye- verbs' },
  { pattern: 'compound', label: 'Compound verbs' },
];

const SITE = 'https://www.langdrill.app';

/**
 * `Turkish grammar › Turkish verbs`, plus the matching `BreadcrumbList` JSON-LD —
 * the index's way back into the grammar library, in the same bar the verb pages
 * and `TopicBreadcrumbs` use.
 */
function VerbIndexBreadcrumbs() {
  const hub = grammarIndexHref('TR');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Turkish grammar', item: `${SITE}${hub}` },
      { '@type': 'ListItem', position: 3, name: 'Turkish verbs', item: `${SITE}${verbIndexHref('TR')}` },
    ],
  };
  const link = 'text-ink-2 underline-offset-[3px] hover:text-ink hover:underline';
  return (
    <>
      <nav aria-label="Breadcrumb" className="border-b border-rule py-s-3">
        <ol className="t-body m-0 flex list-none flex-wrap items-baseline gap-x-s-2 gap-y-[2px] p-0">
          <li>
            <Link href={hub} className={link}>
              Turkish grammar
            </Link>
          </li>
          <li aria-hidden="true" className="text-ink-mute">›</li>
          <li aria-current="page" className="font-medium text-ink">
            Turkish verbs
          </li>
        </ol>
      </nav>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}

/** `/turkish/verbs`: every verb with a conjugation page, grouped by pattern. Static. */
export function VerbIndex() {
  const groups = GROUPS.map((g) => ({
    ...g,
    verbs: TR_VERBS.filter((v: TrVerbEntry) => v.pattern === g.pattern),
  })).filter((g) => g.verbs.length > 0);

  return (
    <div className="mx-auto flex max-w-[860px] flex-col px-s-4 py-s-6">
      <PublicHeader activeLanguage="TR" languageHref={(l) => grammarIndexHref(l)} />
      <main className="flex flex-col gap-s-5 pt-s-6">
        <VerbIndexBreadcrumbs />
        <div className="flex flex-col gap-s-2">
          <h1 className="t-display-l">Turkish verb conjugation</h1>
          <p className="t-body text-ink-mute">
            {TR_VERBS.length} common verbs, each conjugated in {TR_SECTIONS.length} core tenses and
            moods, grouped by how they behave.
          </p>
        </div>
        {groups.map((g) => (
          <section key={g.pattern} className="flex flex-col">
            <div className="flex items-baseline gap-s-3 border-b border-rule pb-s-2">
              <h2 className="t-display-s m-0">{g.label}</h2>
              <span className="t-small ml-auto text-ink-mute">{g.verbs.length}</span>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-x-s-6 p-0 sm:grid-cols-2">
              {g.verbs.map((v) => (
                <li key={v.slug} className="border-b border-rule">
                  <Link
                    href={verbHref('TR', v.slug)}
                    className="flex items-baseline justify-between gap-s-3 py-[7px] text-ink-2 no-underline hover:text-ink"
                  >
                    <span className="t-small" lang="tr">{v.infinitive}</span>
                    <span className="t-small shrink-0 text-ink-mute">{v.gloss}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <AppFooter />
    </div>
  );
}
