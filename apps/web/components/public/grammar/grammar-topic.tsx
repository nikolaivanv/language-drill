import Link from 'next/link';
import type { PublicLanguage } from '@language-drill/shared';
import type { PublicTopicSummary } from '@language-drill/api-client';
import { fetchPublicTopic, fetchPublicTopicList } from '../../../lib/public-theory';
import {
  grammarIndexHref,
  grammarTopicHref,
  LANGUAGE_LABEL,
  publicLevelFor,
  tryFormsHref,
} from '../../../lib/public-paths';
import { PublicHeader } from '../public-header';
import { AppFooter } from '../../shell/app-footer';
import { TopicBreadcrumbs } from './topic-breadcrumbs';
import { TopicToc } from './topic-toc';
import { PracticeRail } from './practice-rail';
import { QuickCheck } from './quick-check';
import { RelatedTopicsGrid } from './related-topics-grid';

export type PagerNeighbour = { id: string; title: string; cefr: string };

/**
 * Neighbours within the same CEFR level, in the hub's own sort order.
 *
 * `current.id` must be the URL SLUG (`a2-ser-vs-estar`), matching
 * `PublicTopicSummary.id` from the hub list — NOT the full grammar-point key
 * (`es-a2-ser-vs-estar`) that `TheoryTopic.id` carries. The two id spaces meet
 * right here, which is why `GrammarTopic` below passes the route's `topicId`
 * param rather than `topic.id`.
 */
export function pagerNeighbours(
  topics: PublicTopicSummary[],
  current: { id: string; cefr: string },
): { previous: PagerNeighbour | null; next: PagerNeighbour | null } {
  const sameLevel = sameLevelTopics(topics, current.cefr);
  const i = sameLevel.findIndex((t) => t.id === current.id);
  if (i === -1) return { previous: null, next: null };
  const at = (n: number): PagerNeighbour | null => {
    const t = sameLevel[n];
    return t ? { id: t.id, title: t.title, cefr: t.cefr } : null;
  };
  return { previous: at(i - 1), next: at(i + 1) };
}

/**
 * Every topic at `cefr`, in the hub's own sort order (curriculum `order`, a
 * null order last, title tie-break — see `groupTopicsByLevel`).
 */
export function sameLevelTopics(topics: PublicTopicSummary[], cefr: string): PublicTopicSummary[] {
  return topics
    .filter((t) => t.cefr === cefr)
    .sort(
      (x, y) =>
        (x.order ?? Number.MAX_SAFE_INTEGER) - (y.order ?? Number.MAX_SAFE_INTEGER) ||
        x.title.localeCompare(y.title),
    );
}

/**
 * Plain links to every OTHER topic at the current level.
 *
 * This exists for crawl paths, not navigation polish. Search Console showed
 * ~50 of 312 topic pages indexed and the rest "Discovered – currently not
 * indexed" (never fetched): Google only follows links from pages it already
 * values, and each indexed topic linked to just 2–6 others (pager + related),
 * so the indexed set barely pointed at the rest. A level list gives every
 * indexed page an edge to its whole level (~20–30 pages) and makes each topic
 * reachable from every sibling. Keep it server-rendered `<a>`s.
 *
 * Renders nothing when the current topic is alone at its level.
 */
