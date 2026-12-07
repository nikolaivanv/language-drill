'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import {
  conversationErrorCode,
  createAuthenticatedFetch,
  useConversationScenarios,
  useStartConversation,
  type ScenarioSummary,
} from '@language-drill/api-client';
import { Language } from '@language-drill/shared';
import { useActiveLanguage } from '../../../../components/shell/active-language-provider';
import { Button, Card, Chip } from '../../../../components/ui';

const LEVEL_ORDER = ['A2', 'B1', 'B2'] as const;

function startErrorMessage(error: unknown): string {
  const code = conversationErrorCode(error);
  if (code === 'RATE_LIMIT_EXCEEDED' || code === 'GLOBAL_CAPACITY') {
    return "You've reached your daily conversation limit. Try again tomorrow.";
  }
  return "Couldn't start that conversation. Please try again.";
}

export function ScenarioList() {
  const { activeLanguage } = useActiveLanguage();
  const { getToken } = useAuth();
  const router = useRouter();
  const fetchFn = useMemo(() => createAuthenticatedFetch(getToken), [getToken]);
  const isSpanish = activeLanguage === Language.ES;

  const scenarios = useConversationScenarios({
    fetchFn,
    language: activeLanguage,
    enabled: isSpanish,
  });
  const start = useStartConversation({ fetchFn });
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onStart(scenarioKey: string) {
    setError(null);
    setStartingKey(scenarioKey);
    try {
      const session = await start.mutateAsync({ scenarioKey });
      router.push(`/conversation/${session.id}`);
    } catch (e) {
      setError(startErrorMessage(e));
      setStartingKey(null);
    }
  }

  return (
    <div className="max-w-[800px] mobile:max-w-none">
      <div className="t-micro mb-[6px]">CONVERSATION PRACTICE</div>
      <h1 className="t-display-m mt-[4px] mb-[22px]">talk it through</h1>

      {!isSpanish ? (
        <p className="t-body text-ink-soft">
          Conversation practice is Spanish-only for now
        </p>
      ) : scenarios.isLoading ? (
        <p className="t-small text-ink-mute">Loading scenarios…</p>
      ) : scenarios.isError || !scenarios.data ? (
        <p className="t-small text-ink-soft">
          Couldn&apos;t load scenarios. Please refresh and try again.
        </p>
      ) : (
        <>
          {error && (
            <p role="alert" className="t-small text-ink-soft mb-[16px]">
              {error}
            </p>
          )}
          {LEVEL_ORDER.map((level) => {
            const items = scenarios.data.scenarios.filter(
              (s: ScenarioSummary) => s.cefr === level,
            );
            if (items.length === 0) return null;
            return (
              <section key={level} className="mb-[28px]">
                <h2 className="t-display-s mb-[12px]">{level}</h2>
                <div className="grid grid-cols-2 gap-[16px] mobile:grid-cols-1">
                  {items.map((s: ScenarioSummary) => (
                    <Card key={s.key} className="flex flex-col gap-[8px]">
                      <div className="t-display-s">{s.title}</div>
                      <div className="t-small text-ink-soft">{s.settingEn}</div>
                      <div className="flex flex-wrap items-center gap-[6px]">
                        <Chip>{s.cefr}</Chip>
                        <Chip>{s.goalCount} goals</Chip>
                        {s.lastResult && (
                          <Chip variant={s.lastResult.goalsDone === s.lastResult.goalCount ? 'ok' : 'default'}>
                            {`last: ${s.lastResult.goalsDone}/${s.lastResult.goalCount} goals`}
                          </Chip>
                        )}
                      </div>
                      <div className="mt-[4px]">
                        <Button
                          onClick={() => void onStart(s.key)}
                          aria-label={`${startingKey === s.key ? 'Starting' : 'Start'} ${s.title}`}
                          disabled={startingKey !== null}
                        >
                          {startingKey === s.key ? 'Starting…' : 'Start'}
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
