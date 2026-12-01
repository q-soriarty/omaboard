import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The clock pane and the to-do pane of the Start frame, in the built extension's page. The screenshots go to
// test-results/screens/ for the comparison with the frame's "pane · clock" and "pane · todo" (1920 x 1080).

// the drawing's clock reads Monday 23 November 2026, 14:32, week 48
test.use({ timezoneId: 'Europe/Budapest' });

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.clock.install({ time: new Date('2026-11-23T14:32:00+01:00') });
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

/** A computed style property of the first element the selector finds. */
const style = (page: Page, selector: string, property: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${property}`);

const todoRows = (page: Page) => page.locator('[data-part="todo-list"] .ob-todo-item');
const box = async (page: Page, part: string) => {
  const found = await page.locator(`[data-part="${part}"]`).boundingBox();
  if (!found) throw new Error(`no ${part}`);
  return found;
};

test('draws the clock pane with the time, the date and the ISO week, and no seconds and no weather', async ({ page }) => {
  await open(page);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-side-1920x1080.png' });
  await expect(page.locator('[data-part="clock-time"]')).toHaveText('14:32');
  await expect(page.locator('[data-part="clock-day"]')).toHaveText('monday');
  await expect(page.locator('[data-part="clock-week"]')).toHaveText('week 48');
  await expect(page.locator('[data-part="clock-date"]')).toHaveText('23 november 2026');
  await expect(page.locator('[data-part="clock"]')).toHaveText('mondayweek 4814:3223 november 2026');
});

test('puts the clock and the to-dos in a column of 440 px at the right, as the Start frame does', async ({ page }) => {
  await open(page);
  const [clock, todo, sites] = await Promise.all([box(page, 'clock'), box(page, 'todo'), box(page, 'pane')]);
  // the frame: both panes at x 1470, 440 wide, the clock on the top edge, the sites pane 1450 wide beside them
  expect([clock.x, clock.y, clock.width]).toEqual([1470, 10, 440]);
  expect([todo.x, todo.width]).toEqual([1470, 440]);
  expect(todo.y).toBeGreaterThan(clock.y + clock.height);
  expect([sites.x, sites.width]).toEqual([10, 1450]);
  // the time is the frame's 96 px
  expect(await style(page, '[data-part="clock-time"]', 'fontSize')).toBe('96px');
  // the pane titles are cut into the border, 14 px in, like the sites pane's
  const title = await page.locator('[data-part="clock"] .ob-pane-title').boundingBox();
  expect(title && [title.x - clock.x, title.y - clock.y, title.height]).toEqual([14, -9, 18]);
});

test('stretches the to-do pane to the page bottom margin at 1920 x 1080 and 3440 x 1440, and scrolls a long list inside it', async ({ page }) => {
  for (const [w, h] of [
    [1920, 1080],
    [3440, 1440],
  ] as const) {
    await open(page, w, h);
    const [clock, groups, todo, sites, side] = await Promise.all([
      box(page, 'clock'),
      box(page, 'groups-pane'),
      box(page, 'todo'),
      box(page, 'pane'),
      box(page, 'side'),
    ]);
    const bottom = (b: { y: number; height: number }): number => b.y + b.height;
    // the to-do pane ends where the sites pane and the column end: the page's bottom margin, above the status line
    expect(bottom(todo), `${w} x ${h}`).toBe(bottom(sites));
    expect(bottom(todo), `${w} x ${h}`).toBe(bottom(side));
    const status = await box(page, 'status');
    expect(status.y - bottom(todo), `${w} x ${h}`).toBe(10);
    // the panes in the column are 10 px apart, from the clock down to the to-dos
    expect(todo.y - bottom(groups), `${w} x ${h}`).toBe(10);
    expect(groups.y - bottom(clock), `${w} x ${h}`).toBe(10);
    expect(todo.height, `${w} x ${h}`).toBeGreaterThan(200);
    await page.mouse.move(0, h - 1);
    await page.screenshot({ path: `test-results/screens/omarchy-todo-fill-${w}x${h}.png` });

    // a long list scrolls inside the pane; the pane keeps its size and the new to-do line stays in view
    await page.keyboard.press('t');
    await page.keyboard.press('End');
    for (let i = 1; i <= 30; i += 1) {
      await page.keyboard.press('Enter');
      await page.keyboard.type(`Long list item ${i}`);
      await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Escape');
    await expect(todoRows(page)).toHaveCount(33);
    const grown = await box(page, 'todo');
    expect([grown.y, grown.height], `${w} x ${h}`).toEqual([todo.y, todo.height]);
    const list = await page.locator('[data-part="todo-list"]').evaluate((node) => ({ scroll: node.scrollHeight, client: node.clientHeight }));
    expect(list.scroll, `${w} x ${h}`).toBeGreaterThan(list.client);
    const line = await box(page, 'todo-new');
    expect(bottom(line), `${w} x ${h}`).toBeLessThanOrEqual(bottom(grown));
    await page.screenshot({ path: `test-results/screens/omarchy-todo-long-${w}x${h}.png` });
  }
});

test('shrinks the column and the time with the width, with no horizontal scroll', async ({ page }) => {
  for (const [w, h] of [
    [960, 640],
    [1280, 720],
    [2560, 1440],
  ] as const) {
    await open(page, w, h);
    expect(Number(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')), `${w} x ${h}`).toBeLessThanOrEqual(0);
    const time = await page.locator('[data-part="clock-time"]').evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
    expect(time.scroll, `${w} x ${h}`).toBeLessThanOrEqual(time.client);
  }
  await open(page, 960, 640);
  expect((await box(page, 'clock')).width).toBe(300);
  await open(page, 2560, 1440);
  expect((await box(page, 'clock')).width).toBe(440);
});

test('draws the sample to-dos as the frame has them', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-part="todo"] .ob-pane-title')).toHaveText('to-do1/3');
  await expect(todoRows(page)).toHaveText(['[ ]Client: review the quote', '[ ]Code review: PR #41', '[x]Brand repo v2.3 tag']);
  await expect(page.locator('[data-part="todo-new"]')).toHaveText('+ new to-do');
  // the done one is struck through, its box in the accent
  const done = '[data-part="todo-list"] li[data-done]';
  expect(await style(page, `${done} .ob-todo-text`, 'textDecorationLine')).toBe('line-through');
  expect(await style(page, `${done} .ob-box`, 'color')).toBe('rgb(122, 162, 247)');
});

test('t, then the keys, toggles, adds and removes to-dos in the browser', async ({ page }) => {
  await open(page);
  await page.keyboard.press('t');
  await expect(todoRows(page).first()).toBeFocused();
  await page.screenshot({ path: 'test-results/screens/omarchy-todo-focus-1920x1080.png' });
  // Space and Enter toggle the focused to-do once each
  await page.keyboard.press('Space');
  await expect(todoRows(page).first()).toContainText('[x]');
  await expect(todoRows(page).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(todoRows(page).first()).toContainText('[ ]');
  // End goes to the new to-do line, Enter opens the entry, Enter adds, Escape closes
  await page.keyboard.press('End');
  await expect(page.locator('[data-part="todo-new"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-part="todo-entry"]')).toBeFocused();
  // the entry takes the place of the line
  await expect(page.locator('[data-part="todo-new"]')).toBeHidden();
  await page.keyboard.type('Water the plants');
  await page.keyboard.press('Enter');
  await expect(todoRows(page)).toHaveCount(4);
  await expect(todoRows(page).last()).toHaveText('[ ]Water the plants');
  await expect(page.locator('[data-part="todo"] .ob-pane-title')).toHaveText('to-do1/4');
  await page.screenshot({ path: 'test-results/screens/omarchy-todo-entry-1920x1080.png' });
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-part="todo-new"]')).toBeFocused();
  await expect(page.locator('[data-part="todo-entry"]')).toBeHidden();
  // Delete removes the focused to-do and hands the focus to its neighbour
  await page.keyboard.press('ArrowUp');
  await expect(todoRows(page).last()).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(todoRows(page)).toHaveCount(3);
  await expect(todoRows(page).last()).toBeFocused();
  await expect(page.locator('[data-part="todo-note"]')).toBeHidden();
});

test('leaves the page keys alone while a to-do is typed: the letters switch no view and open no search', async ({ page }) => {
  await open(page);
  const layout = await page.locator('[data-part="grid"]').getAttribute('data-layout');
  await page.keyboard.press('t');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('view fast 1 /');
  await expect(page.locator('[data-part="todo-entry"]')).toHaveValue('view fast 1 /');
  expect(await page.locator('[data-part="grid"]').getAttribute('data-layout')).toBe(layout);
  await expect(page.locator('.ob-launcher')).toBeHidden();
});

test('makes no network request but the page and its own files, however long it runs', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('websocket', (socket) => requests.push(socket.url()));
  await open(page);
  await page.clock.fastForward('01:00:00');
  await page.keyboard.press('t');
  await page.keyboard.press('Space');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('offline');
  await page.keyboard.press('Enter');
  await expect(todoRows(page)).toHaveCount(4);
  await expect(page.locator('[data-part="clock-time"]')).toHaveText('15:32');
  expect(requests.length).toBeGreaterThan(0);
  const origin = new URL(String(test.info().project.use.baseURL)).origin;
  expect(requests.filter((url) => !url.startsWith(`${origin}/`) &&!url.startsWith('data:') && !url.startsWith('blob:'))).toEqual([]);
});

test('moves nothing: the clock does not tick and nothing in the new panes has a transition or an animation', async ({ page }) => {
  await open(page);
  await page.keyboard.press('t');
  const moving = await page.evaluate(`[...document.querySelectorAll('[data-part="clock"], [data-part="clock"] *, [data-part="todo"], [data-part="todo"] *')]
    .filter((node) => {
      const css = getComputedStyle(node);
      const durations = (css.transitionDuration + ',' + css.animationDuration).split(',').map((value) => parseFloat(value));
      return css.animationName !== 'none' || durations.some((value) => value > 0);
    })
    .map((node) => node.tagName)`);
  expect(moving).toEqual([]);
  // thirty seconds later the clock still shows the minute it showed
  await page.clock.fastForward('00:30');
  await expect(page.locator('[data-part="clock-time"]')).toHaveText('14:32');
  await page.clock.fastForward('00:31');
  await expect(page.locator('[data-part="clock-time"]')).toHaveText('14:33');
});