export function LevelTopicList({
  lang,
  cefr,
  currentId,
  topics,
}: {
  lang: PublicLanguage;
  cefr: string;
  currentId: string;
  topics: PublicTopicSummary[];
}) {
  const others = sameLevelTopics(topics, cefr).filter((t) => t.id !== currentId);
  if (others.length === 0) return null;
  const languageName = LANGUAGE_LABEL[lang];
  return (
    <nav
      aria-label={`More ${cefr} ${languageName} grammar`}
      className="flex flex-col gap-s-3 border-t border-rule pt-s-6"
    >
      <div className="flex items-baseline justify-between gap-s-3">
        <h2 className="t-mono m-0 text-[11px] font-normal tracking-[1.6px] text-ink-mute uppercase">
          More {cefr} {languageName} grammar
        </h2>
        <Link
          href={`${grammarIndexHref(lang)}#${cefr.toLowerCase()}`}
          className="t-small shrink-0 text-ink-mute underline underline-offset-2 hover:text-ink"
        >
          All {languageName} grammar →
        </Link>
      </div>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-s-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((t) => (
          <li key={t.id} className="border-b border-rule">
            <Link
              href={grammarTopicHref(lang, t.id)}
              className="t-small block py-[7px] text-ink-2 no-underline hover:text-ink"
            >
              {t.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Prev/next within the current CEFR level. Renders nothing (no `<nav>` at
 * all) when a level has only one topic — both arms absent is not a degraded
 * state, it is the honest edge case.
 */
export function TopicPager({
  lang,
  previous,
  next,
}: {
  lang: PublicLanguage;
  previous: PagerNeighbour | null;
  next: PagerNeighbour | null;
}) {
  if (!previous && !next) return null;
  return (
    <nav
      aria-label="More in this level"
      className="flex flex-col gap-s-3 border-t border-rule pt-s-5 sm:flex-row sm:justify-between"
    >
      {previous && (
        <Link
          href={grammarTopicHref(lang, previous.id)}
          className="flex flex-col gap-[2px] rounded-lg border border-rule p-s-4 no-underline"
        >
          <span className="t-mono text-[11px] text-ink-mute">← previous</span>
          <span className="t-body font-medium text-ink">{previous.title}</span>
        </Link>
      )}
      {next && (
        <Link
          href={grammarTopicHref(lang, next.id)}
          className="ml-auto flex flex-col gap-[2px] rounded-lg border border-rule p-s-4 text-right no-underline"
        >
          <span className="t-mono text-[11px] text-ink-mute">next →</span>
          <span className="t-body font-medium text-ink">{next.title}</span>
        </Link>
      )}
    </nav>
  );
}

/**
 * The topic page itself: hero, breadcrumbs, TOC, article body, practise rail,
 * related topics, prev/next pager. Everything here runs server-side with no
 * hooks of its own — `renderTheoryTopicJson` (inside `fetchPublicTopic`) is a
 * pure function, so the whole article is in the initial HTML a crawler sees.
 * `TopicToc` is the one client component in the tree, and only for the
 * scroll-spy highlight; its anchors are plain server-rendered `<a href="#…">`.
 *
 * The hub list is fetched alongside the topic (not after) to compute the
 * pager and the level list — nothing else on this page needs it, so there is
 * no reason to wait for it serially.
 *
 * The two fetches intentionally carry OPPOSITE error policies. `fetchPublicTopic`
 * is the article — the page IS the content — so its throw-on-failure policy
 * (see `lib/public-theory.ts`) is left untouched: a 500 there must surface as a
 * 500, not a lie. `fetchPublicTopicList` here feeds only the prev/next pager
 * and the level list, so a list-endpoint outage must not take out all 312
 * topic pages for the sake of them — it is caught and degraded to neither,
 * the same reasoning `language-landing.tsx` applies to its points list.
 */
export async function GrammarTopic({
  lang,
  topicId,
}: {
  lang: PublicLanguage;
  topicId: string;
}) {
  const [{ topic, envelope, readingMinutes }, topics] = await Promise.all([
    fetchPublicTopic(lang, topicId),
    fetchPublicTopicList(lang).catch(() => null),
  ]);

  const { previous, next } = topics
    ? pagerNeighbours(topics, { id: topicId, cefr: topic.cefr })
    : { previous: null, next: null };
  const tocSections = topic.sections.map((s) => ({ id: s.id, title: s.title }));
  // `topic.cefr` is a plain string from content_json — narrowed via
  // `publicLevelFor` rather than asserted, so an out-of-range level omits the
  // quick check's drill link instead of building a `tryFormsHref` that 400s.
  const drillLevel = publicLevelFor(lang, topic.cefr);

  return (
    <div className="mx-auto flex max-w-[1080px] flex-col px-s-4 py-s-6">
      <PublicHeader activeLanguage={lang} languageHref={(l) => grammarIndexHref(l)} />
      <main className="flex flex-col gap-s-6 pt-s-6">
        <TopicBreadcrumbs lang={lang} cefr={topic.cefr} title={topic.title} />

        <div className="flex flex-col gap-s-3">
          <div className="flex items-center gap-s-3">
            <span className="t-mono text-[11px] tracking-[1px] text-ink-mute uppercase">
              {topic.cefr} · {LANGUAGE_LABEL[lang]}
            </span>
            <span className="t-small text-ink-mute">{readingMinutes} min read</span>
          </div>
          <h1 className="t-display-l">{topic.title}</h1>
          <p className="t-body m-0 text-ink-mute">{topic.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 gap-s-6 lg:grid-cols-[1fr_260px] lg:items-start">
          <article className="theory-public flex flex-col">
            {/*
              Not `TheorySections` — that component wraps its children in a
              class-based React error boundary (`TheoryErrorBoundary`), and a
              class component cannot be a Server Component. This page must stay
              a pure Server Component so the article ships as plain HTML with no
              hydration payload (the whole point of this plan). Do not "fix" this
              duplication by reaching for `TheorySections` again — that takes
              every public topic page back to a 500 the way `GrammarTopic` first
              shipped. On a public page a render error is allowed to surface as
              a 500 (malformed content is already rejected upstream by
              `parseTheoryTopicJson`), so no boundary is needed here at all.
              `<h2>` (not the authenticated reader's `<h3>`) because this is the
              article's one level of structure under its single `<h1>`.
            */}
            {topic.sections.map((section) => (
              <section key={section.id} id={section.id} className="theory-section">
                <h2 className="theory-section-title">{section.title}</h2>
                <div className="theory-content">{section.body}</div>
              </section>
            ))}
            <QuickCheck
              items={envelope.quickCheck}
              language={lang}
              cefr={topic.cefr}
              grammarPoint={topic.id}
              drillHref={
                envelope.hasConjugationDrill && drillLevel
                  ? tryFormsHref(lang, drillLevel, topic.id)
                  : null
              }
            />
          </article>
          {/*
            The sticky context belongs HERE, on the whole column — not on the
            TOC inside it. With `sticky` on the nav alone, the nav detached and
            held its offset while the practise rail, an ordinary sibling below
            it in the same flex column, scrolled up underneath and the two
            rendered on top of each other.

            `lg:` only: at `grid-cols-1` this column is a normal block beneath
            the article, and a sticky element there would hover over the prose.
            The max-height plus scroll keeps a long TOC-plus-rail inside the
            viewport instead of clipping its tail behind the fold.
          */}
          <aside
            aria-label="Topic navigation"
            className="flex flex-col gap-s-5 lg:sticky lg:top-[96px] lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
          >
            <TopicToc sections={tocSections} />
            <PracticeRail
              lang={lang}
              cefr={topic.cefr}
              grammarPointKey={topic.id}
              hasConjugationDrill={envelope.hasConjugationDrill}
            />
          </aside>
        </div>

        <RelatedTopicsGrid lang={lang} related={envelope.related} />
        <TopicPager lang={lang} previous={previous} next={next} />
        {topics && (
          <LevelTopicList lang={lang} cefr={topic.cefr} currentId={topicId} topics={topics} />
        )}
      </main>
      <AppFooter />
    </div>
  );
}
