import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Language } from '@language-drill/shared';

const push = vi.fn();
const mutateAsync = vi.fn();
let activeLanguage: Language = Language.ES;
let scenariosState: { data?: unknown; isLoading: boolean; isError: boolean } = {
  isLoading: false,
  isError: false,
};

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));
vi.mock('../../../../components/shell/active-language-provider', () => ({
  useActiveLanguage: () => ({ activeLanguage }),
}));
vi.mock('@language-drill/api-client', () => ({
  createAuthenticatedFetch: () => vi.fn(),
  useConversationScenarios: () => scenariosState,
  useStartConversation: () => ({ mutateAsync, isPending: false }),
  conversationErrorCode: (e: { body?: { code?: string } }) => e?.body?.code ?? null,
}));

import { ScenarioList } from '../_components/scenario-list';

const sc = (key: string, cefr: string, over: object = {}) => ({
  key,
  title: `Título ${key}`,
  settingEn: `Setting ${key}`,
  cefr,
  goalCount: 3,
  lastResult: null,
  ...over,
});

beforeEach(() => {
  push.mockReset();
  mutateAsync.mockReset();
  activeLanguage = Language.ES;
  scenariosState = {
    isLoading: false,
    isError: false,
    data: { scenarios: [sc('b2a', 'B2'), sc('a2a', 'A2'), sc('b1a', 'B1')] },
  };
});

describe('ScenarioList', () => {
  it('groups scenarios by CEFR in A2, B1, B2 order', () => {
    render(<ScenarioList />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['A2', 'B1', 'B2']);
    expect(screen.getByText('Título a2a')).toBeInTheDocument();
    expect(screen.getByText('Setting a2a')).toBeInTheDocument();
  });

  it('shows "last: 2/3 goals" when lastResult exists', () => {
    scenariosState.data = {
      scenarios: [sc('a2a', 'A2', { lastResult: { goalsDone: 2, goalCount: 3, endedAt: '2026-12-01T00:00:00Z' } })],
    };
    render(<ScenarioList />);
    expect(screen.getByText('last: 2/3 goals')).toBeInTheDocument();
  });

  it('last-result pill is success-toned only when every goal was met', () => {
    scenariosState.data = {
      scenarios: [
        sc('full', 'A2', { lastResult: { goalsDone: 3, goalCount: 3, endedAt: '2026-12-01T00:00:00Z' } }),
        sc('none', 'B1', { lastResult: { goalsDone: 0, goalCount: 3, endedAt: '2026-12-01T00:00:00Z' } }),
      ],
    };
    render(<ScenarioList />);
    expect(screen.getByText('last: 3/3 goals').className).toContain('text-ok');
    const zero = screen.getByText('last: 0/3 goals');
    expect(zero.className).not.toContain('text-ok');
    expect(zero.className).toContain('text-ink-soft');
  });

  it('start navigates to /conversation/<id>', async () => {
    mutateAsync.mockResolvedValue({ id: 'sess-1' });
    render(<ScenarioList />);
    // Each Start names its scenario, so a screen-reader button list is unambiguous.
    expect(screen.getAllByRole('button', { name: /^start /i }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Start Título a2a',
      'Start Título b1a',
      'Start Título b2a',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Start Título a2a' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/conversation/sess-1'));
    expect(mutateAsync).toHaveBeenCalledWith({ scenarioKey: 'a2a' });
  });

  it('non-ES language shows "Conversation practice is Spanish-only for now"', () => {
    activeLanguage = Language.DE;
    render(<ScenarioList />);
    expect(screen.getByText('Conversation practice is Spanish-only for now')).toBeInTheDocument();
    expect(screen.queryByText('Título a2a')).not.toBeInTheDocument();
  });

  it('429 shows the daily-limit message', async () => {
    mutateAsync.mockRejectedValue({ body: { code: 'RATE_LIMIT_EXCEEDED' } });
    render(<ScenarioList />);
    fireEvent.click(screen.getAllByRole('button', { name: /start/i })[0]);
    expect(await screen.findByText(/daily conversation limit/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
