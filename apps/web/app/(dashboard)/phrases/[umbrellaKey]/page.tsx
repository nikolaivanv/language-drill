'use client';

import { use, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { createAuthenticatedFetch, usePhraseTopicDetail } from '@language-drill/api-client';
import { Button } from '../../../../components/ui/button';
import { Chip } from '../../../../components/ui/chip';
import { StateFrame } from '../../vocab/_components/vocab-list-states';
import { PhraseRow } from '../_components/phrase-row';
import { ReadTopicButton } from '../../../../components/read-topic-button';
import { DrillPhraseTopic } from '../_components/drill-phrase-topic';

interface PhraseDetailPageProps {
  params: Promise<{ umbrellaKey: string }>;
}

/**
 * Phrase topic study list: every approved phrase, English cue first with the
 * phrase revealed on tap, plus "Drill this topic" (hidden until something is
 * drillable) and a link to conversation practice when the topic backs a
 * scenario. Mirrors vocab/[umbrellaKey]/page.tsx (params Promise, decoded key).
 */
export default function PhraseDetailPage({ params }: PhraseDetailPageProps) {
  const { umbrellaKey } = use(params);
  const key = decodeURIComponent(umbrellaKey);
  const { getToken } = useAuth();
  const fetchFn = useMemo(() => createAuthenticatedFetch(getToken), [getToken]);
  const { data, isLoading, isError, refetch } = usePhraseTopicDetail({
    umbrellaKey: key,
    fetchFn,
  });

  const drillable = useMemo(
    () => (data?.phrases ?? []).some((p) => p.state !== 'not-yet'),
    [data],
  );

  const backLink = (
    <Link
      href="/phrases"
      aria-label="Back to all phrase topics"
      className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[1.2px] text-ink-mute transition-colors hover:text-ink"
    >
      <span aria-hidden="true">&larr;</span> all topics
    </Link>
  );

  if (isLoading) {
    return (
      <div className="space-y-s-5">
        {backLink}
        <StateFrame>
          <span className="t-small" role="status">
            loading phrases…
          </span>
        </StateFrame>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="space-y-s-5">
        {backLink}
        <StateFrame>
          <div className="t-body" style={{ fontWeight: 500 }}>
            couldn&apos;t load this topic
          </div>
          <Button variant="primary" size="sm" style={{ marginTop: 12 }} onClick={() => void refetch()}>
            try again
          </Button>
        </StateFrame>
      </div>
    );
  }

  return (
    <div className="max-w-[800px] space-y-s-5 mobile:max-w-none">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {backLink}
          <div className="mt-[4px] flex items-baseline gap-2">
            <h1 className="t-display-l">{data.name}</h1>
            <Chip className="t-mono">{data.cefrLevel}</Chip>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-s-2">
          {data.phrases.length > 0 ? <ReadTopicButton umbrellaKey={data.key} /> : null}
          <DrillPhraseTopic umbrellaKey={data.key} drillable={drillable} />
        </div>
      </header>
      {data.description ? <p className="t-body text-ink-soft">{data.description}</p> : null}
      {data.scenarioKeys.length > 0 ? (
        <Link
          href="/conversation"
          className="t-small inline-flex items-center gap-1 text-ink-soft underline underline-offset-2 hover:text-ink"
        >
          Practise this in a conversation <span aria-hidden="true">→</span>
        </Link>
      ) : null}
      <p className="t-small text-ink-mute">tap an English cue to see the phrase.</p>
      <div className="flex flex-col gap-s-2">
        {data.phrases.map((phrase) => (
          <PhraseRow key={phrase.id} phrase={phrase} />
        ))}
      </div>
    </div>
  );
}
