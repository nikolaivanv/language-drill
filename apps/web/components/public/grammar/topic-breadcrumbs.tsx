import Link from 'next/link';
import type { PublicLanguage } from '@language-drill/shared';
import { grammarIndexHref, LANGUAGE_LABEL } from '../../../lib/public-paths';
import { SITE_NAME } from '../../../lib/public-metadata';

const SITE = 'https://www.langdrill.app';

export type BreadcrumbSubject = { id: string; label: string };

/**
 * Visible breadcrumb trail + a matching `BreadcrumbList` JSON-LD block, so a
 * search result can show the trail Google renders for an article.
 *
 * The trail is `Spanish grammar › Verb tenses › The Imperfect Tense` — the
 * SUBJECT, not the CEFR level, because the hub is grouped by subject and that
 * is how a reader who landed here from search looks for the next topic. It is
 * set at body size in its own bar rather than as small grey text: it is the
 * main way off a topic page into the rest of the library. The site itself is
 * not a crumb — the header's logo already links home.
 *
 * `subject` is null when the hub list could not be fetched (the topic page
 * degrades rather than failing); the trail then skips straight to the title.
 * The JSON-LD stays three levels deep either way: a fragment URL (`#tenses`)
 * is not a distinct page to put in a `BreadcrumbList`.
 */
export function TopicBreadcrumbs({
  lang,
  subject,
  title,
}: {
  lang: PublicLanguage;
  subject: BreadcrumbSubject | null;
  title: string;
}) {
  const languageName = LANGUAGE_LABEL[lang];
  const hub = grammarIndexHref(lang);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE },
      { '@type': 'ListItem', position: 2, name: `${languageName} grammar`, item: `${SITE}${hub}` },
      { '@type': 'ListItem', position: 3, name: title },
    ],
  };
  const link = 'text-ink-2 underline-offset-[3px] hover:text-ink hover:underline';
  return (
    <>
      <nav aria-label="Breadcrumb" className="border-b border-rule py-s-3">
        <ol className="t-body m-0 flex list-none flex-wrap items-baseline gap-x-s-2 gap-y-[2px] p-0">
          <li>
            <Link href={hub} className={link}>
              {languageName} grammar
            </Link>
          </li>
          {subject && (
            <>
              <li aria-hidden="true" className="text-ink-mute">›</li>
              <li>
                <Link href={`${hub}#${subject.id}`} className={link}>
                  {subject.label}
                </Link>
              </li>
            </>
          )}
          <li aria-hidden="true" className="text-ink-mute">›</li>
          <li aria-current="page" className="font-medium text-ink">{title}</li>
        </ol>
      </nav>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
