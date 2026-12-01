import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The tiles of the sites pane in the built extension's page: the address and the description under the name in the
// grid view (the Start frame of the drawing's "Omarchy native" page), and the favicon that keeps its shape. The
// screenshots go to test-results/screens/.

async function open(page: Page, layout: 'grid' | 'list' | 'compact' = 'grid'): Promise<void> {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  // grid, list, compact: at most two presses
  for (let press = 0; press < 2; press++) {
    if ((await page.locator('[data-part="grid"]').getAttribute('data-layout')) === layout) break;
    await page.keyboard.press('v');
  }
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', layout);
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The box of the first tile, or of a part of it. */
const BOX = (selector = ''): string => `(() => {
  const node = document.querySelector('[data-part="grid"] .ob-tile') ${selector ? `.querySelector('${selector}')` : ''};
  const box = node.getBoundingClientRect();
  return { left: box.left, top: box.top, width: box.width, height: box.height };
})()`;

test('draws the address and the description under the name of a grid tile, as the Start frame does', async ({ page }) => {
  await open(page);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-grid-descriptions-1920x1080.png' });
  const tile = (await page.evaluate(BOX())) as Box;
  const name = (await page.evaluate(BOX('.ob-name'))) as Box;
  const address = (await page.evaluate(BOX('.ob-address'))) as Box;
  const description = (await page.evaluate(BOX('.ob-description'))) as Box;
  // the tile is 136 px high, the icon and the name on the first row, the address under the name (x 52 in the frame),
  // the description under both from the same edge as the icon, in two lines of 18 px
  expect(tile.height).toBe(136);
  expect(address.left - tile.left).toBe(52);
  expect(address.top).toBeGreaterThanOrEqual(name.top + name.height);
  expect(description.left - tile.left).toBe(16);
  expect(description.top).toBeGreaterThanOrEqual(address.top + address.height);
  expect(description.height).toBe(36);
  // the description is dim text, not the name's colour
  const colours = (await page.evaluate(`(() => {
    const css = (selector) => getComputedStyle(document.querySelector('[data-part="grid"] .ob-tile ' + selector)).color;
    return [css('.ob-name'), css('.ob-description')];
  })()`)) as string[];
  expect(colours[0]).not.toBe(colours[1]);
});

test('cuts a long description after two lines', async ({ page }) => {
  await open(page);
  const cut = await page.evaluate(`(() => {
    const description = document.querySelector('[data-part="grid"] .ob-tile .ob-description');
    description.textContent = 'Very long words follow one another in this description so that it needs more than two lines of the tile to be shown in full, and it does not fit';
    return { height: description.getBoundingClientRect().height, overflows: description.scrollHeight > description.clientHeight };
  })()`);
  expect(cut).toEqual({ height: 36, overflows: true });
});

test('keeps the description off the compact view, which has no room, and in the list as a column', async ({ page }) => {
  await open(page, 'compact');
  await expect(page.locator('[data-part="grid"] .ob-description')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/omarchy-compact-descriptions-1920x1080.png' });
  // compact, grid, list
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', 'list');
  await expect(page.locator('[data-part="grid"] .ob-tile .ob-description').first()).toBeVisible();
  await expect(page.locator('[data-part="list-header"]')).toBeVisible();
});

/** A 2:1 red image: a stored favicon that is not square, as it arrives from the browser. */
const WIDE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="#ff0000"/></svg>')}`;

/** Puts the wide image where the first tile's icon is; answers the image's box, its fit and its own size. */
const PUT_FAVICON = `(async () => {
  const icon = document.querySelector('[data-part="grid"] .ob-tile .ob-icon');
  icon.replaceChildren();
  const image = document.createElement('img');
  image.className = 'ob-favicon';
  image.alt = '';
  image.src = ${JSON.stringify(WIDE)};
  icon.append(image);
  await image.decode();
  const box = image.getBoundingClientRect();
  return { width: box.width, height: box.height, fit: getComputedStyle(image).objectFit, natural: [image.naturalWidth, image.naturalHeight] };
})()`;

/** Which pixels of a PNG are red: its left and right edges and its middle, and its top and bottom edges. */
const RED_PIXELS = (png: string): string => `(async () => {
  const image = new Image();
  image.src = 'data:image/png;base64,${png}';
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const isRed = (x, y) => {
    const [r, g, b] = context.getImageData(x, y, 1, 1).data;
    return r > 200 && g < 60 && b < 60;
  };
  const w = image.width;
  const h = image.height;
  const middle = Math.floor(h / 2);
  const centre = Math.floor(w / 2);
  return { sides: isRed(1, middle) && isRed(w - 2, middle), top: isRed(centre, 0), bottom: isRed(centre, h - 1), middle: isRed(centre, middle) };
})()`;

for (const layout of ['grid', 'list', 'compact'] as const) {
  test(`draws a favicon that is not square without stretching it, in the ${layout} view`, async ({ page }) => {
    await open(page, layout);
    const drawn = (await page.evaluate(PUT_FAVICON)) as { width: number; height: number; fit: string; natural: number[] };
    expect(drawn.fit).toBe('contain');
    expect(drawn.natural).toEqual([64, 32]);
    expect(drawn.width).toBe(drawn.height);
    // the red fills the box's full width and the middle band only: letterboxed, not the whole square
    const shot = (await page.locator('[data-part="grid"] .ob-tile .ob-icon').first().screenshot()).toString('base64');
    expect(await page.evaluate(RED_PIXELS(shot))).toEqual({ sides: true, top: false, bottom: false, middle: true });
  });
}
