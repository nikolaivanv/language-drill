import Link from 'next/link';
import type { PublicLanguage, RelatedTheoryTopics } from '@language-drill/api-client';
import { grammarTopicHref } from '../../../lib/public-paths';

const GROUP_LABEL: Record<keyof RelatedTheoryTopics, string> = {
  buildsOn: 'Builds on',
  leadsTo: 'Leads to',
  siblings: 'Related',
};

const GROUP_KEYS = ['buildsOn', 'leadsTo', 'siblings'] as const;

/**
 * Compact link lists to each related topic — one column per relation, plain
 * rows with the level as a tag, not a card per topic: five cards filled a
 * screen for what is a handful of links. `ref.topicId` is the URL slug
 * (grammar-point key minus the language prefix) — `filterApprovedRelated` on
 * the API side already dropped any reference without an approved page, so
 * every row here resolves.
 *
 * Only groups with at least one reference render; the whole section is
 * omitted when all three are empty rather than showing an empty shell.
 */
export function RelatedTopicsGrid({
  lang,
  related,
}: {
  lang: PublicLanguage;
  related: RelatedTheoryTopics;
}) {
  const groups = GROUP_KEYS.map((key) => ({ key, refs: related[key] })).filter(
    (g) => g.refs.length > 0,
  );

  if (groups.length === 0) return null;

  return (
    <section
      aria-label="Related topics"
      className="grid grid-cols-1 gap-x-s-6 gap-y-s-5 border-t border-rule pt-s-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {groups.map(({ key, refs }) => (
        <div key={key} className="flex flex-col gap-s-2">
          <h2 className="t-mono m-0 text-[11px] font-normal tracking-[1.6px] text-ink-mute uppercase">
            {GROUP_LABEL[key]}
          </h2>
          <ul className="m-0 list-none p-0">
            {refs.map((ref) => (
              <li key={ref.topicId} className="border-b border-rule">
                <Link
                  href={grammarTopicHref(lang, ref.topicId)}
                  className="flex items-baseline justify-between gap-s-3 py-[7px] text-ink-2 no-underline hover:text-ink"
                >
                  <span className="t-small">{ref.title}</span>
                  <span className="t-mono shrink-0 text-[11px] text-ink-mute">{ref.cefr}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
