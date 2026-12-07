import Link from 'next/link';
import { Button } from '../ui/button';
import { PublicHeader } from '../public/public-header';
import { LANDING_PATH, grammarIndexHref } from '../../lib/public-paths';

/**
 * The 404 page, in the two places it can appear.
 *
 * - `app` renders INSIDE the signed-in shell, so the nav rail already offers
 *   every destination; the page only needs to say what happened and point at
 *   the one place a learner most likely meant to be (today).
 * - `public` renders for a signed-out visitor with the public header, and has
 *   to do the nav's job itself: a short list of the places that exist without
 *   an account. "Only offer what exists" — every suggestion here is a live,
 *   public route.
 *
 * The heading is said in each target language in the display serif: the
 * typeface that marks target-language text everywhere else on the site.
 */

const IN_OTHER_LANGUAGES = [
  { lang: 'es', text: 'Página no encontrada' },
  { lang: 'de', text: 'Seite nicht gefunden' },
  { lang: 'tr', text: 'Sayfa bulunamadı' },
] as const;

function Message({ lede }: { lede: string }) {
  return (
    <div className="flex flex-col gap-s-3">
      <p className="t-mono text-[13px] text-ink-mute">404</p>
      <h1 className="t-display-l">This page doesn&rsquo;t exist.</h1>
      <p className="font-display text-[17px] text-ink-mute">
        {IN_OTHER_LANGUAGES.map((entry, i) => (
          <span key={entry.lang}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <span lang={entry.lang}>{entry.text}</span>
          </span>
        ))}
      </p>
      <p className="t-body-l max-w-[52ch]">{lede}</p>
    </div>
  );
}

export function AppNotFound() {
  return (
    <div className="flex flex-col gap-s-6 py-s-6">
      <Message lede="The link may be out of date, or the address mistyped. Everything else is where you left it — pick up from the menu, or go back to today." />
      <div className="flex flex-wrap gap-s-3">
        <Button href="/home" variant="primary">
          go to today
        </Button>
        <Button href="/drill" variant="ghost">
          start a drill
        </Button>
      </div>
    </div>
  );
}

interface Suggestion {
  href: string;
  title: string;
  blurb: string;
}

const LANGUAGE_SUGGESTIONS: readonly Suggestion[] = [
  {
    href: LANDING_PATH.ES,
    title: 'Spanish',
    blurb: 'Type verb forms and get them checked instantly.',
  },
  {
    href: LANDING_PATH.DE,
    title: 'German',
    blurb: 'Verb forms, adjective endings and weak nouns.',
  },
  {
    href: LANDING_PATH.TR,
    title: 'Turkish',
    blurb: 'Tenses, case and possessive suffixes.',
  },
];

const GRAMMAR_SUGGESTIONS: readonly Suggestion[] = [
  { href: grammarIndexHref('ES'), title: 'Spanish grammar', blurb: 'Every rule, by level.' },
  { href: grammarIndexHref('DE'), title: 'German grammar', blurb: 'Every rule, by level.' },
  { href: grammarIndexHref('TR'), title: 'Turkish grammar', blurb: 'Every rule, by level.' },
];

function SuggestionList({ label, items }: { label: string; items: readonly Suggestion[] }) {
  return (
    <section aria-label={label} className="flex flex-col gap-s-3">
      <h2 className="t-small font-medium text-ink-mute">{label}</h2>
      <ul className="m-0 grid list-none gap-s-3 p-0 sm:grid-cols-3">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex h-full flex-col gap-[4px] rounded-md border border-rule bg-card px-s-4 py-s-3 no-underline transition-colors duration-150 hover:border-ink"
            >
              <span className="text-[15px] font-medium text-ink">
                {item.title} <span aria-hidden="true">→</span>
              </span>
              <span className="t-small">{item.blurb}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PublicNotFound() {
  return (
    <div className="mx-auto flex max-w-[720px] flex-col px-s-4 py-s-6">
      <PublicHeader />
      <main className="flex flex-col gap-s-8 pt-s-7">
        <Message lede="The link may be out of date, or the address mistyped. Here are a few places to go instead — none of them need an account." />
        <SuggestionList label="Practise forms, no signup" items={LANGUAGE_SUGGESTIONS} />
        <SuggestionList label="Read the grammar" items={GRAMMAR_SUGGESTIONS} />
        <p className="t-body">
          Or start from the <Link href="/" className="text-ink underline underline-offset-2">home page</Link>
          {' '}to see what LangDrill is, or{' '}
          <Link href="/sign-in" className="text-ink underline underline-offset-2">sign in</Link>
          {' '}to your account.
        </p>
      </main>
    </div>
  );
}
