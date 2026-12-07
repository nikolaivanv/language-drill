import Link from 'next/link';
import {
  TR_SECTIONS,
  TR_VERBS,
  conjugate,
  isPublishedCell,
  practicePointFor,
  type TrSectionId,
  type TrVerbEntry,
  type TrVerbPattern,
} from '@language-drill/shared';
import {
  grammarIndexHref,
  grammarTopicHref,
  LANGUAGE_LABEL,
  publicLevelFor,
  tryFormsHref,
  verbHref,
  verbIndexHref,
} from '../../../lib/public-paths';
import { SITE_NAME } from '../../../lib/public-metadata';
import { PublicHeader } from '../public-header';
import { AppFooter } from '../../shell/app-footer';
import { ConjugationTable } from './conjugation-table';

const SITE = 'https://www.langdrill.app';

const PATTERN_LABEL: Record<TrVerbPattern, string> = {
  regular: 'regular verbs',
  'vowel-stem': 'vowel-stem verbs',
  't-to-d': 'verbs that soften t → d',
  'r-aorist': 'verbs with a bare -r aorist',
  'de-ye': 'de- / ye- verbs',
  compound: 'compound verbs',
};

const KEY_FORM_SECTIONS: readonly { id: TrSectionId; label: string }[] = [
  { id: 'present-continuous', label: 'Present' },
  { id: 'past', label: 'Past' },
  { id: 'future', label: 'Future' },
];

/**
 * The 1sg positive present / past / future — the three forms a "gitmek
 * conjugation" searcher most likely wants, shown above the tables and quoted in
 * the meta description. Gated by `isPublishedCell` like every other cell.
 */
export function keyForms(verb: TrVerbEntry): { label: string; form: string }[] {
  return KEY_FORM_SECTIONS.filter((s) => isPublishedCell(verb, s.id, '1sg', 'pos', false)).map(
    (s) => ({ label: s.label, form: conjugate(verb, s.id, '1sg', 'pos', false) }),
  );
}

/**
 * Up to `max` other verbs sharing this verb's pattern: the ones after it in list
 * order, wrapping to the start of the pattern. A sliding window rather than the
 * first `max` of the pattern, so every verb in a pattern with another member is
 * linked from some other verb page — not just the first few of each group.
 */
export function samePatternVerbs(verb: TrVerbEntry, max = 4): TrVerbEntry[] {
  const group = TR_VERBS.filter((v) => v.pattern === verb.pattern);
  const i = group.findIndex((v) => v.slug === verb.slug);
  const others = [...group.slice(i + 1), ...group.slice(0, Math.max(i, 0))];
  return others.slice(0, max);
}

/**
 * `Turkish verbs › gitmek`, plus the matching `BreadcrumbList` JSON-LD —
 * the same shape as `TopicBreadcrumbs` on the grammar pages.
 */
