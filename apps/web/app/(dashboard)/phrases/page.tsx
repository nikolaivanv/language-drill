'use client';

import { useMemo } from 'react';
import { useAuth } from '@clerk/nextjs';
import { createAuthenticatedFetch, usePhraseTopics } from '@language-drill/api-client';
import { useActiveLanguage } from '../../../components/shell/active-language-provider';
import { Button } from '../../../components/ui/button';
import { groupTopicsByLevel } from '../progress/_components/words-tab';
import { StateFrame } from '../vocab/_components/vocab-list-states';
import { PhraseTopicCard } from './_components/phrase-topic-card';

/**
 * Phrases index: situation topics (curated collocations and phrases) for the
 * active language, sectioned by CEFR level like the vocab Words tab. Topics
 * with no approved phrase are omitted by the API.
 */
export default function PhrasesPage() {
  const { activeLanguage } = useActiveLanguage();
  const { getToken } = useAuth();
  const fetchFn = useMemo(() => createAuthenticatedFetch(getToken), [getToken]);
  const { data, isLoading, isError, refetch } = usePhraseTopics({
    language: activeLanguage,
    fetchFn,
  });

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <StateFrame>
        <span className="t-small" role="status">
          loading phrases…
        </span>
      </StateFrame>
    );
  } else if (isError) {
    body = (
      <StateFrame>
        <div className="t-body" style={{ fontWeight: 500 }}>
          couldn&apos;t load phrases
        </div>
        <Button variant="primary" size="sm" style={{ marginTop: 12 }} onClick={() => void refetch()}>
          try again
        </Button>
      </StateFrame>
    );
  } else if (!data || data.topics.length === 0) {
    body = (
      <StateFrame>
        <div className="t-body" style={{ fontWeight: 500 }}>
          no phrase topics for this language yet
        </div>
        <p className="t-small" style={{ marginTop: 6 }}>
          phrase topics for this language are on their way — check back soon.
        </p>
      </StateFrame>
    );
  } else {
    body = (
      <div className="mt-s-5 flex flex-col gap-s-4">
        {groupTopicsByLevel(data.topics).map(({ level, topics }) => (
          <section key={level} aria-labelledby={`phrases-level-${level}`}>
            <h2 id={`phrases-level-${level}`} className="t-mono mb-s-2 text-[12px] text-ink-mute">
              {level}
            </h2>
            <div className="overflow-hidden rounded-lg border border-rule bg-card">
              {topics.map((topic) => (
                <PhraseTopicCard key={topic.key} topic={topic} />
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-[800px] mobile:max-w-none">
      <header>
        <div className="t-micro">phrases · by situation</div>
        <h1 className="t-display-m mt-[4px]">say it the way natives do</h1>
        <p className="t-body mt-s-2 text-ink-soft">
          study the phrases for a situation, then drill them by translating.
        </p>
      </header>
      {body}
    </div>
  );
}
