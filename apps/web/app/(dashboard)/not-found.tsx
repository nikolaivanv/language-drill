import { AppNotFound } from '../../components/not-found/not-found-view';

/**
 * `notFound()` thrown by a dashboard page renders here, inside the group's
 * layout — so the shell is already present and this must NOT add another one
 * (the root `app/not-found.tsx` does, for unmatched URLs).
 */
export default function DashboardNotFound() {
  return <AppNotFound />;
}
