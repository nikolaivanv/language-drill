import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { PhraseTopicSummary } from '@language-drill/api-client';
import PhrasesPage from './page';

const mockGetToken = vi.fn().mockResolvedValue('test-token');
vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({ getToken: mockGetToken }),
}));

vi.mock('../../../components/shell/active-language-provider', () => ({
  useActiveLanguage: () => ({ activeLanguage: 'ES' }),
}));

const mockRefetch = vi.fn();
const mockUsePhraseTopics = vi.fn();
vi.mock('@language-drill/api-client', () => ({
  createAuthenticatedFetch: vi.fn(() => vi.fn()),
  usePhraseTopics: (args: unknown) => mockUsePhraseTopics(args),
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

function topic(overrides: Partial<PhraseTopicSummary>): PhraseTopicSummary {
  return {
    key: 'es-b1-phrases-restaurant',
    name: 'At a restaurant / café',
    cefrLevel: 'B1',
    skeletonSlug: 'restaurant',
    scenarioKeys: ['es-b1-book-table'],
    total: 12,
    available: 10,
    practiced: 0,
    strong: 0,
    ...overrides,
  };
}

describe('PhrasesPage', () => {
  beforeEach(() => {
    mockUsePhraseTopics.mockReset();
    mockRefetch.mockReset();
  });

  it('requests topics for the active language', () => {
    mockUsePhraseTopics.mockReturnValue({ data: { topics: [] }, isLoading: false, isError: false });
    render(<PhrasesPage />);
    expect(mockUsePhraseTopics).toHaveBeenCalledWith(expect.objectContaining({ language: 'ES' }));
  });

  it('groups topic cards by CEFR level, lowest level first', () => {
    mockUsePhraseTopics.mockReturnValue({
      data: {
        topics: [
          topic({ key: 'es-b2-phrases-work', name: 'At work', cefrLevel: 'B2' }),
          topic({ key: 'es-b1-phrases-restaurant', name: 'At a restaurant / café', cefrLevel: 'B1' }),
          topic({ key: 'es-b1-phrases-doctor', name: 'At the doctor', cefrLevel: 'B1' }),
        ],
      },
      isLoading: false,
      isError: false,
    });
    render(<PhrasesPage />);
    const sections = screen.getAllByRole('region');
    expect(sections.map((s) => within(s).getByRole('heading').textContent)).toEqual(['B1', 'B2']);
    const b1Links = within(sections[0]).getAllByRole('link');
    expect(b1Links.map((l) => l.getAttribute('href'))).toEqual([
      '/phrases/es-b1-phrases-restaurant',
      '/phrases/es-b1-phrases-doctor',
    ]);
    expect(within(sections[1]).getByRole('link')).toHaveAttribute('href', '/phrases/es-b2-phrases-work');
  });

  it('summarises an unstarted topic by phrase and drillable counts', () => {
    mockUsePhraseTopics.mockReturnValue({
      data: { topics: [topic({ total: 12, available: 10 })] },
      isLoading: false,
      isError: false,
    });
    render(<PhrasesPage />);
    expect(screen.getByText('12 phrases · 10 drillable · not started')).toBeInTheDocument();
  });

  it('summarises a started topic by strong and shaky counts', () => {
    mockUsePhraseTopics.mockReturnValue({
      data: { topics: [topic({ total: 12, practiced: 5, strong: 3 })] },
      isLoading: false,
      isError: false,
    });
    render(<PhrasesPage />);
    expect(screen.getByText(/3 \/ 12 strong · 2 shaky/)).toBeInTheDocument();
  });

  it('shows an empty state when the language has no phrase topics', () => {
    mockUsePhraseTopics.mockReturnValue({ data: { topics: [] }, isLoading: false, isError: false });
    render(<PhrasesPage />);
    expect(screen.getByText(/no phrase topics for this language yet/i)).toBeInTheDocument();
  });

  it('shows a retry on error', () => {
    mockUsePhraseTopics.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mockRefetch,
    });
    render(<PhrasesPage />);
    screen.getByRole('button', { name: /try again/i }).click();
    expect(mockRefetch).toHaveBeenCalled();
  });
});
