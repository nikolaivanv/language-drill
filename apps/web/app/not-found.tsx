import type { Metadata } from 'next';
import { NotFoundSwitch } from '../components/not-found/not-found-switch';
import { AppNotFound, PublicNotFound } from '../components/not-found/not-found-view';

export const metadata: Metadata = {
  title: 'Page not found',
};

/**
 * Handles every unmatched URL plus any `notFound()` thrown outside the
 * dashboard group (e.g. a public grammar topic that does not exist). It sits
 * outside `(dashboard)`, so a signed-in visitor gets the app's nav shell from
 * `NotFoundSwitch` here; `app/(dashboard)/not-found.tsx` covers `notFound()`
 * thrown inside the group, where the shell is already on screen.
 *
 * Must stay free of request-time APIs (`auth()`, `headers()`, `cookies()`):
 * this file is part of every route's tree, so one call here makes every page
 * on the site dynamic. See `NotFoundSwitch`.
 */
export default function NotFound() {
  return <NotFoundSwitch app={<AppNotFound />} public={<PublicNotFound />} />;
}
