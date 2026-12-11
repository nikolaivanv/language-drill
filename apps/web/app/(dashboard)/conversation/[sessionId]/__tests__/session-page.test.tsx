import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

// The real api-client hooks run against a fake fetch, so the cache wiring the
// page relies on (turn append, debrief write on /end) is exercised for real.

type Reply = { status: number; body: unknown };
type Handler = (body: Record<string, unknown> | undefined) => Reply | Promise<Reply>;

const push = vi.fn();
let routes: Record<string, Handler> = {};
const calls: Array<{ key: string; body: Record<string, unknown> | undefined }> = [];

async function fakeFetch(path: string, init?: RequestInit) {
  const method = init?.method ?? 'GET';
  const key = `${method} ${path}`;
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  calls.push({ key, body });
  const handler = routes[key];
  if (!handler) throw new Error(`unrouted ${key}`);
  const reply = await handler(body);
  if (reply.status >= 400) {
    const err = new Error('request failed') as Error & { status: number; body: unknown };
    err.status = reply.status;
    err.body = reply.body;
    throw err;
  }
  return { ok: true, status: reply.status, json: async () => reply.body } as unknown as Response;
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ sessionId: 's1' }),
}));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));
// The brief links phrase topics for the active language (dashboard pages sit
// inside ActiveLanguageProvider in the app).
vi.mock('../../../../../components/shell/active-language-provider', () => ({
  useActiveLanguage: () => ({ activeLanguage: 'ES' }),
}));
vi.mock('@language-drill/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@language-drill/api-client')>();
  return { ...actual, createAuthenticatedFetch: () => fakeFetch };
});

import ConversationSessionPage from '../page';

const baseSession = () => ({
  id: 's1',
  status: 'active' as const,
  scenario: {
    key: 'es-b1-pharmacy',
    title: 'En la farmacia',
    settingEn: "You're visiting Valencia with a sore throat.",
    learnerRoleEn: 'A tourist with a sore throat',
    cefr: 'B1',
    interlocutorName: 'Lucía',
    interlocutorRoleEn: 'pharmacist',
    goals: [
      { id: 'g1', descriptionEn: 'Get something for it' },
      { id: 'g2', descriptionEn: 'Find out how often to take it' },
    ],
    warmupVocab: [
      { term: 'la garganta', glossEn: 'throat' },
      { term: 'la receta', glossEn: 'prescription' },
    ],
  },
  learnerFactsEn: ['allergic to penicillin', 'staying 4 more days'],
  goalsState: {
    g1: { done: false, turnIdx: null },
    g2: { done: false, turnIdx: null },
  } as Record<string, { done: boolean; turnIdx: number | null }>,
  turns: [{ idx: 0, role: 'interlocutor' as const, text: 'Buenas tardes, ¿qué le pasa?' }],
  learnerTurnsLeft: 12,
  debrief: null as unknown,
});

const debrief = (over: object = {}) => ({
  goals: [
    { id: 'g1', descriptionEn: 'Get something for it', done: true },
    { id: 'g2', descriptionEn: 'Find out how often to take it', done: false },
  ],
  learnerTurns: 3,
  hintsUsed: 1,
  issues: [
    {
      kind: 'breakdown',
      turnIdxs: [1],
      learnerText: 'Me duele la garganta y tengo fiebre ayer',
      better: 'Me duele la garganta y ayer tuve fiebre',
      explanationEn: 'Use the preterite for a finished event in the past.',
      grammarPointKey: null,
    },
  ],
  naturalTip: { turnIdx: 3, learnerText: 'Quiero medicina', better: '¿Me podría dar algo para esto?' },
  lookedUpWords: [{ term: 'el jarabe', glossEn: 'syrup' }],
  ...over,
});

const hints = {
  turnIdx: 1,
  intents: [
    {
      en: 'Describe your symptoms',
      vocab: [{ term: 'la fiebre', glossEn: 'fever' }],
      frame: 'Me duele ___ y tengo ___.',
      model: 'Me duele la garganta y tengo fiebre.',
    },
    {
      en: 'Mention your allergy',
      vocab: [{ term: 'alérgico', glossEn: 'allergic' }],
      frame: 'Soy ___ a ___.',
      model: 'Soy alérgico a la penicilina.',
    },
  ],
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function renderPage(): void {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(<ConversationSessionPage />, { wrapper });
}

const callsTo = (key: string) => calls.filter((c) => c.key === key);

async function begin() {
  fireEvent.click(await screen.findByRole('button', { name: 'Begin' }));
  await screen.findByRole('textbox', { name: 'Your reply' });
}

function type(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Your reply' }), {
    target: { value: text },
  });
}