function VerbBreadcrumbs({ verb }: { verb: TrVerbEntry }) {
  const index = verbIndexHref('TR');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Turkish verbs', item: `${SITE}${index}` },
      { '@type': 'ListItem', position: 3, name: verb.infinitive },
    ],
  };
  const link = 'text-ink-2 underline-offset-[3px] hover:text-ink hover:underline';
  return (
    <>
      <nav aria-label="Breadcrumb" className="border-b border-rule py-s-3">
        <ol className="t-body m-0 flex list-none flex-wrap items-baseline gap-x-s-2 gap-y-[2px] p-0">
          <li>
            <Link href={index} className={link}>
              Turkish verbs
            </Link>
          </li>
          <li aria-hidden="true" className="text-ink-mute">›</li>
          <li aria-current="page" className="font-medium text-ink" lang="tr">
            {verb.infinitive}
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

/**
 * The public conjugation page for one Turkish verb (`/turkish/verbs/<slug>`).
 *
 * An SEO entry page: the hero answers the query (infinitive, gloss, the three
 * key forms) and every `TR_SECTIONS` table follows in curriculum order, each
 * anchored by its section id (`#aorist`) so topic pages can deep-link. Each
 * section routes on to the grammar topic that explains it and — only where
 * `practicePointFor` says the public drill has rows — to that drill.
 *
 * Pure server component over committed data: no fetch, no client JS, every link
 * a server-rendered `<a>`.
 */
export function VerbPage({ verb }: { verb: TrVerbEntry }) {
  const forms = keyForms(verb);
  const related = samePatternVerbs(verb);
  const relatedHeading = `More ${PATTERN_LABEL[verb.pattern]}`;

  return (
    <div className="mx-auto flex max-w-[1080px] flex-col px-s-4 py-s-6">
      <PublicHeader activeLanguage="TR" languageHref={(l) => grammarIndexHref(l)} />
      <main className="flex flex-col gap-s-6 pt-s-6">
        <VerbBreadcrumbs verb={verb} />

        <div className="flex flex-col gap-s-3">
          <span className="t-mono text-[11px] tracking-[1px] text-ink-mute uppercase">
            {verb.cefr} · {LANGUAGE_LABEL.TR} verb
          </span>
          <h1 className="t-display-l">
            <span lang="tr">{verb.infinitive}</span> conjugation
          </h1>
          <p className="t-body m-0 text-ink-mute">{verb.gloss}</p>
          {forms.length > 0 && (
            <dl className="m-0 flex flex-wrap gap-x-s-6 gap-y-s-2">
              {forms.map((f) => (
                <div key={f.label} className="flex items-baseline gap-s-2">
                  <dt className="t-mono text-[11px] tracking-[1px] text-ink-mute uppercase">
                    {f.label}
                  </dt>
                  <dd className="t-body m-0 font-medium text-ink" lang="tr">
                    {f.form}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="t-body m-0 max-w-[68ch] text-ink-2">{verb.note}</p>
          {verb.example && (
            <p className="t-body m-0 text-ink-2">
              <span lang="tr" className="font-medium text-ink">{verb.example.tr}</span>{' '}
              <span className="text-ink-mute">— {verb.example.en}</span>
            </p>
          )}
        </div>

        <div className="flex flex-col gap-s-8">
          {TR_SECTIONS.map((section) => {
            const practiceKey = practicePointFor(section.id);
            // Narrowed like `grammar-topic.tsx`: a level the public drill does
            // not offer would build a `tryFormsHref` the API rejects with a 400.
            const practiceLevel = publicLevelFor('TR', section.cefr);
            return (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className="flex scroll-mt-[96px] flex-col gap-s-3"
              >
                <div className="flex flex-wrap items-baseline gap-x-s-3 gap-y-s-1">
                  <h2 id={`${section.id}-title`} className="t-display-s m-0">
                    {section.title}
                  </h2>
                  <span className="t-mono text-[11px] tracking-[1px] text-ink-mute uppercase">
                    {section.cefr}
                  </span>
                </div>
                <ConjugationTable verb={verb} section={section} />
                <div className="t-small flex flex-wrap gap-x-s-5 gap-y-s-2">
                  <Link
                    href={grammarTopicHref('TR', section.topicSlug)}
                    className="text-ink-2 underline underline-offset-2 hover:text-ink"
                  >
                    How it works →
                  </Link>
                  {practiceKey && practiceLevel && (
                    <Link
                      href={tryFormsHref('TR', practiceLevel, practiceKey)}
                      className="text-ink-2 underline underline-offset-2 hover:text-ink"
                    >
                      Practice →
                    </Link>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {related.length > 0 && (
          <nav aria-label={relatedHeading} className="flex flex-col gap-s-3 border-t border-rule pt-s-6">
            <div className="flex flex-wrap items-baseline justify-between gap-s-3">
              <h2 className="t-mono m-0 text-[11px] font-normal tracking-[1.6px] text-ink-mute uppercase">
                {relatedHeading}
              </h2>
              <Link
                href={verbIndexHref('TR')}
                className="t-small shrink-0 text-ink-2 underline underline-offset-2 hover:text-ink"
              >
                All Turkish verbs →
              </Link>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-x-s-6 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((v) => (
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
          </nav>
        )}
      </main>
      <AppFooter />
    </div>
  );
}
