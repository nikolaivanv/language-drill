import { expect, test, type Page } from '@playwright/test';
import {
  EvaluationResultSchema,
  ResumeSessionResponseSchema,
} from '@language-drill/api-client';
import { reply, validatedReply } from '../../helpers/mock-reply';
import { seedShell } from '../../helpers/seed-mocks';

// ---------------------------------------------------------------------------
// Mobile-viewport responsive smoke (Req 12.3, 12.4; NFR Usability)
// ---------------------------------------------------------------------------
// Runs in the `authenticated-mobile` Playwright project at 402×874 (≤760, so
// the `mobile:` CSS variant + `useIsMobile()` resolve to the phone layout).
// The final block overrides the viewport back to desktop to assert the ≥761
// layout is unchanged (the regression guard).
//
// The chrome assertions (tab-bar present, no horizontal overflow, desktop rail
// guard) are reliable anywhere the app shell renders. The deeper drill / theory
// / reader affordances depend on a seeded backend (exercise pool, annotation),
// so this spec is meant to run against a full stack — locally with the API up,
// or in CI against a preview deploy via `PLAYWRIGHT_BASE_URL`. See e2e/README.
// ---------------------------------------------------------------------------

// Allow a 1px rounding slop when comparing scrollWidth to clientWidth.
const OVERFLOW_SLOP = 1;

// The drill / theory smoke tests need a seeded exercise pool (real exercises +
// theory links). They only run against a full stack — a preview deploy
// (`PLAYWRIGHT_BASE_URL`) or a local API (`E2E_FULL_STACK=1`). The chrome /
// reader tests below mock the few endpoints the shell needs, so they run
// anywhere. Without this gate, a plain `pnpm test:e2e` (web server only, no API)
// fails them spuriously — the dashboard layout blocks on `/profiles/languages`,
// so the app shell (and the tab-bar it renders) never mounts.
const FULL_STACK =
  !!process.env['PLAYWRIGHT_BASE_URL'] || process.env['E2E_FULL_STACK'] === '1';

function json(body: unknown, status = 200) {
  return { status, contentType: 'application/json', body: JSON.stringify(body) };
}

// Stub the endpoints the app shell depends on so the chrome renders without a
// live API: the dashboard layout gates on `/profiles/languages`, and the
// Review tab badge polls `/review/overview`.
async function mockShell(page: Page): Promise<void> {
  await seedShell(page);
}

const READ_ENTRY_ID = '11111111-1111-1111-1111-111111111111';

// The reader auto-opens the most-recent entry on load; a flagged word makes the
// word-bank chip appear. Mock the list + entry so the chip test runs anywhere.
async function mockReader(page: Page): Promise<void> {
  await page.route(/\/read\/entries(\?|$)/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill(
          json({
            entries: [
              {
                id: READ_ENTRY_ID,
                title: 'Aldea',
                source: '',
                preview: 'La aldea',
                flaggedCount: 1,
                savedCount: 0,
                pastedAt: '2026-05-25T00:00:00.000Z',
              },
            ],
          }),
        )
      : route.fallback(),
  );
  await page.route(`**/read/entries/${READ_ENTRY_ID}`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill(
          json({
            id: READ_ENTRY_ID,
            language: 'ES',
            title: 'Aldea',
            source: '',
            text: 'La aldea',
            flaggedWords: {
              aldea: { lemma: 'aldea', pos: 'noun', gloss: 'village', freq: 1, cefr: 'B2' },
            },
            bank: [],
            pastedAt: '2026-05-25T00:00:00.000Z',
          }),
        )
      : route.fallback(),
  );
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
}

// Every test needs the shell to render; mock its deps before each.
test.beforeEach(async ({ page }) => {
  await mockShell(page);
});

test.describe('mobile chrome (≤760px)', () => {
  test('dashboard shows the bottom tab-bar, hides the desktop rail, and never overflows sideways', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('mobile-tab-bar')).toBeVisible();
    await expect(page.getByTestId('desktop-rail')).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(OVERFLOW_SLOP);
  });

  test('a drill surfaces the sticky action bar with the session meta', async ({
    page,
  }) => {
    test.skip(!FULL_STACK, 'needs a seeded exercise pool — run against a full stack');
    await page.goto('/drill');
    await expect(page.getByTestId('mobile-tab-bar')).toBeVisible();
    // On mobile the exercises publish their primary CTA into the sticky
    // DrillActionBar, whose left slot reads "item N of M" once an exercise
    // has loaded.
    await expect(page.getByText(/item \d+ of \d+/)).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(OVERFLOW_SLOP);
  });

  test('the theory panel opens as a near-full-width sheet', async ({ page }) => {
    test.skip(!FULL_STACK, 'needs a seeded exercise pool — run against a full stack');
    await page.goto('/drill');
    await page.locator('.theory-trigger').first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    // The mobile reflow turns the right slide-over into a bottom sheet that
    // spans (close to) the full 402px width.
    const box = await sheet.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(360);
  });

  test('the reader exposes the word-bank chip that opens the bank sheet', async ({
    page,
  }) => {
    await mockReader(page);
    await page.goto('/read');
    await expect(page.getByTestId('mobile-tab-bar')).toBeVisible();
    const chip = page.getByRole('button', { name: /word bank ·/ });
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page.getByRole('dialog', { name: 'word bank' })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(OVERFLOW_SLOP);
  });
});

