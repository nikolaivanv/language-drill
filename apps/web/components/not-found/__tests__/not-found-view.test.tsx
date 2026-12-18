import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AppNotFound, PublicNotFound } from '../not-found-view';
import { NotFoundSwitch } from '../not-found-switch';

vi.mock('../../../lib/analytics/track', () => ({ track: vi.fn() }));
vi.mock('../../theme/theme-provider', () => ({
  useTheme: () => ({ theme: 'system', setTheme: vi.fn() }),
}));

const authState = vi.hoisted(() => ({ isSignedIn: undefined as boolean | undefined }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => authState }));
vi.mock('../../shell/dashboard-frame', () => ({
  DashboardFrame: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="frame">{children}</div>
  ),
}));

describe('NotFoundSwitch', () => {
  it.each([
    ['while Clerk is loading', undefined],
    ['for a signed-out visitor', false],
  ])('shows the public page %s', (_, isSignedIn) => {
    authState.isSignedIn = isSignedIn;
    render(<NotFoundSwitch app="app" public="public" />);
    expect(screen.getByText('public')).toBeInTheDocument();
    expect(screen.queryByTestId('frame')).not.toBeInTheDocument();
  });

  it('shows the app page in the nav shell when signed in', () => {
    authState.isSignedIn = true;
    render(<NotFoundSwitch app="app" public="public" />);
    expect(screen.getByTestId('frame')).toHaveTextContent('app');
    expect(screen.queryByText('public')).not.toBeInTheDocument();
  });
});

describe('AppNotFound', () => {
  it('says what happened and offers a way back into the app', () => {
    render(<AppNotFound />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/doesn.t exist/);
    expect(screen.getByRole('link', { name: 'go to today' })).toHaveAttribute('href', '/home');
    expect(screen.getByRole('link', { name: 'start a drill' })).toHaveAttribute('href', '/drill');
  });

  it('marks the target-language lines with their language', () => {
    render(<AppNotFound />);
    expect(screen.getByText('Sayfa bulunamadı')).toHaveAttribute('lang', 'tr');
    expect(screen.getByText('Página no encontrada')).toHaveAttribute('lang', 'es');
    expect(screen.getByText('Seite nicht gefunden')).toHaveAttribute('lang', 'de');
  });

  it('does not render the public header (the shell already has nav)', () => {
    render(<AppNotFound />);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });
});

describe('PublicNotFound', () => {
  it('renders the public header', () => {
    render(<PublicNotFound />);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /— home$/ })).toHaveAttribute('href', '/');
  });

  it('suggests only live public routes', () => {
    render(<PublicNotFound />);
    const practise = screen.getByRole('region', { name: 'Practise forms, no signup' });
    expect(within(practise).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/spanish',
      '/german',
      '/turkish',
    ]);
    const grammar = screen.getByRole('region', { name: 'Read the grammar' });
    expect(within(grammar).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/spanish/grammar',
      '/german/grammar',
      '/turkish/grammar',
    ]);
    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute('href', '/sign-in');
  });
});
