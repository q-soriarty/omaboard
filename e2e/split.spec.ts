import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The split view, forced on or off at any width, and what moves between the two panes: a site by the mouse (a drag)
// or by the keys (m, tab), a group by a drag or a shift-click. The screenshots go to test-results/screens/.

async function open(page: Page, w: number, h: number): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, h - 1);
}

const first = (page: Page) => page.locator('[data-part="pane"]');
const second = (page: Page) => page.locator('[data-part="pane-second"]');
const firstNames = (page: Page) => page.locator('[data-part="grid"] .ob-tile .ob-name').allTextContents();
const secondNames = (page: Page) => page.locator('[data-part="grid-second"] .ob-tile .ob-name').allTextContents();
const firstTitle = (page: Page) => page.locator('[data-part="pane-title"] .ob-title-name');
const secondTitle = (page: Page) => page.locator('[data-part="pane-title-second"] .ob-title-name');
const rows = (page: Page) => page.locator('[data-part="group-list"] .ob-grow');
const rowName = (page: Page, index: number) => rows(page).nth(index).locator('.ob-grow-name').textContent();
const hint = (page: Page, key: string) =>
  page.locator('[data-part="keys"] .ob-hint', { has: page.locator('.ob-key', { hasText: new RegExp(`^${key}$`) }) });
