import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Keyboard first, never keyboard only: the page driven with the mouse alone, in the built extension's page. No test
// here presses a key. The screenshots go to test-results/screens/ to be looked at against the drawing.

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, h - 1);
}

const tiles = (page: Page) => page.locator('[data-part="grid"] .ob-tile');
const names = (page: Page) => page.locator('[data-part="grid"] .ob-tile .ob-name').allTextContents();
const hint = (page: Page, key: string) => page.locator('[data-part="keys"] .ob-hint', { has: page.locator('.ob-key', { hasText: new RegExp(`^${key}$`) }) });
const style = (page: Page, selector: string, property: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector('${selector}')).${property}`);

const YELLOW = 'rgb(224, 175, 104)';
const RED = 'rgb(247, 118, 142)';

test('does a whole edit round with the mouse alone: edit mode, a site, a drag, a deletion in red, undo, done', async ({ page }) => {
  await open(page);
  const before = await names(page);
  const pane = '[data-part="pane"]';

  // enter edit mode with the e hint of the status line
  await hint(page, 'e').click();
  await expect(page.locator('[data-part="page"][data-edit]')).toHaveCount(1);
  expect(await style(page, pane, 'borderTopColor')).toBe(YELLOW);
  await expect(page.locator('[data-part="edit-done"]')).toBeVisible();
  await expect(tiles(page).first().locator('.ob-tile-x')).toBeVisible();
  await page.screenshot({ path: 'test-results/screens/omarchy-mouse-edit-1920x1080.png' });

  // edit a site: a click on its tile opens the window, a click on the button saves
  await tiles(page).nth(1).click();
  const win = page.locator('[data-part="window"]');
  await expect(page.locator('[data-part="window-title"]')).toHaveText('edit site');
  await page.locator('#ob-field-name').fill('claude by mouse');
  await page.locator('[data-part="submit"]').click();
  await expect(win).toHaveCount(0);
  const renamed = [...before];
  renamed[1] = 'claude by mouse';
  expect(await names(page)).toEqual(renamed);

  // drag the first tile onto the third: one move
  await tiles(page).nth(0).dragTo(tiles(page).nth(2));
  const moved = [renamed[1], renamed[2], renamed[0], ...renamed.slice(3)];
  await expect.poll(() => names(page)).toEqual(moved);

  // delete the first tile: the × asks, in red, and the red button deletes
  await tiles(page).nth(0).hover();
  await tiles(page).nth(0).locator('.ob-tile-x').click();
  const asking = page.locator('[data-part="grid"] [data-confirm]');
  await expect(asking.locator('.ob-tile-note')).toHaveText('x again deletes');
  expect(await style(page, '[data-part="grid"] [data-confirm]', 'borderTopColor')).toBe(RED);
  await page.screenshot({ path: 'test-results/screens/omarchy-mouse-delete-1920x1080.png' });
  await asking.locator('.ob-tile-do[data-act="confirm"]').click();
  await expect.poll(() => tiles(page).count()).toBe(before.length - 1);
  expect(await names(page)).toEqual(moved.slice(1));

  // undo with the u hint takes the deletion back, a second one the drag, a third the rename
  await hint(page, 'u').click();
  await expect.poll(() => names(page)).toEqual(moved);
  await hint(page, 'u').click();
  await expect.poll(() => names(page)).toEqual(renamed);
  await hint(page, 'u').click();
  await expect.poll(() => names(page)).toEqual(before);

  // leave edit mode with the esc done marker
  await page.locator('[data-part="edit-done"]').click();
  await expect(page.locator('[data-part="page"][data-edit]')).toHaveCount(0);
  expect(await style(page, pane, 'borderTopColor')).not.toBe(YELLOW);
});

test('moves a site to another group by dragging it onto the group in the groups pane', async ({ page }) => {
  await open(page);
  const rows = page.locator('[data-part="group-list"] .ob-grow');
  const inView = await page.locator('[data-part="pane-title"] .ob-title-name').textContent();
  const others = await rows.evaluateAll((nodes, view) => nodes.map((node, i) => [i, node.querySelector('.ob-grow-name')?.textContent]).filter(([, name]) => name !== view), inView);
  const [target] = others as [number, string][];
  const before = await names(page);
  await hint(page, 'e').click();
  const first = before[0] as string;
  await tiles(page).first().dragTo(rows.nth(target?.[0] ?? 0));
  await expect.poll(() => tiles(page).count()).toBe(before.length - 1);
  // the site is in the other group now: show it with a click, and take the move back with the u hint
  await rows.nth(target?.[0] ?? 0).click();
  await expect(page.locator('[data-part="grid"] .ob-tile .ob-name', { hasText: first }).last()).toBeVisible();
  await hint(page, 'u').click();
  await rows.filter({ hasText: inView ?? '' }).click();
  await expect.poll(() => names(page)).toEqual(before);
});

test('renames, reorders and deletes groups with the mouse in edit mode', async ({ page }) => {
  await open(page);
  const rows = page.locator('[data-part="group-list"] .ob-grow');
  const groups = () => page.locator('[data-part="group-list"] .ob-grow-name').allTextContents();
  const before = await groups();
  await hint(page, 'e').click();
  await expect(rows.first().locator('.ob-grow-tool')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/screens/omarchy-mouse-groups-1920x1080.png' });

  // reorder: the first group dragged onto the second
  await rows.nth(0).dragTo(rows.nth(1));
  await expect.poll(groups).toEqual([before[1], before[0], ...before.slice(2)]);
  await hint(page, 'u').click();
  await expect.poll(groups).toEqual(before);

  // rename
  await rows.nth(0).locator('[data-act="rename"]').click();
  await expect(page.locator('[data-part="window-title"]')).toHaveText('rename group');
  await page.locator('#ob-field-name').fill('renamed');
  await page.locator('[data-part="submit"]').click();
  await expect.poll(groups).toEqual(['renamed', ...before.slice(1)]);

  // delete asks first, in red, and cancel keeps the group
  await rows.nth(0).locator('[data-act="delete"]').click();
  await expect(rows.nth(0)).toHaveAttribute('data-confirm', '');
  await expect(rows.nth(0).locator('.ob-grow-note')).toContainText('x again deletes');
  await page.screenshot({ path: 'test-results/screens/omarchy-mouse-group-delete-1920x1080.png' });
  await rows.nth(0).locator('[data-act="cancel"]').click();
  expect(await groups()).toEqual(['renamed', ...before.slice(1)]);
  await rows.nth(0).locator('[data-act="delete"]').click();
  await rows.nth(0).locator('[data-act="confirm"]').click();
  await expect.poll(groups).toEqual(before.slice(1));
});

test('opens the settings window with the s hint and reads the keys section, which lists the keys of the page', async ({ page }) => {
  await open(page);
  await expect(hint(page, 's')).toContainText('settings');
  await hint(page, 's').click();
  const keys = page.locator('[data-part="settings-keys"]');
  await expect(keys).toBeVisible();
  await expect(keys.locator('.ob-set-section-title')).toHaveText('keys');
  const listed = await keys.locator('.ob-set-key').allTextContents();
  for (const key of ['/', '1-9', 'f', 'e', 'n', 't', 'v', 'u', 'shift u', 'shift r', 's', 'tab']) expect(listed).toContain(key);
  // what the keys do is read next to them
  await expect(keys.locator('.ob-set-key', { hasText: /^shift r$/ }).locator('+ .ob-set-does')).toContainText('restore panel');
  expect(await style(page, '[data-part="settings-keys"] .ob-set-key', 'color')).toBe('rgb(122, 162, 247)');
  // the window's body scrolls: bring the keys section to the top of it, as a mouse wheel does
  await page.locator('[data-part="settings"] .ob-window-body').evaluate((body) => {
    const section = body.querySelector('[data-part="settings-keys"]') as HTMLElement;
    body.scrollTop = section.offsetTop - 30;
  });
  await page.screenshot({ path: 'test-results/screens/omarchy-settings-keys-1920x1080.png' });
  // the window closes with a click on its esc hint
  await page.locator('[data-part="settings"] .ob-window-keys button', { hasText: 'close' }).click();
  await expect(page.locator('[data-part="settings"]')).toHaveCount(0);
});

test('turns the view, restores and adds a to-do with clicks on the hints and the panes', async ({ page }) => {
  await open(page);
  await hint(page, 'v').click();
  await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', 'list');
  await hint(page, 'shift r').click();
  await expect(page.locator('[data-part="restore"]')).toBeVisible();
  await page.locator('[data-part="restore-close"]').click();
  await expect(page.locator('[data-part="restore"]')).toHaveCount(0);
  const todos = page.locator('[data-part="todo-list"] li');
  const count = await todos.count();
  await page.locator('[data-part="todo-new"]').click();
  await page.locator('[data-part="todo-entry"]').fill('by mouse');
  await page.locator('[data-part="todo-send"]').click();
  await expect(todos).toHaveCount(count + 1);
  await hint(page, 'u').click();
  await expect(todos).toHaveCount(count);
});

test('focuses a pane and fills the second pane with the mouse on an ultrawide screen', async ({ page }) => {
  await open(page, 3440, 1440);
  const border = (selector: string): Promise<string> => style(page, selector, 'borderTopColor');
  const accent = await border('[data-part="pane"]');
  const rows = page.locator('[data-part="group-list"] .ob-grow');
  // the ◨ puts a group in the second pane
  await rows.nth(3).locator('[data-act="second"]').click();
  await expect(page.locator('[data-part="pane-second"] .ob-tile').first()).toBeVisible();
  const name = await rows.nth(3).locator('.ob-grow-name').textContent();
  await expect(page.locator('[data-part="pane-title-second"] .ob-title-name')).toHaveText(name ?? '');
  // dragging a group onto the pane does the same
  await rows.nth(1).dragTo(page.locator('[data-part="pane-second"]'));
  await expect(page.locator('[data-part="pane-title-second"] .ob-title-name')).toHaveText((await rows.nth(1).locator('.ob-grow-name').textContent()) ?? '');
  // a click on the second pane's title gives it the focus, and one on the first pane's takes it back
  await page.locator('[data-part="pane-title-second"]').click();
  expect(await border('[data-part="pane-second"]')).toBe(accent);
  expect(await border('[data-part="pane"]')).not.toBe(accent);
  await page.locator('[data-part="pane-title"]').click();
  expect(await border('[data-part="pane"]')).toBe(accent);
  await page.mouse.move(0, 1439);
  await page.screenshot({ path: 'test-results/screens/omarchy-mouse-two-groups-3440x1440.png' });
});
