import Link from 'next/link';
import type { PublicLanguage } from '@language-drill/shared';
import type { PublicTopicSummary } from '@language-drill/api-client';
import { fetchPublicTopicList } from '../../../lib/public-theory';
import {
  grammarIndexHref,
  grammarTopicHref,
  LANGUAGE_LABEL,
  verbIndexHref,
} from '../../../lib/public-paths';
import { groupTopicsBySubject } from '../../../lib/public-grammar-subjects';
import { PublicHeader } from '../public-header';
import { GrammarIndexSearch } from './grammar-index-search';

/**
 * Grouped by SUBJECT, not CEFR level: Search Console showed learners look
 * grammar up by subject ("imperfect tense spanish", "que vs cual"), never by
 * level. The level is a tag on each row instead. See
 * `lib/public-grammar-subjects.ts` for the grouping and ordering.
 *
 * Pure presentational list — no fetching, so it is testable without mocking
 * `fetch`. `GrammarIndex` below is the async component that supplies `topics`.
 * Every topic stays in the server-rendered HTML (search only hides rows), so a
 * crawler reaches all of them from here.
 */
export function GrammarIndexBody({
  lang,
  topics,
}: {
  lang: PublicLanguage;
  topics: PublicTopicSummary[];
}) {
  const groups = groupTopicsBySubject(topics);
  return (
    <div className="flex flex-col gap-s-4">
      <nav aria-label="Subjects" className="flex flex-wrap gap-s-2">
        {groups.map(({ id, label, topics: rows }) => (
          <a
            key={id}
            href={`#${id}`}
            className="t-small rounded-full border border-rule bg-card px-s-3 py-[5px] text-ink-2 no-underline hover:border-rule-strong hover:text-ink"
          >
            {label} <span className="font-mono text-[11px] text-ink-mute">{rows.length}</span>
          </a>
        ))}
      </nav>
      <div data-grammar-index>
        {groups.map(({ id, label, topics: rows }) => (
          <section key={id} id={id} className="scroll-mt-s-6 pt-s-5">
            <div className="flex items-baseline gap-s-3 border-b border-rule pb-s-2">
              <h2 className="t-display-s m-0">{label}</h2>
              <span className="t-small ml-auto text-ink-mute">
                {rows.length} {rows.length === 1 ? 'topic' : 'topics'}
              </span>
            </div>
            <ul className="m-0 list-none p-0">
              {rows.map((topic) => (
                <li
                  key={topic.id}
                  data-topic-row
                  data-search={`${topic.title} ${topic.subtitle} ${topic.cefr} ${label}`.toLowerCase()}
                >
                  <Link
                    href={grammarTopicHref(lang, topic.id)}
                    className="flex items-baseline gap-s-4 border-b border-rule py-s-3 no-underline"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
                      <span className="t-body font-medium text-ink">{topic.title}</span>
                      <span className="t-small text-ink-mute">{topic.subtitle}</span>
                      {topic.hasConjugationDrill && (
                        <span className="t-mono text-[11px] text-accent-2">
                          free conjugation drill
                        </span>
                      )}
                    </span>
                    <span className="t-mono shrink-0 text-[11px] tracking-[1px] text-ink-mute">
                      {topic.cefr}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export async function GrammarIndex({ lang }: { lang: PublicLanguage }) {
  const topics = await fetchPublicTopicList(lang);
  const languageName = LANGUAGE_LABEL[lang];
  return (
    <div className="mx-auto flex max-w-[860px] flex-col px-s-4 py-s-6">
      <PublicHeader activeLanguage={lang} languageHref={(l) => grammarIndexHref(l)} />
      <main className="flex flex-col gap-s-5 pt-s-6">
        <div className="flex flex-col gap-s-2">
          <h1 className="t-display-l">{languageName} grammar</h1>
          <p className="t-body text-ink-mute">
            {topics.length} explanations, grouped by subject and tagged with their level.
            Free to read, no account.
          </p>
          {lang === 'TR' && (
            <p className="t-small m-0">
              <Link
                href={verbIndexHref('TR')}
                className="text-ink-2 underline underline-offset-2 hover:text-ink"
              >
                Turkish verb conjugation tables →
              </Link>
            </p>
          )}
        </div>
        <GrammarIndexSearch />
        <GrammarIndexBody lang={lang} topics={topics} />
      </main>
    </div>
  );
}
