import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The Omarchy start page as the extension builds it, on the sample library. The screenshots go to
// test-results/screens/ for the comparison with the frames of the drawing's "Omarchy native" page.

async function open(page: Page, w = 1920, h = 1080, scheme: 'dark' | 'light' = 'dark'): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

/** How many tiles sit in the first row of the grid: the number of columns. */
const COLUMNS = `(() => {
  const tiles = [...document.querySelectorAll('[data-part="grid"] .ob-tile')];
  const top = tiles[0].getBoundingClientRect().top;
  return tiles.filter((tile) => tile.getBoundingClientRect().top === top).length;
})()`;

/** The pane's border, corners and font, and the gap of its grid. */
const PANE_STYLE = `(() => {
  const pane = getComputedStyle(document.querySelector('[data-part="pane"]'));
  const grid = getComputedStyle(document.querySelector('[data-part="grid"]'));
  return { width: pane.borderTopWidth, radius: pane.borderTopLeftRadius, colour: pane.borderTopColor, gap: grid.columnGap, font: pane.fontFamily };
})()`;

/** The page's background and its text colour. */
const COLOURS = `[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.querySelector('[data-part="page"]')).color]`;

/** Every element with a transition or an animation. */
const MOVING = `[...document.querySelectorAll('*')]
  .filter((node) => {
    const css = getComputedStyle(node);
    const durations = (css.transitionDuration + ',' + css.animationDuration).split(',').map((value) => parseFloat(value));
    return css.animationName !== 'none' || durations.some((value) => value > 0);
  })
  .map((node) => node.tagName)`;

test('draws the active group as a grid pane at 1920 x 1080, the size of the Start frame', async ({ page }) => {
  await open(page);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-start-1920x1080.png' });
  const pane = page.locator('[data-part="pane"]');
  await expect(pane).toHaveAttribute('data-active', '');
  await expect(page.locator('[data-part="pane-title"]')).toBeVisible();
  expect(await page.locator('[data-part="page"]').boundingBox()).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  // square corners, 2 px borders in the accent of the active pane, tiles 12 px apart (the Start frame)
  const style = await page.evaluate(PANE_STYLE);
  expect(style).toEqual({ width: '2px', radius: '0px', colour: 'rgb(122, 162, 247)', gap: '12px', font: '"JetBrains Mono", ui-monospace, monospace' });
  // the title is cut into the top border: an 18 px line centred on its outer edge, 14 px in (the Start frame)
  const [paneBox, titleBox] = await Promise.all([pane.boundingBox(), page.locator('[data-part="pane-title"]').boundingBox()]);
  expect(paneBox && titleBox && [titleBox.x - paneBox.x, titleBox.y - paneBox.y, titleBox.height]).toEqual([14, -9, 18]);
});

test('takes the number of columns from the width, with no horizontal scroll', async ({ page }) => {
  const columns: number[] = [];
  for (const [w, h] of [
    [960, 640],
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    await open(page, w, h);
    columns.push(Number(await page.evaluate(COLUMNS)));
    const overflow = Number(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth'));
    expect(overflow, `${w} x ${h}`).toBeLessThanOrEqual(0);
  }
  expect(columns).toEqual([...columns].sort((a, b) => a - b));
  expect(columns[0]).toBeLessThan(columns[3] as number);
});

test('switches groups with the number keys', async ({ page }) => {
  await open(page);
  const groups = await page.locator('[data-part="group-list"] .ob-grow-name').allTextContents();
  expect(groups.length).toBeGreaterThan(2);
  for (const [i, name] of groups.slice(0, 9).entries()) {
    await page.keyboard.press(String(i + 1));
    await expect(page.locator('[data-part="pane-title"] .ob-title-name')).toHaveText(name);
    await expect(page.locator('[data-part="group-list"] [data-active] .ob-grow-name')).toHaveText(name);
  }
});

test('takes its colours from Tokyo Night on a dark system and Catppuccin Latte on a light one', async ({ page }) => {
  await open(page, 1920, 1080, 'dark');
  const colours = (): Promise<string[]> => page.evaluate<string[]>(COLOURS);
  // background and foreground of each theme's colors.toml
  expect(await colours()).toEqual(['rgb(26, 27, 38)', 'rgb(169, 177, 214)']);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(colours).toEqual(['rgb(239, 241, 245)', 'rgb(76, 79, 105)']);
  await page.screenshot({ path: 'test-results/screens/omarchy-start-1920x1080-light.png' });
});

test('moves nothing: no element has a transition or an animation', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  expect(await page.evaluate(MOVING)).toEqual([]);
});

test('carries the tab title of a new tab and a tab icon drawn on the page', async ({ page }) => {
  await open(page);
  // outside the extension there is no chrome.i18n: the title stays as the page has it
  await expect(page).toHaveTitle('New Tab');
  // the page draws its own icon, as a data URL made on the page, even outside the extension
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image\/png;base64,/);
});
