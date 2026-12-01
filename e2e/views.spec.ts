import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The list and the compact view, switched with v, in the built extension's page. The screenshots go to
// test-results/screens/ for the comparison with the list and compact frames of the drawing's "Omarchy native" page
// (both 1920 x 1080).

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

const grid = (page: Page) => page.locator('[data-part="grid"]');
const tiles = (page: Page) => page.locator('[data-part="grid"] .ob-tile');

/** The box of every tile: its left, top, width and height. */
const BOXES = `[...document.querySelectorAll('[data-part="grid"] .ob-tile')].map((node) => {
  const box = node.getBoundingClientRect();
  return { left: box.left, top: box.top, width: box.width, height: box.height };
})`;

/** The left edge of the cells of the list's rows and of its header labels, by column. */
const COLUMN_EDGES = `(() => {
  const edges = (cells) => cells.map((node) => Math.round(node.getBoundingClientRect().left));
  const header = document.querySelector('[data-part="list-header"]');
  const row = document.querySelector('[data-part="grid"] .ob-tile');
  return { header: edges([...header.children]), row: edges([...row.children]) };
})()`;

/** Every element with a transition or an animation. */
const MOVING = `[...document.querySelectorAll('*')]
  .filter((node) => {
    const css = getComputedStyle(node);
    const durations = (css.transitionDuration + ',' + css.animationDuration).split(',').map((value) => parseFloat(value));
    return css.animationName !== 'none' || durations.some((value) => value > 0);
  })
  .map((node) => node.tagName)`;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

test('v goes from the grid to the list to the compact view and back, and names the view in the border', async ({ page }) => {
  await open(page);
  const views = page.locator('[data-part="views"] button');
  await expect(views).toHaveText(['grid', 'list', 'compact']);
  for (const [layout, pressed] of [
    ['list', 1],
    ['compact', 2],
    ['grid', 0],
  ] as const) {
    await page.keyboard.press('v');
    await expect(grid(page)).toHaveAttribute('data-layout', layout);
    await expect(views.nth(pressed)).toHaveAttribute('aria-pressed', 'true');
  }
});

test('draws the list as rows of 29 px with aligned columns under a header, at 1920 x 1080', async ({ page }) => {
  await open(page);
  await page.keyboard.press('v');
  await expect(page.locator('[data-part="list-header"]')).toBeVisible();
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-list-1920x1080.png' });
  const boxes = (await page.evaluate(BOXES)) as Box[];
  expect(boxes.length).toBeGreaterThan(5);
  // one column of rows, each 29 px high and touching the next (the drawing's list frame)
  expect(new Set(boxes.map((box) => box.left)).size).toBe(1);
  expect(new Set(boxes.map((box) => box.height))).toEqual(new Set([29]));
  boxes.slice(1).forEach((box, i) => expect(box.top - (boxes[i] as Box).top).toBe(29));
  // the header's labels stand over the cells of a row, and the cells are in the order the drawing has
  const { header, row } = (await page.evaluate(COLUMN_EDGES)) as { header: number[]; row: number[] };
  expect(header.slice(1, 4)).toEqual(row.slice(1, 4));
  // (the key cell is not drawn until the codes show)
  expect([...row.slice(0, 4)].sort((a, b) => a - b)).toEqual(row.slice(0, 4));
  // a row shows the site's address and description as text
  const first = tiles(page).first();
  await expect(first.locator('.ob-address')).not.toBeEmpty();
  await expect(first.locator('.ob-description')).not.toBeEmpty();
  expect(Number(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth'))).toBeLessThanOrEqual(0);
});

test('draws the compact view as tiles of 52 px, 10 px apart, more to a row than the grid, at 1920 x 1080', async ({ page }) => {
  await open(page);
  const gridBoxes = (await page.evaluate(BOXES)) as Box[];
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(grid(page)).toHaveAttribute('data-layout', 'compact');
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-compact-1920x1080.png' });
  const boxes = (await page.evaluate(BOXES)) as Box[];
  expect(new Set(boxes.map((box) => box.height))).toEqual(new Set([52]));
  expect(await page.evaluate("getComputedStyle(document.querySelector('[data-part=grid]')).columnGap")).toBe('10px');
  const perRow = (list: Box[]): number => list.filter((box) => box.top === (list[0] as Box).top).length;
  expect(perRow(boxes)).toBeGreaterThan(perRow(gridBoxes));
  // no tile is narrower than 180 px, and none leaves the pane
  expect(Math.min(...boxes.map((box) => box.width))).toBeGreaterThanOrEqual(180);
  expect(Number(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth'))).toBeLessThanOrEqual(0);
});

test('keeps the jump codes in every view and moves nothing', async ({ page }) => {
  await open(page);
  for (const layout of ['grid', 'list', 'compact']) {
    await expect(grid(page)).toHaveAttribute('data-layout', layout);
    await page.keyboard.press('f');
    await expect(page.locator('[data-part="grid"] .ob-tile .ob-code').first()).toBeVisible();
    expect(await page.evaluate(MOVING)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
  }
});

test('changes the view with a click on its name in the border, too', async ({ page }) => {
  await open(page);
  await page.locator('[data-part="views"] button', { hasText: 'compact' }).click();
  await expect(grid(page)).toHaveAttribute('data-layout', 'compact');
  await page.locator('[data-part="views"] button', { hasText: 'list' }).click();
  await expect(grid(page)).toHaveAttribute('data-layout', 'list');
});
