import Link from 'next/link';
import { LANGUAGE_NATIVE_NAMES, Language } from '@language-drill/shared';
import type { PublicLanguage } from '@language-drill/api-client';
import { cn } from '../../lib/cn';
import { ThemeCycleButton } from './theme-cycle-button';
import { TrackedLink } from '../analytics/tracked-link';

/**
 * Chrome for the signed-out surfaces: the wordmark, a language rail, and the
 * theme control. Nothing here configures the drill — level and grammar-point
 * selection live with the content, so the header stays the same on every public
 * page and a visitor learns it once.
 *
 * The wordmark matches the marketing pages' `.df-brand-name` (Fraunces 22/600,
 * -0.5px) rather than inventing a second mark, and the rail echoes their
 * language pills. Those styles live under a `.df` scope that is not global, so
 * they are rebuilt here on the app's own tokens — which also means the chrome
 * flips with the theme for free.
 *
 * `languageHref` is supplied by the page because the rail means different
 * things in different places: on a language landing page it navigates to
 * another language's page, on the drill it re-targets the current sitting.
 *
 * The sign-up link is here, and quiet, for one reason: every other entry point
 * on these pages is at the END — the debrief after ten items, the footer of a
 * landing page. Someone who abandons at item three currently never sees one at
 * all. It is a text link rather than a button because the page's primary action
 * is the drill, and a button here would compete with it.
 */

const LANGS: readonly PublicLanguage[] = ['ES', 'DE', 'TR'];

/**
 * `LANGUAGE_NATIVE_NAMES` is keyed by the `Language` ENUM, while every public
 * surface passes the string-literal `PublicLanguage`. Mapping the three keys
 * explicitly keeps one source of truth for the names without casting a string
 * literal onto an enum member at each use.
 */
const NATIVE_NAME: Record<PublicLanguage, string> = {
  ES: LANGUAGE_NATIVE_NAMES[Language.ES],
  DE: LANGUAGE_NATIVE_NAMES[Language.DE],
  TR: LANGUAGE_NATIVE_NAMES[Language.TR],
};

/**
 * The app icon (`app/icon.svg`, also the favicon Google shows beside search
 * results) as the header's mark, so the tab, the result and the page share one
 * symbol. Drawn in CSS rather than inlining the SVG: the SVG's `<text>` would
 * render the "d" in whatever serif the OS has, while here it uses the site's
 * own display face. Fixed colours, not theme tokens — it is a logo, and the
 * favicon does not flip with the theme either.
 */
function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-[30px] w-[30px] shrink-0 items-start justify-center rounded-[7px] bg-[#1a1612] pt-[1px] ring-1 ring-rule font-display text-[20px] leading-[22px] font-medium text-[#faf7f1]"
    >
      d
      <span className="absolute bottom-[5px] left-1/2 h-[3px] w-[13px] -translate-x-1/2 rounded-full bg-[#c96442]" />
    </span>
  );
}

export interface PublicHeaderProps {
  /** Rendered as the current language in the rail. Omit on pages with no language. */
  activeLanguage?: PublicLanguage;
  /** Destination for each language pill. Omit to hide the rail entirely. */
  languageHref?: (language: PublicLanguage) => string;
  className?: string;
}

export function PublicHeader({
  activeLanguage,
  languageHref,
  className,
}: PublicHeaderProps) {
  return (
    <header
      className={cn(
        'flex items-center justify-between gap-s-4 border-b border-rule py-s-3',
        className,
      )}
    >
      <Link
        href="/"
        aria-label="LangDrill — home"
        className="flex items-center gap-s-2 font-display text-[22px] font-semibold tracking-[-0.5px] text-ink no-underline"
      >
        <BrandMark />
        drill
      </Link>

      <div className="flex flex-wrap items-center justify-end gap-s-3">
        {languageHref && (
          <nav aria-label="language" className="flex items-center gap-[4px] rounded-[10px] bg-paper-2 p-[4px]">
            {LANGS.map((language) => {
              const active = language === activeLanguage;
              return (
                <Link
                  key={language}
                  href={languageHref(language)}
                  aria-current={active ? 'page' : undefined}
                  lang={language.toLowerCase()}
                  className={cn(
                    'rounded-[7px] px-[10px] py-[5px] text-[13px] no-underline transition-colors duration-150',
                    active
                      ? 'border border-rule bg-card text-ink'
                      : 'border border-transparent text-ink-mute hover:text-ink',
                  )}
                >
                  {NATIVE_NAME[language]}
                </Link>
              );
            })}
          </nav>
        )}
        <ThemeCycleButton />
        <TrackedLink
          href="/sign-up"
          event="signup_cta_clicked"
          eventProps={{ surface: 'public_header', language: activeLanguage }}
          className="text-[13px] whitespace-nowrap text-ink-mute underline underline-offset-2 hover:text-ink"
        >
          sign up
        </TrackedLink>
      </div>
    </header>
  );
}
