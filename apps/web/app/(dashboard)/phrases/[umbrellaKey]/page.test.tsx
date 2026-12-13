import { Suspense } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, type RenderResult } from '@testing-library/react';
import type { Phrase, PhraseTopicDetail } from '@language-drill/api-client';
import PhraseDetailPage from './page';

// `params` is a Promise unwrapped via `use()` — see vocab/[umbrellaKey]/page.test.tsx
// for why the render must sit inside Suspense + act(async).
async function renderPage(umbrellaKey = 'es-b1-phrases-restaurant'): Promise<RenderResult> {
  let result!: RenderResult;
  await act(async () => {
    result = render(
      <Suspense fallback={<span role="status">loading…</span>}>
        <PhraseDetailPage params={Promise.resolve({ umbrellaKey })} />
      </Suspense>,
    );
  });
  return result;
}

const mockGetToken = vi.fn().mockResolvedValue('test-token');
vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({ getToken: mockGetToken }),
}));

const mockRefetch = vi.fn();
const mockUsePhraseTopicDetail = vi.fn();
vi.mock('@language-drill/api-client', () => ({
  createAuthenticatedFetch: vi.fn(() => vi.fn()),
  usePhraseTopicDetail: (args: unknown) => mockUsePhraseTopicDetail(args),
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

const PHRASE: Phrase = {
  id: 'p1',
  displayForm: 'pedir la cuenta',
  gloss: 'to ask for the bill',
  variants: ['pedir la nota'],
  avoid: ['preguntar por la cuenta'],
  exampleSentence: 'Al final de la cena pedimos la cuenta.',
  state: 'untested',
};

function detail(overrides: Partial<PhraseTopicDetail> = {}): PhraseTopicDetail {
  return {
    key: 'es-b1-phrases-restaurant',
    name: 'At a restaurant / café',
    description: 'Ordering, asking for the bill, and complaining politely.',
    cefrLevel: 'B1',
    scenarioKeys: ['es-b1-book-table'],
    phrases: [PHRASE],
    ...overrides,
  };
}

function loaded(data: PhraseTopicDetail) {
  mockUsePhraseTopicDetail.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: mockRefetch,
  });
}

describe('PhraseDetailPage', () => {
  beforeEach(() => {
    mockUsePhraseTopicDetail.mockReset();
  });

  it('fetches the decoded umbrella key', async () => {
    loaded(detail());
    await renderPage('es-b1-phrases-restaurant');
    expect(mockUsePhraseTopicDetail).toHaveBeenCalledWith(
      expect.objectContaining({ umbrellaKey: 'es-b1-phrases-restaurant' }),
    );
  });

  it('renders the topic header, description and back link', async () => {
    loaded(detail());
    await renderPage();
    expect(screen.getByRole('heading', { name: 'At a restaurant / café' })).toBeInTheDocument();
    expect(screen.getByText('B1')).toBeInTheDocument();
    expect(screen.getByText(/Ordering, asking for the bill/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to all phrase topics/i })).toHaveAttribute(
      'href',
      '/phrases',
    );
  });

  it('shows the English cue first and reveals phrase, variants, struck-through avoid and example on tap', async () => {
    loaded(detail());
    const { container } = await renderPage();
    expect(screen.getByText('to ask for the bill')).toBeInTheDocument();
    expect(screen.queryByText('pedir la cuenta')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /to ask for the bill/ }));
    expect(screen.getByText('pedir la cuenta')).toBeInTheDocument();
    expect(screen.getByText('pedir la nota')).toBeInTheDocument();
    const struck = container.querySelector('s');
    expect(struck).not.toBeNull();
    expect(struck).toHaveTextContent('preguntar por la cuenta');
    expect(screen.getByText('Al final de la cena pedimos la cuenta.')).toBeInTheDocument();
  });

  it('renders a coverage state chip per phrase', async () => {
    loaded(
      detail({
        phrases: [
          { ...PHRASE, id: 'a', gloss: 'one', state: 'practiced-strong' },
          { ...PHRASE, id: 'b', gloss: 'two', state: 'practiced-weak' },
          { ...PHRASE, id: 'c', gloss: 'three', state: 'untested' },
          { ...PHRASE, id: 'd', gloss: 'four', state: 'not-yet' },
        ],
      }),
    );
    await renderPage();
    const chips = screen.getAllByTestId('phrase-state');
    expect(chips.map((c) => c.textContent)).toEqual(['strong', 'shaky', 'new', 'not ready']);
  });

  it('hides "Drill this topic" when every phrase is not-yet', async () => {
    loaded(
      detail({
        phrases: [
          { ...PHRASE, id: 'a', state: 'not-yet' },
          { ...PHRASE, id: 'b', state: 'not-yet' },
        ],
      }),
    );
    await renderPage();
    expect(screen.queryByRole('link', { name: /drill this topic/i })).not.toBeInTheDocument();
  });

  it('offers a reading text even when nothing can be drilled', async () => {
    loaded(detail({ phrases: [{ ...PHRASE, state: 'not-yet' }] }));
    await renderPage();
    expect(screen.getByRole('link', { name: 'Read a text with these' })).toHaveAttribute(
      'href',
      '/read?topic=es-b1-phrases-restaurant',
    );
  });

  it('does not offer a reading text for a topic without phrases', async () => {
    loaded(detail({ phrases: [] }));
    await renderPage();
    expect(screen.queryByRole('link', { name: 'Read a text with these' })).not.toBeInTheDocument();
  });

  it('links "Drill this topic" to a targeted translation drill once any phrase is drillable', async () => {
    loaded(
      detail({
        phrases: [
          { ...PHRASE, id: 'a', state: 'not-yet' },
          { ...PHRASE, id: 'b', state: 'untested' },
        ],
      }),
    );
    await renderPage();
    expect(screen.getByRole('link', { name: /drill this topic/i })).toHaveAttribute(
      'href',
      '/drill?start=quick&grammarPoint=es-b1-phrases-restaurant&exerciseType=translation',
    );
  });

  it('links to conversation practice when the topic has scenarios', async () => {
    loaded(detail({ scenarioKeys: ['es-b1-book-table'] }));
    await renderPage();
    expect(screen.getByRole('link', { name: /practise this in a conversation/i })).toHaveAttribute(
      'href',
      '/conversation',
    );
  });

  it('omits the conversation link when the topic has no scenarios', async () => {
    loaded(detail({ scenarioKeys: [] }));
    await renderPage();
    expect(
      screen.queryByRole('link', { name: /practise this in a conversation/i }),
    ).not.toBeInTheDocument();
  });

  it('keeps the back link while loading and on error', async () => {
    mockUsePhraseTopicDetail.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: mockRefetch });
    await renderPage();
    expect(screen.getByRole('link', { name: /back to all phrase topics/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(mockRefetch).toHaveBeenCalled();
  });
});