const SESSION_ID = '22222222-2222-4222-8222-222222222222';

// A two-item translation session, entered through `?resume=` (a GET), plus a
// long evaluation, so the drill's scroll behavior runs without a backend.
async function mockTranslationSession(page: Page, submitStatus = 200): Promise<void> {
  const item = (id: string, sourceText: string) => ({
    id,
    type: 'translation',
    language: 'ES',
    difficulty: 'B1',
    grammarPointKey: null,
    contentJson: {
      type: 'translation',
      instructions: 'Translate.',
      sourceText,
      sourceLanguage: 'EN',
      targetLanguage: 'ES',
      referenceTranslation: '¿Vi un pájaro en el jardín esta mañana?',
      topicHint: 'nature',
    },
  });
  await page.route(`**/sessions/${SESSION_ID}`, (route) =>
    route.fulfill(
      validatedReply(ResumeSessionResponseSchema, {
        id: SESSION_ID,
        exercises: [
          item('e2e-item-1', 'Did I see a bird in the garden this morning?'),
          item('e2e-item-2', 'The trees behind the house are very old.'),
        ],
        attemptedExerciseIds: [],
        completedAt: null,
      }),
    ),
  );
  await page.route('**/exercises/*/submit', (route) =>
    route.fulfill(
      submitStatus === 200
        ? validatedReply(EvaluationResultSchema, {
            score: 0.6,
            grammarAccuracy: 0.6,
            vocabularyRange: 'B1',
            taskAchievement: 0.6,
            feedback: 'The meaning comes through, but the verb form is off. '.repeat(4),
            errors: [
              {
                type: 'grammar',
                severity: 'major',
                text: 'veo',
                correction: 'vi',
                explanation: 'The sentence is about a finished moment this morning. '.repeat(3),
              },
            ],
            estimatedCefrEvidence: 'A2',
          })
        : reply({ error: 'boom' }, submitStatus),
    ),
  );
}

test.describe('mobile drill scrolling (≤760px)', () => {
  // The space a phone browser leaves the page once its own toolbars are shown.
  test.use({ viewport: { width: 400, height: 661 } });

  const box = async (target: ReturnType<Page['locator']>) => {
    const b = await target.boundingBox();
    if (!b) throw new Error('element has no box');
    return { top: b.y, bottom: b.y + b.height };
  };

  async function expectSubmitAboveTabBar(page: Page, name: string | RegExp) {
    const button = await box(page.getByRole('button', { name }));
    const tabBar = await box(page.getByTestId('mobile-tab-bar'));
    expect(button.top).toBeGreaterThan(0);
    expect(button.bottom).toBeLessThanOrEqual(tabBar.top);
  }

  test('the submit button never slides under the tab bar', async ({ page }) => {
    await mockTranslationSession(page);
    await page.goto(`/drill?resume=${SESSION_ID}`);
    await expect(page.getByText('item 1 of 2')).toBeVisible();

    const hint = await box(page.getByRole('button', { name: 'need a hint' }));
    const reveal = await box(
      page.getByRole('button', { name: 'reveal full answer' }),
    );
    expect(reveal.top).toBe(hint.top);

    const max = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    for (const y of [0, max / 2, max]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await expectSubmitAboveTabBar(page, 'submit');
    }
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(OVERFLOW_SLOP);
  });

  test('the evaluation scrolls into view, and the next prompt is visible again', async ({
    page,
  }) => {
    await mockTranslationSession(page);
    await page.goto(`/drill?resume=${SESSION_ID}`);
    await page.getByRole('textbox').fill('¿Veo un pájaro en el jardín?');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'submit' }).click();

    const score = page.getByText('60%');
    await expect(score).toBeVisible();
    await expect
      .poll(async () => {
        const next = await box(page.getByRole('button', { name: /next/ }));
        const s = await box(score);
        return s.top > 52 && s.bottom < next.top;
      })
      .toBe(true);
    await expectSubmitAboveTabBar(page, /next/);

    await page.getByRole('button', { name: /next/ }).click();
    const prompt = page.getByText('The trees behind the house are very old.');
    await expect(prompt).toBeVisible();
    await expect.poll(async () => (await box(prompt)).top).toBeGreaterThan(52);
    await expectSubmitAboveTabBar(page, 'submit');
  });

  test('a failed submit scrolls its error card into view', async ({ page }) => {
    await mockTranslationSession(page, 500);
    await page.goto(`/drill?resume=${SESSION_ID}`);
    await page.getByRole('textbox').fill('¿Veo un pájaro?');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'submit' }).click();
    const retry = page.getByRole('button', { name: 'try again' });
    await expect(retry).toBeVisible();
    await expect
      .poll(async () => {
        const bar = await box(page.getByText('item 1 of 2'));
        return (await box(retry)).bottom < bar.top;
      })
      .toBe(true);
  });
});

test.describe('desktop regression guard (≥761px)', () => {
  // Override the project's phone viewport for this block so we exercise the
  // unchanged desktop layout from the same spec file.
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the dashboard renders the left rail and no bottom tab-bar', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-rail')).toBeVisible();
    await expect(page.getByTestId('mobile-tab-bar')).toHaveCount(0);
  });
});
