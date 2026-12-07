import Link from 'next/link';
import { TR_SECTIONS, verbsForTopic } from '@language-drill/shared';
import { verbHref } from '../../../lib/public-paths';

/**
 * "Conjugated examples" row on a Turkish grammar topic page: a few verbs from
 * `verbsForTopic`, each deep-linked to the matching table on its verb page.
 * Renders nothing for a topic no conjugation section covers. `ability` and
 * `necessity` share one topic; the first section (ability) wins.
 */
export function TopicVerbExamples({ topicSlug }: { topicSlug: string }) {
  const section = TR_SECTIONS.find((s) => s.topicSlug === topicSlug);
  if (!section) return null;
  const verbs = verbsForTopic(topicSlug);
  if (verbs.length === 0) return null;
  return (
    <nav aria-label="Conjugated examples" className="flex flex-col gap-s-3 border-t border-rule pt-s-6">
      <h2 className="t-mono m-0 text-[11px] font-normal tracking-[1.6px] text-ink-mute uppercase">
        Conjugated examples
      </h2>
      <ul className="m-0 flex list-none flex-wrap gap-x-s-5 gap-y-s-2 p-0">
        {verbs.map((v) => (
          <li key={v.slug}>
            <Link
              href={`${verbHref('TR', v.slug)}#${section.id}`}
              className="t-small text-ink-2 underline underline-offset-2 hover:text-ink"
            >
              <span lang="tr">{v.infinitive}</span> <span className="text-ink-mute">— {v.gloss}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
