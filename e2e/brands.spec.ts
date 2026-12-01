import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The brand icon mode on the sample library (its groups start on brand marks): the Simple Icons marks of the sites
// that have one, drawn in the text colour of the palette, in the grid, the list and the compact view and in the second
// pane. The screenshots go to test-results/screens/.

async function open(page: Page, scheme: 'dark' | 'light' = 'dark', w = 1920, h = 1080): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

/** For each brand mark in `selector`: its box and its fill, and the colour of the icon it sits in. */
const marks = (selector: string): string =>
  `[...document.querySelectorAll('${selector} svg.ob-brand')].map((svg) => {
    const box = svg.getBoundingClientRect();
    return { width: box.width, height: box.height, fill: getComputedStyle(svg).fill, text: getComputedStyle(svg.parentElement).color };
  })`;

interface Mark {
  width: number;
  height: number;
  fill: string;
  text: string;
}

test('draws the marks of the sites that have a brand in one colour, the text role, and the glyph for the rest', async ({ page }) => {
  await open(page);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-brands-grid-1920x1080.png' });
  const drawn = (await page.evaluate(marks('[data-part="grid"]'))) as Mark[];
  // the Development group of the sample: github, claude, docs.rs, mdn, flathub, nextcloud, hetzner and more
  expect(drawn.length).toBeGreaterThanOrEqual(8);
  for (const mark of drawn) {
    expect([mark.width, mark.height]).toEqual([22, 22]);
    expect(mark.fill).toBe(mark.text);
  }
  // a site with no brand keeps its glyph in the same pane
  const tilesWithout = page.locator('[data-part="grid"] .ob-tile:not(:has(svg.ob-brand)) .ob-glyph');
  expect(await tilesWithout.count()).toBeGreaterThan(0);
  expect(await page.locator('[data-part="grid"] .ob-tile').count()).toBe(drawn.length + (await tilesWithout.count()));
  // every mark is a shape: it fills some of its box
  for (const path of await page.locator('[data-part="grid"] svg.ob-brand path').all()) {
    const box = await path.boundingBox();
    expect((box?.width ?? 0) * (box?.height ?? 0)).toBeGreaterThan(40);
  }
});

test('follows the palette: the marks take the text colour of a light page too', async ({ page }) => {
  await open(page, 'dark');
  const dark = (await page.evaluate(marks('[data-part="grid"]'))) as Mark[];
  await open(page, 'light');
  const light = (await page.evaluate(marks('[data-part="grid"]'))) as Mark[];
  expect(light[0]?.fill).toBe(light[0]?.text);
  expect(light[0]?.fill).not.toBe(dark[0]?.fill);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-brands-light-1920x1080.png' });
});

test('draws the marks in the list and the compact view at the size of the glyph', async ({ page }) => {
  await open(page);
  await page.keyboard.press('v');
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', 'list');
  const list = (await page.evaluate(marks('[data-part="grid"]'))) as Mark[];
  expect(list.length).toBeGreaterThanOrEqual(8);
  for (const mark of list) expect([mark.width, mark.height, mark.fill === mark.text]).toEqual([16, 16, true]);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-brands-list-1920x1080.png' });
  await page.keyboard.press('v');
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', 'compact');
  const compact = (await page.evaluate(marks('[data-part="grid"]'))) as Mark[];
  for (const mark of compact) expect([mark.width, mark.height, mark.fill === mark.text]).toEqual([20, 20, true]);
  await page.screenshot({ path: 'test-results/screens/omarchy-brands-compact-1920x1080.png' });
});

test('draws them in the second pane', async ({ page }) => {
  await open(page, 'dark', 3440, 1440);
  await page.keyboard.press('Shift+Digit2');
  await expect(page.locator('[data-part="pane-second"] .ob-tile').first()).toBeVisible();
  const drawn = (await page.evaluate(marks('[data-part="grid-second"]'))) as Mark[];
  expect(drawn.length).toBeGreaterThan(0);
  for (const mark of drawn) expect([mark.width, mark.height, mark.fill === mark.text]).toEqual([22, 22, true]);
  await page.mouse.move(0, 1439);
  await page.screenshot({ path: 'test-results/screens/omarchy-brands-two-groups-3440x1440.png' });
});

test('fetches nothing for the marks: they are bundled with the page', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await open(page);
  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:'))).toEqual([]);
  expect(requests.filter((url) => /brands\/.*\.svg/.test(url))).toEqual([]);
});
