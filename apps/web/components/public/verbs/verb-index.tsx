import Link from 'next/link';
import { TR_VERBS, type TrVerbEntry, type TrVerbPattern } from '@language-drill/shared';
import { grammarIndexHref, verbHref } from '../../../lib/public-paths';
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
        <div className="flex flex-col gap-s-2">
          <h1 className="t-display-l">Turkish verb conjugation</h1>
          <p className="t-body text-ink-mute">
            {TR_VERBS.length} common verbs, each conjugated in every tense, grouped by how they
            behave.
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
