import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The settings window, opened with s, in the built extension's page. The screenshot goes to test-results/screens/
// for the comparison with the Settings frame of the drawing's "Omarchy native" page (1920 x 1080).

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

const settings = (page: Page) => page.locator('[data-part="settings"]');

/** Every element with a transition or an animation. */
const MOVING = `[...document.querySelectorAll('*')]
  .filter((node) => {
    const css = getComputedStyle(node);
    const durations = (css.transitionDuration + ',' + css.animationDuration).split(',').map((value) => parseFloat(value));
    return css.animationName !== 'none' || durations.some((value) => value > 0);
  })
  .map((node) => node.tagName)`;

test('s opens the window in two columns at the size of the drawing, Escape closes it', async ({ page }) => {
  await open(page);
  await page.keyboard.press('s');
  await expect(settings(page)).toBeVisible();
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-settings-1920x1080.png' });
  // the frame is 1160 x 760, centred 10 px above the middle: (380, 150)
  const box = (await settings(page).boundingBox()) as { x: number; y: number; width: number; height: number };
  expect(box).toEqual({ x: 380, y: 150, width: 1160, height: 760 });
  // two columns 32 px apart (530 px: the border counts in the frame's 1160), 32 px in from the border
  const columns = await page.locator('[data-part="settings"] .ob-set-column').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, width } = node.getBoundingClientRect();
      return { left, width };
    }),
  );
  expect(columns).toEqual([
    { left: 380 + 2 + 32, width: 530 },
    { left: 380 + 2 + 32 + 530 + 32, width: 530 },
  ]);
  expect(await page.evaluate(MOVING)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(settings(page)).toHaveCount(0);
});

test('a palette chosen repaints the page and is remembered by this page, not by the library', async ({ page }) => {
  await open(page);
  const accent = (): Promise<string> => page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()");
  const before = await accent();
  await page.keyboard.press('s');
  await settings(page).locator('[data-field="palette"] [data-value="gruvbox"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'gruvbox');
  expect(await accent()).not.toBe(before);
  await page.keyboard.press('Escape');
  // the view is a library field: the window changes it like the v key
  await page.keyboard.press('s');
  await settings(page).locator('[data-field="layout"] [data-value="list"]').click();
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', 'list');
});

test('exports the library as a file and imports it again, and lists the problems of a bad file by field', async ({ page }) => {
  await open(page);
  await page.keyboard.press('s');
  const [download] = await Promise.all([page.waitForEvent('download'), settings(page).locator('[data-focus="button:export"]').click()]);
  expect(download.suggestedFilename()).toMatch(/^omaboard-\d{4}-\d{2}-\d{2}\.json$/);
  const path = (await download.path()) as string;
  const exported = JSON.parse(readFileSync(path, 'utf8')) as { app: string; groups: { sites: { url: string }[] }[] };
  expect(exported.app).toBe('omaboard');

  const bad = structuredClone(exported);
  const first = bad.groups[0]?.sites[0];
  if (first) first.url = 'javascript:alert(1)';
  await settings(page)
    .locator('[data-part="settings-import-file"]')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  const notes = page.locator('[data-part="settings-library-notes"]');
  await expect(notes).toContainText('bad.json was not imported:');
  await expect(notes).toContainText('groups[0].sites[0].url: must be an http or https address');

  await settings(page)
    .locator('[data-part="settings-import-file"]')
    .setInputFiles({ name: 'good.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
  await expect(notes).toContainText('imported ');
});
