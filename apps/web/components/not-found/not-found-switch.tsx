'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@clerk/nextjs';
import { DashboardFrame } from '../shell/dashboard-frame';

/**
 * Picks the signed-in or the public 404 in the BROWSER.
 *
 * Not `auth()` on the server: Next includes the root `not-found.tsx` in every
 * route's tree, so a request-time API there makes the whole site render on
 * demand, down to the pages with `generateStaticParams` (#828 did exactly
 * that). It would also throw on the routes `proxy.ts` skips.
 *
 * Until Clerk has loaded the public variant shows: it is what the static HTML
 * carries, and it is right for crawlers and signed-out visitors.
 */
export function NotFoundSwitch({ app, public: publicView }: { app: ReactNode; public: ReactNode }) {
  const { isSignedIn } = useAuth();
  if (isSignedIn) return <DashboardFrame>{app}</DashboardFrame>;
  return <>{publicView}</>;
}
