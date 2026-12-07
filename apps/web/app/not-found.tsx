import type { Metadata } from 'next';
import { auth } from '@clerk/nextjs/server';
import { DashboardFrame } from '../components/shell/dashboard-frame';
import { AppNotFound, PublicNotFound } from '../components/not-found/not-found-view';

export const metadata: Metadata = {
  title: 'Page not found',
};

/**
 * Handles every unmatched URL plus any `notFound()` thrown outside the
 * dashboard group (e.g. a public grammar topic that does not exist). It sits
 * outside `(dashboard)`, so a signed-in visitor gets the app's nav shell from
 * `DashboardFrame` here; `app/(dashboard)/not-found.tsx` covers `notFound()`
 * thrown inside the group, where the shell is already on screen.
 *
 * Note on reach: `proxy.ts` calls `auth.protect()` on every non-public route,
 * so a signed-out visitor only sees the public variant under a public prefix
 * (`/spanish/...`, `/try/...`). Anywhere else they are sent to sign-in first.
 */
export default async function NotFound() {
  const { userId } = await auth();
  if (userId) {
    return (
      <DashboardFrame>
        <AppNotFound />
      </DashboardFrame>
    );
  }
  return <PublicNotFound />;
}
