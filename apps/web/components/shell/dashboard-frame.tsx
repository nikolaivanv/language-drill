"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  useLanguageProfiles,
  createAuthenticatedFetch,
} from "@language-drill/api-client";
import type { LanguageProfile } from "@language-drill/shared";
import { ActiveLanguageProvider } from "./active-language-provider";
import { AppShell } from "./app-shell";
import { PostSignupRedeem } from "../invite/post-signup-redeem";

/**
 * The signed-in app's frame: loads the learner's language profiles, then wraps
 * `children` in the nav shell. Lives here rather than inline in
 * `app/(dashboard)/layout.tsx` because the root `app/not-found.tsx` renders
 * outside that route group and needs the same frame for a signed-in visitor —
 * a 404 should keep the nav on screen, not strand the learner on a bare page.
 */
export function DashboardFrame({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { getToken } = useAuth();
  const fetchFn = useMemo(
    () => createAuthenticatedFetch(getToken),
    [getToken],
  );

  const { data, isLoading, error, refetch } = useLanguageProfiles({
    fetchFn,
  });

  // Loading state
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-paper-2 border-t-ink" />
      </div>
    );
  }

  // Error state — do NOT redirect to onboarding on fetch failure
  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="max-w-md rounded-lg border border-rule bg-card p-s-6 text-center shadow-1">
          <p className="t-display-s">failed to load your profile</p>
          <p className="t-small mt-s-2">{error.message}</p>
          <button
            onClick={() => refetch()}
            className="mt-s-4 rounded-md bg-ink text-paper px-s-4 py-s-2 text-[13px] font-medium transition-all duration-150 hover:bg-accent-2 dark:bg-accent dark:text-white dark:hover:bg-[#b15535]"
          >
            retry
          </button>
        </div>
      </div>
    );
  }

  // Loaded, no profiles — redirect to onboarding
  if (data && data.profiles.length === 0) {
    router.push("/onboarding");
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-paper-2 border-t-ink" />
      </div>
    );
  }

  // Loaded, has profiles — render shell wrapping children. The API-client
  // schema validates `language` and `proficiencyLevel` as native enums, so
  // `data.profiles` is already typed as `LanguageProfile[]`-compatible.
  const profiles: LanguageProfile[] = data?.profiles ?? [];
  return (
    <ActiveLanguageProvider profiles={profiles}>
      <AppShell profiles={profiles}>
        <PostSignupRedeem />
        {children}
      </AppShell>
    </ActiveLanguageProvider>
  );
}
