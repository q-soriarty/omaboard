import { chromium, expect, test } from '@playwright/test';
import type { BrowserContext, Worker } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The extension's icons: the four files of the manifest, and the toolbar icon the service worker redraws in the
// colours the page reports. The unpacked build is loaded into headless Chromium as a user would load it.
const dist = fileURLToPath(new URL('../packages/host-extension/dist', import.meta.url));

let context: BrowserContext;
let worker: Worker;
let profile: string;

test.beforeAll(async () => {
  profile = mkdtempSync(join(tmpdir(), 'omaboard-icons-'));
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
});

test.afterAll(async () => {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
});

const base = (): string => new URL('.', worker.url()).href;

interface Manifest {
  icons: Record<string, string>;
  action: { default_icon: Record<string, string> };
}

test('the built manifest lists the four icons, and the build holds them', async () => {
  const manifest = (await worker.evaluate('chrome.runtime.getManifest()')) as Manifest;
  expect(manifest.icons).toEqual({ '16': 'icons/16.png', '32': 'icons/32.png', '48': 'icons/48.png', '128': 'icons/128.png' });
  expect(manifest.action.default_icon).toEqual({ '16': 'icons/16.png', '32': 'icons/32.png' });
  for (const [size, path] of Object.entries(manifest.icons)) {
    const png = readFileSync(join(dist, path));
    expect(png.readUInt32BE(16), `${path} width`).toBe(Number(size));
    expect(png.readUInt32BE(20), `${path} height`).toBe(Number(size));
  }
});

/** What `chrome.action.setIcon` was given, as plain numbers, and whether the browser took it. */
interface Redraw {
  sizes: Record<string, { width: number; height: number; rgba: number[] }>;
  taken: boolean | null;
}

/** Records what the worker gives `chrome.action.setIcon`, and passes it on, so the browser still checks it. Starts a new record. */
const RECORD = `(() => {
  if (globalThis.redraws) { globalThis.redraws.length = 0; return; }
  globalThis.redraws = [];
  const set = chrome.action.setIcon.bind(chrome.action);
  chrome.action.setIcon = (details) => {
    const sizes = Object.fromEntries(Object.entries(details.imageData).map(([size, image]) =>
      [size, { width: image.width, height: image.height, rgba: Array.from(image.data) }]));
    const redraw = { sizes, taken: null };
    globalThis.redraws.push(redraw);
    return set(details).then(() => { redraw.taken = true; }, () => { redraw.taken = false; });
  };
})()`;

const pixelAt = (redraw: Redraw, size: string, x: number, y: number): string => {
  const image = redraw.sizes[size];
  if (!image) throw new Error(`no ${size} px icon`);
  const at = (y * image.width + x) * 4;
  return `#${image.rgba
    .slice(at, at + 3)
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}/${String(image.rgba[at + 3])}`;
};

test("the worker redraws the toolbar icon in the page's accent and background, now and when they change", async () => {
  await worker.evaluate(RECORD);
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${base()}board.html`);
  await expect(page.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  const redraws = (): Promise<Redraw[]> => worker.evaluate('globalThis.redraws') as Promise<Redraw[]>;

  // the dark page paints Tokyo Night: accent #7aa2f7 on #1a1b26
  await expect.poll(async () => (await redraws()).length).toBe(1);
  const first = (await redraws())[0] as Redraw;
  expect(Object.keys(first.sizes)).toEqual(['16', '32']);
  expect(pixelAt(first, '16', 0, 0)).toBe('#1a1b26/255');
  expect(pixelAt(first, '16', 3, 3)).toBe('#7aa2f7/255'); // the filled tile
  expect(pixelAt(first, '16', 11, 3)).toBe('#1a1b26/255'); // the middle of an outlined one
  expect(pixelAt(first, '32', 9, 9)).toBe('#7aa2f7/255');
  await expect.poll(async () => ((await redraws())[0] as Redraw).taken).toBe(true);

  // a new accent on the page redraws the icon
  await page.evaluate("document.documentElement.style.setProperty('--accent', '#9ece6a')");
  await expect.poll(async () => (await redraws()).length).toBe(2);
  const second = (await redraws())[1] as Redraw;
  expect(pixelAt(second, '16', 3, 3)).toBe('#9ece6a/255');
  expect(pixelAt(second, '16', 0, 0)).toBe('#1a1b26/255');
  await expect.poll(async () => ((await redraws())[1] as Redraw).taken).toBe(true);

  // what the icons look like: the four files of the manifest, and the toolbar icon in each palette, enlarged
  const shots = (await Promise.all(
    ['16', '32', '48', '128'].map(async (size) => `<figure><img src="data:image/png;base64,${readFileSync(join(dist, `icons/${size}.png`)).toString('base64')}" width="${size}" height="${size}"><figcaption>${size}</figcaption></figure>`),
  )).join('');
  const canvases = ['0', '1'].map((index) => `<figure><canvas id="c${index}" width="32" height="32" style="width:128px;height:128px;image-rendering:pixelated"></canvas><figcaption>toolbar ${String(Number(index) + 1)}</figcaption></figure>`).join('');
  const sheet = await context.newPage();
  await sheet.setContent(`<body style="margin:0;padding:24px;background:#3b3b4f;color:#c0caf5;font:12px monospace"><style>figure{margin:0}</style><div style="display:flex;gap:32px;align-items:end">${shots}${canvases}</div></body>`);
  const pixels = JSON.stringify([first, second].map((redraw) => (redraw.sizes['32'] as { rgba: number[] }).rgba));
  await sheet.evaluate(`${pixels}.forEach((rgba, index) => document.getElementById('c' + index).getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), 32, 32), 0, 0))`);
  await sheet.setViewportSize({ width: 760, height: 190 });
  await sheet.screenshot({ path: 'test-results/screens/extension-icons.png' });
  await sheet.close();
  await page.close();
});

test('a message that is not two #rrggbb colours does not redraw the icon', async () => {
  await worker.evaluate(RECORD);
  const page = await context.newPage();
  await page.goto(`${base()}settings.html`);
  // the settings page reports its own palette once at start
  await expect.poll(() => worker.evaluate('globalThis.redraws.length')).toBe(1);
  await page.evaluate("chrome.runtime.sendMessage({ kind: 'colours', accent: 'red', bg: 'url(https://example.com/x)' })");
  await page.evaluate("chrome.runtime.sendMessage({ kind: 'other' })");
  await page.waitForTimeout(300);
  const after = (await worker.evaluate('globalThis.redraws')) as Redraw[];
  expect(after).toHaveLength(1);
  await page.close();
});