const style = (page: Page, selector: string, property: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector('${selector}')).${property}`);

const ACCENT = 'rgb(122, 162, 247)';

/** A page at 1920 x 1080 with the split forced on and a group other than the one in view in the second pane. */
async function forced(page: Page): Promise<{ inView: string; other: string }> {
  await open(page, 1920, 1080);
  await expect(second(page)).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(second(page)).toBeVisible();
  const inView = (await firstTitle(page).textContent()) ?? '';
  // the second pane takes the first group that is not in view
  const index = (await rowName(page, 0)) === inView ? 1 : 0;
  await rows(page).nth(index).click({ modifiers: ['Shift'] });
  const other = (await rowName(page, index)) ?? '';
  await expect(secondTitle(page)).toHaveText(other);
  return { inView, other };
}

test('at 1920 x 1080 split on draws two panes, and a tile dragged from pane 1 ends in the group of pane 2, and u takes it back', async ({ page }) => {
  const { inView, other } = await forced(page);
  await expect(page.locator('[data-part="keys"]')).toContainText('split on');
  await expect(page.locator('[data-part="page"]')).toHaveAttribute('data-second', '');
  const [a, b] = await Promise.all([first(page).boundingBox(), second(page).boundingBox()]);
  expect(a && b && Math.abs(a.width - b.width) <= 1).toBe(true);
  expect(a && b && a.x + a.width <= b.x).toBe(true);
  expect(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(0);
  // a pane of many sites scrolls: its tiles keep their height, their text never runs into the next row
  const tall = await page.locator('[data-part="grid"] .ob-tile').nth(6).boundingBox();
  expect(tall && tall.height).toBeGreaterThanOrEqual(100);
  await page.screenshot({ path: 'test-results/screens/omarchy-split-on-1920x1080.png' });

  const before = await firstNames(page);
  const beforeSecond = await secondNames(page);
  await hint(page, 'e').click();
  await expect(page.locator('[data-part="page"][data-edit]')).toHaveCount(1);
  const moved = before[0] as string;
  await page.locator('[data-part="grid"] .ob-tile').first().dragTo(second(page).locator('.ob-tile').nth(1));
  await expect.poll(() => firstNames(page)).toEqual(before.slice(1));
  const expected = [...beforeSecond];
  expected.splice(1, 0, moved);
  expect(await secondNames(page)).toEqual(expected);
  await expect(secondTitle(page)).toHaveText(other);
  await expect(firstTitle(page)).toHaveText(inView);
  await page.screenshot({ path: 'test-results/screens/omarchy-split-drag-1920x1080.png' });

  await page.keyboard.press('u');
  await expect.poll(() => firstNames(page)).toEqual(before);
  expect(await secondNames(page)).toEqual(beforeSecond);
});

test('a tile dragged from pane 2 to pane 1 ends in the group of pane 1, on a tile or on the free space', async ({ page }) => {
  await forced(page);
  const before = await firstNames(page);
  const beforeSecond = await secondNames(page);
  await hint(page, 'e').click();
  await second(page).locator('.ob-tile').first().dragTo(page.locator('[data-part="grid"] .ob-tile').nth(2));
  const moved = beforeSecond[0] as string;
  const expected = [...before];
  expected.splice(2, 0, moved);
  await expect.poll(() => firstNames(page)).toEqual(expected);
  expect(await secondNames(page)).toEqual(beforeSecond.slice(1));
  await page.keyboard.press('u');
  await expect.poll(() => firstNames(page)).toEqual(before);
  // the free space of the pane: the end of its group
  await second(page).locator('.ob-tile').first().dragTo(first(page), { targetPosition: { x: 40, y: 6 } });
  await expect.poll(() => firstNames(page)).toEqual([...before, moved]);
});

test('m and tab send the cursor\'s site to the group of the other pane, and u takes it back', async ({ page }) => {
  await forced(page);
  const before = await firstNames(page);
  const beforeSecond = await secondNames(page);
  await page.keyboard.press('e');
  await page.keyboard.press('m');
  await expect(page.locator('[data-part="keys"]')).toContainText('other pane');
  await page.keyboard.press('Tab');
  await expect.poll(() => secondNames(page)).toEqual([...beforeSecond, before[0] as string]);
  expect(await firstNames(page)).toEqual(before.slice(1));
  await page.keyboard.press('u');
  await expect.poll(() => firstNames(page)).toEqual(before);
});

test('a group dragged from the groups pane shows in either pane, and a shift-click shows it in the second', async ({ page }) => {
  const { inView, other } = await forced(page);
  const names = await rows(page).locator('.ob-grow-name').allTextContents();
  const third = names.find((name) => name !== inView && name !== other) as string;
  const at = names.indexOf(third);
  // onto pane 1
  await rows(page).nth(at).dragTo(first(page), { targetPosition: { x: 60, y: 8 } });
  await expect(firstTitle(page)).toHaveText(third);
  await expect(secondTitle(page)).toHaveText(other);
  // onto pane 2
  const back = names.indexOf(inView);
  await rows(page).nth(back).dragTo(second(page), { targetPosition: { x: 60, y: 8 } });
  await expect(secondTitle(page)).toHaveText(inView);
  await expect(firstTitle(page)).toHaveText(third);
  // a shift-click shows the group in the second pane, a plain click in the first
  await rows(page).nth(names.indexOf(other)).click({ modifiers: ['Shift'] });
  await expect(secondTitle(page)).toHaveText(other);
  await expect(firstTitle(page)).toHaveText(third);
  await rows(page).nth(names.indexOf(inView)).click();
  await expect(firstTitle(page)).toHaveText(inView);
  await expect(secondTitle(page)).toHaveText(other);
});

test('draws the same accent outline on the pane a group is dragged over, either one', async ({ page }) => {
  await forced(page);
  const row = rows(page).first();
  const box = await row.boundingBox();
  const to = async (pane: string): Promise<void> => {
    const target = await page.locator(pane).boundingBox();
    if (!box || !target) throw new Error('no box');
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 40, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(target.x + target.width / 2, target.y + 100, { steps: 8 });
    await page.mouse.move(target.x + target.width / 2 + 4, target.y + 104, { steps: 2 });
  };
  await to('[data-part="pane"]');
  await expect(first(page)).toHaveAttribute('data-drop', '');
  expect(await style(page, '[data-part="pane"]', 'borderTopColor')).toBe(ACCENT);
  await page.screenshot({ path: 'test-results/screens/omarchy-split-group-over-pane1-1920x1080.png' });
  await page.mouse.up();
  await to('[data-part="pane-second"]');
  await expect(second(page)).toHaveAttribute('data-drop', '');
  expect(await style(page, '[data-part="pane-second"]', 'borderTopColor')).toBe(ACCENT);
  await page.mouse.up();
});

test('p goes round auto, on, off: at 3440 x 1440 split off shows one pane', async ({ page }) => {
  await open(page, 3440, 1440);
  await expect(second(page)).toBeVisible();
  await expect(page.locator('[data-part="keys"]')).toContainText('split auto');
  await page.keyboard.press('p');
  await expect(page.locator('[data-part="keys"]')).toContainText('split on');
  await expect(second(page)).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.locator('[data-part="keys"]')).toContainText('split off');
  await expect(second(page)).toHaveCount(0);
  await expect(page.locator('[data-part="page"]')).not.toHaveAttribute('data-second', '');
  const [only, side] = await Promise.all([first(page).boundingBox(), page.locator('[data-part="side"]').boundingBox()]);
  expect(only && side && only.x + only.width < side.x).toBe(true);
  await page.screenshot({ path: 'test-results/screens/omarchy-split-off-3440x1440.png' });
  // shift and a number key, and tab, have nothing to do with one pane
  await page.keyboard.press('Shift+Digit2');
  await expect(second(page)).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(page.locator('[data-part="keys"]')).toContainText('split auto');
  await expect(second(page)).toBeVisible();
});

test('the split control of the settings window under view, and the p hint, do the same with the mouse', async ({ page }) => {
  await open(page, 1920, 1080);
  await hint(page, 's').click();
  const control = page.locator('[data-part="settings-view"] [data-field="split"]');
  await expect(control.locator('[aria-checked="true"]')).toHaveText('auto');
  await control.locator('[data-value="on"]').click();
  await expect(second(page)).toBeVisible();
  await page.screenshot({ path: 'test-results/screens/omarchy-split-settings-1920x1080.png' });
  await control.locator('[data-value="off"]').click();
  await expect(second(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await hint(page, 'p').click();
  await expect(second(page)).toHaveCount(0);
  await hint(page, 'p').click();
  await expect(second(page)).toBeVisible();
});
