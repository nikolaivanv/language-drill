import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { SessionView } from '@language-drill/api-client';
import { Brief } from '../_components/brief';

const mockUsePhraseTopics = vi.fn();
vi.mock('@language-drill/api-client', () => ({
  usePhraseTopics: (args: unknown) => mockUsePhraseTopics(args),
}));

vi.mock('../../../../../components/shell/active-language-provider', () => ({
  useActiveLanguage: () => ({ activeLanguage: 'ES' }),
}));

vi.mock('../_components/conversation-audio', () => ({
  ConversationAudio: () => null,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function session(scenarioKey: string): SessionView {
  return {
    id: 's1',
    status: 'active',
    scenario: {
      key: scenarioKey,
      title: 'Reservar mesa',
      settingEn: 'You want to book a table.',
      learnerRoleEn: 'A diner',
      cefr: 'B1',
      interlocutorName: 'Pablo',
      interlocutorRoleEn: 'host',
      goals: [{ id: 'g1', descriptionEn: 'Book for four' }],
      warmupVocab: [],
    },
    learnerFactsEn: [],
    goalsState: {},
    turns: [],
    learnerTurnsLeft: 10,
    debrief: null,
  } as SessionView;
}

const topics = [
  {
    key: 'es-b1-phrases-restaurant',
    name: 'At a restaurant / café',
    cefrLevel: 'B1',
    skeletonSlug: null,
    scenarioKeys: ['es-b1-book-table'],
    total: 10,
    available: 8,
    practiced: 0,
    strong: 0,
  },
  {
    key: 'es-b1-phrases-pharmacy',
    name: 'At the pharmacy',
    cefrLevel: 'B1',
    skeletonSlug: null,
    scenarioKeys: ['es-b1-pharmacy'],
    total: 10,
    available: 8,
    practiced: 0,
    strong: 0,
  },
];

describe('Brief — phrase topic links', () => {
  beforeEach(() => {
    mockUsePhraseTopics.mockReset();
    mockUsePhraseTopics.mockReturnValue({ data: { topics } });
  });

  it('queries phrase topics for the active language', () => {
    render(<Brief session={session('es-b1-book-table')} fetchFn={vi.fn()} onBegin={vi.fn()} />);
    expect(mockUsePhraseTopics).toHaveBeenCalledWith(expect.objectContaining({ language: 'ES' }));
  });

  it('links each phrase topic whose scenarioKeys include this scenario', () => {
    render(<Brief session={session('es-b1-book-table')} fetchFn={vi.fn()} onBegin={vi.fn()} />);
    expect(screen.getByText(/prepare: phrases for this situation/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /at a restaurant \/ café/i });
    expect(link).toHaveAttribute('href', '/phrases/es-b1-phrases-restaurant');
    expect(screen.queryByRole('link', { name: /at the pharmacy/i })).not.toBeInTheDocument();
  });

  it('shows no prepare section when no topic covers the scenario', () => {
    render(<Brief session={session('es-a2-cafe-order')} fetchFn={vi.fn()} onBegin={vi.fn()} />);
    expect(screen.queryByText(/prepare: phrases for this situation/i)).not.toBeInTheDocument();
  });

  it('shows no prepare section while topics are unavailable', () => {
    mockUsePhraseTopics.mockReturnValue({ data: undefined });
    render(<Brief session={session('es-b1-book-table')} fetchFn={vi.fn()} onBegin={vi.fn()} />);
    expect(screen.queryByText(/prepare: phrases for this situation/i)).not.toBeInTheDocument();
  });
});
