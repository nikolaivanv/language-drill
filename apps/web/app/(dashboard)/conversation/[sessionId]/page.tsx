'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { createAuthenticatedFetch, useConversationSession } from '@language-drill/api-client';
import { Button } from '../../../../components/ui';
import { Brief } from './_components/brief';
import { Debrief } from './_components/debrief';
import { Dialog } from './_components/dialog';

/**
 * Brief → dialog → debrief. The stage is derived, not stored: a debrief (or
 * any non-active status) shows the debrief; otherwise the local `begun` flag
 * picks dialog over brief. `/end` writes the debrief into the session cache,
 * which is what moves the page on.
 */
export default function ConversationSessionPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId ?? null;
  const { getToken } = useAuth();
  const fetchFn = useMemo(() => createAuthenticatedFetch(getToken), [getToken]);
  const session = useConversationSession({ fetchFn, sessionId });
  const [begun, setBegun] = useState(false);

  if (session.isPending) {
    return <p className="t-small text-ink-mute">Loading conversation…</p>;
  }
  if (session.isError || !session.data) {
    const notFound = (session.error as { status?: number } | null)?.status === 404;
    return (
      <div className="flex max-w-[800px] flex-col items-start gap-[12px]">
        <p className="t-body text-ink-soft">
          {notFound
            ? "We couldn't find that conversation."
            : "Couldn't load this conversation. Please refresh and try again."}
        </p>
        <Button variant="ghost" href="/conversation">
          All scenarios
        </Button>
      </div>
    );
  }

  const view = session.data;
  if (view.debrief || view.status !== 'active') {
    return <Debrief session={view} fetchFn={fetchFn} />;
  }
  if (!begun) {
    return <Brief session={view} fetchFn={fetchFn} onBegin={() => setBegun(true)} />;
  }
  return <Dialog session={view} fetchFn={fetchFn} onRefresh={() => void session.refetch()} />;
}