let session: ReturnType<typeof baseSession>;

/** One stored learner/interlocutor exchange, so ending needs no confirm step. */
function withOneExchange() {
  session.turns = [
    ...session.turns,
    { idx: 1, role: 'learner' as never, text: 'Me duele la garganta.' },
    { idx: 2, role: 'interlocutor', text: '¿Desde cuándo?' },
  ];
  session.learnerTurnsLeft = 11;
}

beforeEach(() => {
  push.mockReset();
  calls.length = 0;
  session = baseSession();
  routes = {
    'GET /conversations/s1': () => ({ status: 200, body: session }),
    'GET /phrases/topics?language=ES': () => ({ status: 200, body: { topics: [] } }),
    'POST /conversations/s1/audio': (b) => ({
      status: 200,
      body: { audioUrl: `https://cdn.test/${String(b?.ref)}.mp3`, durationSec: 2 },
    }),
  };
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('conversation session page', () => {
  it('brief shows setting, role, goals, learner facts, warm-up vocab; Begin moves to dialog', async () => {
    renderPage();
    expect(await screen.findByText("You're visiting Valencia with a sore throat.")).toBeInTheDocument();
    expect(screen.getByText('A tourist with a sore throat')).toBeInTheDocument();
    expect(screen.getByText('Get something for it')).toBeInTheDocument();
    expect(screen.getByText('Find out how often to take it')).toBeInTheDocument();
    expect(screen.getByText('allergic to penicillin')).toBeInTheDocument();
    expect(screen.getByText('la garganta')).toBeInTheDocument();
    expect(screen.getByText('prescription')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Your reply' })).not.toBeInTheDocument();

    await begin();
    expect(screen.queryByRole('button', { name: 'Begin' })).not.toBeInTheDocument();
    expect(screen.queryByText('allergic to penicillin')).toBeInTheDocument(); // facts stay visible
  });

  it('dialog puts the header before the aside in DOM order, with the dialog order-last on mobile', async () => {
    renderPage();
    await begin();
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
    const aside = document.querySelector('aside')!;
    expect(header.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aside.className).not.toContain('mobile:order-first');
    expect(screen.getByRole('list', { name: 'Conversation' }).parentElement!.className).toContain('mobile:order-last');
  });

  it('dialog plays the latest interlocutor turn on arrival', async () => {
    session.turns = [
      { idx: 0, role: 'interlocutor', text: 'Buenas tardes.' },
      { idx: 1, role: 'learner', text: 'Hola.' } as never,
      { idx: 2, role: 'interlocutor', text: '¿Qué le pasa?' },
    ];
    renderPage();
    await begin();
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(callsTo('POST /conversations/s1/audio').map((c) => c.body?.ref)).toEqual(['turn:2']);
  });

  it('autoplay rejection leaves a play button', async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(
      new DOMException('blocked', 'NotAllowedError'),
    );
    renderPage();
    await begin();
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'play' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('interlocutor text is blurred until tapped; learner text is not', async () => {
    session.turns = [
      { idx: 0, role: 'interlocutor', text: 'Buenas tardes.' },
      { idx: 1, role: 'learner', text: 'Me duele la garganta.' } as never,
    ];
    renderPage();
    await begin();
    const hidden = screen.getByRole('button', { name: 'Tap to reveal' });
    expect(hidden).toHaveTextContent('Buenas tardes.');
    expect(hidden.className).toMatch(/(^|\s)blur-/);

    const learner = screen.getByText('Me duele la garganta.');
    expect(learner.closest('[aria-label="Tap to reveal"]')).toBeNull();
    expect(learner.className).not.toMatch(/(^|\s)blur-/);

    fireEvent.click(hidden);
    expect(screen.queryByRole('button', { name: 'Tap to reveal' })).not.toBeInTheDocument();
    const revealed = screen.getByText('Buenas tardes.');
    expect(revealed.closest('[aria-label="Tap to reveal"]')).toBeNull();
    expect(revealed.className).not.toMatch(/(^|\s)blur-/);
  });

  it('send is disabled for empty input and while pending; Enter sends, Shift+Enter is a newline', async () => {
    const reply = deferred<Reply>();
    routes['POST /conversations/s1/turns'] = () => reply.promise;
    renderPage();
    await begin();

    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    type('   ');
    expect(send).toBeDisabled();

    type('Hola, me duele la garganta');
    expect(send).toBeEnabled();
    const box = screen.getByRole('textbox', { name: 'Your reply' });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(callsTo('POST /conversations/s1/turns')).toHaveLength(0);

    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(callsTo('POST /conversations/s1/turns')).toHaveLength(1));
    expect(callsTo('POST /conversations/s1/turns')[0].body).toEqual({
      text: 'Hola, me duele la garganta',
      expectedIdx: 1,
    });
    // Pending: the sent text shows as a local bubble; send is disabled.
    expect(screen.getByText('Hola, me duele la garganta')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    await act(async () => {
      reply.resolve({
        status: 200,
        body: {
          turns: [
            { idx: 1, role: 'learner', text: 'Hola, me duele la garganta' },
            { idx: 2, role: 'interlocutor', text: '¿Desde cuándo?' },
          ],
          goalsState: session.goalsState,
          shouldEnd: false,
          learnerTurnsLeft: 11,
        },
      });
    });
    expect(await screen.findByText('¿Desde cuándo?')).toBeInTheDocument();
    expect(screen.getAllByText('Hola, me duele la garganta')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Your reply' })).toHaveValue('');
  });

  it('goal checklist ticks a goal when goalsState marks it done', async () => {
    session.goalsState = { g1: { done: true, turnIdx: 1 }, g2: { done: false, turnIdx: null } };
    routes['POST /conversations/s1/turns'] = () => ({
      status: 200,
      body: {
        turns: [
          { idx: 1, role: 'learner', text: '¿Cada cuánto?' },
          { idx: 2, role: 'interlocutor', text: 'Cada ocho horas.' },
        ],
        goalsState: { g1: { done: true, turnIdx: 1 }, g2: { done: true, turnIdx: 2 } },
        shouldEnd: false,
        learnerTurnsLeft: 11,
      },
    });
    renderPage();
    await begin();
    const goals = screen.getByRole('list', { name: 'Goals' });
    const item = (text: string) => within(goals).getByText(text).closest('li')!;
    expect(within(item('Get something for it')).getByRole('img', { name: 'done' })).toBeInTheDocument();
    expect(within(item('Find out how often to take it')).getByRole('img', { name: 'not yet' })).toBeInTheDocument();

    type('¿Cada cuánto?');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(
        within(item('Find out how often to take it')).getByRole('img', { name: 'done' }),
      ).toBeInTheDocument(),
    );
  });

  it('Stuck reveals levels 1→4 one per press and calls the hints mutation once', async () => {
    routes['POST /conversations/s1/hints'] = () => ({ status: 200, body: hints });
    routes['POST /conversations/s1/turns'] = () => ({
      status: 200,
      body: {
        turns: [
          { idx: 1, role: 'learner', text: 'Soy alérgico a la penicilina.' },
          { idx: 2, role: 'interlocutor', text: 'Entendido.' },
        ],
        goalsState: session.goalsState,
        shouldEnd: false,
        learnerTurnsLeft: 11,
      },
    });
    renderPage();
    await begin();
    const stuck = () => fireEvent.click(screen.getByRole('button', { name: 'Stuck?' }));

    // Level 1: intents only.
    stuck();
    expect(await screen.findByRole('button', { name: 'Mention your allergy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Describe your symptoms' })).toBeInTheDocument();
    expect(screen.queryByText('alérgico')).not.toBeInTheDocument();

    // Choosing an intent scopes levels 2–4 to it.
    fireEvent.click(screen.getByRole('button', { name: 'Mention your allergy' }));
    expect(screen.getByRole('button', { name: 'Mention your allergy' })).toHaveAttribute('aria-pressed', 'true');
    // .t-small is unlayered and would override text-paper, so the pill must not use it.
    const pressed = screen.getByRole('button', { name: 'Mention your allergy' });
    expect(pressed.className).toContain('text-paper');
    expect(pressed.className).not.toContain('t-small');

    stuck(); // level 2: vocab
    expect(screen.getByText('alérgico')).toBeInTheDocument();
    expect(screen.queryByText('la fiebre')).not.toBeInTheDocument();
    expect(screen.queryByText('Soy ___ a ___.')).not.toBeInTheDocument();

    stuck(); // level 3: frame
    expect(screen.getByText('Soy ___ a ___.')).toBeInTheDocument();
    expect(screen.queryByText('Soy alérgico a la penicilina.')).not.toBeInTheDocument();

    stuck(); // level 4: model sentence
    expect(screen.getByText('Soy alérgico a la penicilina.')).toBeInTheDocument();
    expect(screen.queryByText('Me duele ___ y tengo ___.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stuck?' })).toBeDisabled();
    expect(callsTo('POST /conversations/s1/hints')).toHaveLength(1);

    // The model sentence's audio is requested while the hint is showing.
    fireEvent.click(screen.getByRole('button', { name: /listen to the model sentence/i }));
    await waitFor(() =>
      expect(callsTo('POST /conversations/s1/audio').map((c) => c.body?.ref)).toContain('hint:1'),
    );

    type('Soy alérgico a la penicilina.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(callsTo('POST /conversations/s1/turns')).toHaveLength(1));
    expect(callsTo('POST /conversations/s1/turns')[0].body).toEqual({
      text: 'Soy alérgico a la penicilina.',
      hint: { level: 4, intentIndex: 1 },
      expectedIdx: 1,
    });

    // The ladder resets for the next learner turn.
    await screen.findByText('Entendido.');
    expect(screen.queryByRole('button', { name: 'Mention your allergy' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stuck?' })).toBeEnabled();
  });

  it('shouldEnd shows "Conversation finished — see your debrief" and calls end', async () => {
    const end = deferred<Reply>();
    routes['POST /conversations/s1/end'] = () => end.promise;
    routes['POST /conversations/s1/turns'] = () => ({
      status: 200,
      body: {
        turns: [
          { idx: 1, role: 'learner', text: 'Gracias, adiós.' },
          { idx: 2, role: 'interlocutor', text: '¡Que se mejore!' },
        ],
        goalsState: session.goalsState,
        shouldEnd: true,
        learnerTurnsLeft: 11,
      },
    });
    renderPage();
    await begin();
    type('Gracias, adiós.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Conversation finished — see your debrief')).toBeInTheDocument();
    await waitFor(() => expect(callsTo('POST /conversations/s1/end')).toHaveLength(1));
    expect(screen.getByRole('textbox', { name: 'Your reply' })).toBeDisabled();

    await act(async () => {
      end.resolve({ status: 200, body: { debrief: debrief(), status: 'completed' } });
    });
    expect(await screen.findByText('Use the preterite for a finished event in the past.')).toBeInTheDocument();
  });

  it('End button calls end; debrief renders goals, issues (learnerText → better, explanation, play), tip, looked-up words', async () => {
    withOneExchange();
    routes['POST /conversations/s1/end'] = () => ({
      status: 200,
      body: { debrief: debrief(), status: 'completed' },
    });
    renderPage();
    await begin();
    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));

    await screen.findByText('Me duele la garganta y tengo fiebre ayer');
    expect(callsTo('POST /conversations/s1/end')).toHaveLength(1);

    const goals = screen.getByRole('list', { name: 'Goals' });
    const item = (text: string) => within(goals).getByText(text).closest('li')!;
    expect(within(item('Get something for it')).getByRole('img', { name: 'done' })).toBeInTheDocument();
    expect(within(item('Find out how often to take it')).getByRole('img', { name: 'not reached' })).toBeInTheDocument();

    expect(screen.getByText('Me duele la garganta y ayer tuve fiebre')).toBeInTheDocument();
    expect(screen.getByText('Use the preterite for a finished event in the past.')).toBeInTheDocument();
    expect(screen.getByText('Quiero medicina')).toBeInTheDocument();
    expect(screen.getByText('¿Me podría dar algo para esto?')).toBeInTheDocument();
    expect(screen.getByText('el jarabe')).toBeInTheDocument();
    expect(screen.getByText('syrup')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Listen to the better version 1' }));
    await waitFor(() =>
      expect(callsTo('POST /conversations/s1/audio').map((c) => c.body?.ref)).toContain('issue:0'),
    );
    expect(await screen.findAllByRole('button', { name: 'play' })).not.toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Listen to the natural version' }));
    await waitFor(() =>
      expect(callsTo('POST /conversations/s1/audio').map((c) => c.body?.ref)).toContain('tip'),
    );
  });

  it('Replay starts the same scenarioKey and navigates to the new session', async () => {
    session.status = 'completed' as never;
    session.debrief = debrief();
    routes['POST /conversations'] = () => ({ status: 201, body: { ...baseSession(), id: 's2' } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Replay with a twist' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/conversation/s2'));
    expect(callsTo('POST /conversations')[0].body).toEqual({ scenarioKey: 'es-b1-pharmacy' });
  });

  it('0 issues shows "No major issues — nice."', async () => {
    session.status = 'completed' as never;
    session.debrief = debrief({ issues: [] });
    renderPage();
    expect(await screen.findByText('No major issues — nice.')).toBeInTheDocument();
  });

  it('ending with 0 learner turns asks inline first; Keep talking backs out, End anyway abandons', async () => {
    routes['POST /conversations/s1/end'] = () => ({
      status: 200,
      body: { debrief: null, status: 'abandoned' },
    });
    renderPage();
    await begin();
    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));
    const confirm = screen.getByRole('group', { name: 'Confirm ending' });
    expect(confirm).toHaveTextContent(/haven.t replied yet/i);
    expect(callsTo('POST /conversations/s1/end')).toHaveLength(0);

    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep talking' }));
    expect(screen.queryByRole('group', { name: 'Confirm ending' })).not.toBeInTheDocument();
    expect(callsTo('POST /conversations/s1/end')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));
    fireEvent.click(screen.getByRole('button', { name: 'End anyway' }));
    expect(await screen.findByText('No turns — nothing to review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replay with a twist' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /all scenarios/i })).toHaveAttribute('href', '/conversation');
  });

  it('End and Stuck are disabled while a turn is in flight', async () => {
    withOneExchange();
    const reply = deferred<Reply>();
    routes['POST /conversations/s1/turns'] = () => reply.promise;
    renderPage();
    await begin();
    expect(screen.getByRole('button', { name: 'End conversation' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Stuck?' })).toBeEnabled();

    type('¿Cada cuántas horas?');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'End conversation' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Stuck?' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));
    expect(callsTo('POST /conversations/s1/end')).toHaveLength(0);

    await act(async () => {
      reply.resolve({
        status: 200,
        body: {
          turns: [
            { idx: 3, role: 'learner', text: '¿Cada cuántas horas?' },
            { idx: 4, role: 'interlocutor', text: 'Cada ocho horas.' },
          ],
          goalsState: session.goalsState,
          shouldEnd: false,
          learnerTurnsLeft: 10,
        },
      });
    });
    expect(screen.getByRole('button', { name: 'End conversation' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Stuck?' })).toBeEnabled();
  });

  it('end failure offers a retry and keeps the dialog', async () => {
    withOneExchange();
    let attempts = 0;
    routes['POST /conversations/s1/end'] = () => {
      attempts += 1;
      return attempts === 1
        ? { status: 502, body: { code: 'AI_UNAVAILABLE' } }
        : { status: 200, body: { debrief: debrief(), status: 'completed' } };
    };
    renderPage();
    await begin();
    fireEvent.click(screen.getByRole('button', { name: 'End conversation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Me duele la garganta y tengo fiebre ayer')).toBeInTheDocument();
  });

  it('AI_UNAVAILABLE on send returns the text to the input as a draft', async () => {
    routes['POST /conversations/s1/turns'] = () => ({ status: 502, body: { code: 'AI_UNAVAILABLE' } });
    renderPage();
    await begin();
    type('Hola');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/try sending again/i);
    expect(screen.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Hola');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('TURN_CONFLICT refetches the session and keeps the draft', async () => {
    routes['POST /conversations/s1/turns'] = () => ({ status: 409, body: { code: 'TURN_CONFLICT' } });
    renderPage();
    await begin();
    expect(callsTo('GET /conversations/s1')).toHaveLength(1);
    type('Hola');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(callsTo('GET /conversations/s1')).toHaveLength(2));
    expect(screen.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Hola');
  });

  it('TURN_CONFLICT on a resend that was already stored clears the draft and says it was delivered', async () => {
    // The first send's response was lost (e.g. a 504) but the turn committed;
    // the resend conflicts, and the refetch shows the turn in the transcript.
    routes['POST /conversations/s1/turns'] = () => {
      session.turns = [
        ...session.turns,
        { idx: 1, role: 'learner' as never, text: 'Hola' },
        { idx: 2, role: 'interlocutor', text: '¿En qué le puedo ayudar?' },
      ];
      session.learnerTurnsLeft = 11;
      return { status: 409, body: { code: 'TURN_CONFLICT' } };
    };
    renderPage();
    await begin();
    type('Hola');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Your message was delivered.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your reply' })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('¿En qué le puedo ayudar?')).toBeInTheDocument();
  });

  it('SESSION_CLOSED on send goes to the debrief', async () => {
    routes['POST /conversations/s1/turns'] = () => ({ status: 409, body: { code: 'SESSION_CLOSED' } });
    routes['POST /conversations/s1/end'] = () => ({
      status: 200,
      body: { debrief: debrief(), status: 'completed' },
    });
    renderPage();
    await begin();
    type('Hola');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Me duele la garganta y tengo fiebre ayer')).toBeInTheDocument();
  });
});
