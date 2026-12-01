// @vitest-environment happy-dom
import { sampleLibrary } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import { SCHEMA } from '@omaboard/store';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startBoard } from '../src/index';
import type { ExtensionApi, StartOptions } from '../src/index';
import { FakeArea } from './area';
import { Raster, pixel } from './raster';

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const part = (root: ParentNode, name: string): HTMLElement => {
  const node = root.querySelector<HTMLElement>(`[data-part="${name}"]`);
  if (!node) throw new Error(`no ${name}`);
  return node;
};

/** A dark system, without the window's media queries. */
const scheme = { matches: true, addEventListener: (): void => undefined, removeEventListener: (): void => undefined };

let stops: (() => void)[] = [];

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  document.body.replaceChildren();
});

async function start(chrome: ExtensionApi | undefined, options: Omit<StartOptions, 'options'> = {}): Promise<HTMLElement> {
  const root = document.createElement('main');
  document.body.append(root);
  stops.push(await startBoard(root, chrome, { ...options, options: { colorScheme: scheme } }));
  return root;
}

const sample = sampleLibrary();
const groupName = (root: HTMLElement): string | null | undefined => part(root, 'pane-title').querySelector('.ob-title-name')?.textContent;

/** The sample library with the group in view in the favicon mode, as the extension keeps it. */
async function faviconArea(): Promise<FakeArea> {
  const area = new FakeArea();
  const library: Library = {
    ...sample,
    groups: sample.groups.map((group) => (group.id === sample.settings.activeGroup ? { ...group, iconMode: 'favicon' } : group)),
  };
  await area.set({ schema: SCHEMA, library });
  return area;
}

describe('startBoard', () => {
  it('starts on the sample library, and keeps the group shown last as a preference, not in the library', async () => {
    const area = new FakeArea();
    const root = await start({ storage: { local: area } });
    expect(groupName(root)).toBe(sample.groups.find((group) => group.id === sample.settings.activeGroup)?.name);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    await flush();
    expect(area.read('prefs')).toEqual({ group: sample.groups[2]?.id });
    // a switch is no change of the library: nothing is written for it
    expect(area.read('library')).toBeUndefined();
    for (const stop of stops.splice(0)) stop();
    const again = await start({ storage: { local: area } });
    expect(groupName(again)).toBe(sample.groups[2]?.name);
  });

  it('keeps the library in the local area', async () => {
    const area = await faviconArea();
    const root = await start({ storage: { local: area } });
    expect(area.read('schema')).toBe(SCHEMA);
    expect((area.read('library') as Library).groups.map((group) => group.name)).toEqual(sample.groups.map((group) => group.name));
    expect(part(root, 'grid').querySelectorAll('.ob-tile').length).toBeGreaterThan(0);
  });

  it('keeps the group in view in the local area, for the codes of the address bar', async () => {
    const area = new FakeArea();
    await start({ storage: { local: area } });
    expect(area.read('group')).toBe(sample.settings.activeGroup);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(area.read('group')).toBe(sample.groups[2]?.id);
  });

  it('goes on when the local area refuses the group in view and the preferences', async () => {
    const area = new FakeArea();
    area.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
    const root = await start({ storage: { local: area } });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    await flush();
    expect(area.read('group')).toBeUndefined();
    expect(area.read('prefs')).toBeUndefined();
    expect(groupName(root)).toBe(sample.groups[2]?.name);
  });

  it('runs on a store in memory outside the extension', async () => {
    const root = await start(undefined);
    expect(part(root, 'group-list').querySelectorAll('.ob-grow')).toHaveLength(sample.groups.length);
    expect(part(root, 'grid').querySelectorAll('.ob-tile').length).toBeGreaterThan(0);
  });

  it('shows the board on the settings page too', async () => {
    const root = await start({ storage: { local: new FakeArea() } }, { settings: true });
    expect(part(root, 'grid').querySelectorAll('.ob-tile').length).toBeGreaterThan(0);
  });

  it("tells the worker the board's accent, background and text colour, which it draws the toolbar icon in, and again when they change", async () => {
    const sent: unknown[] = [];
    await start({
      storage: { local: new FakeArea() },
      runtime: {
        getURL: (path) => path,
        sendMessage: (message) => {
          sent.push(message);
          return Promise.resolve();
        },
      },
    });
    // the dark system of this test paints Tokyo Night
    expect(sent).toEqual([{ kind: 'colours', accent: '#7aa2f7', bg: '#1a1b26', text: '#a9b1d6' }]);
    document.documentElement.style.setProperty('--accent', '#9ece6a');
    await flush();
    expect(sent).toEqual([
      { kind: 'colours', accent: '#7aa2f7', bg: '#1a1b26', text: '#a9b1d6' },
      { kind: 'colours', accent: '#9ece6a', bg: '#1a1b26', text: '#a9b1d6' },
    ]);
    for (const stop of stops.splice(0)) stop();
    document.documentElement.style.setProperty('--accent', '#f7768e');
    await flush();
    expect(sent).toHaveLength(2);
  });

  describe('the tab icon', () => {
    const canvases: { width: number; height: number }[] = [];
    const original = HTMLCanvasElement.prototype.getContext;

    beforeEach(() => {
      document.head.innerHTML = '<link rel="icon" href="data:,">';
      // happy-dom draws nothing: a canvas in memory stands in, whose "PNG" says the colour of the filled tile
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
        canvases.push(this);
        const raster = new Raster(this.width);
        Object.assign(this, { toDataURL: () => `data:image/png;tile,${pixel(raster.data, this.width, 8, 8).colour}` });
        return Object.assign(raster, { canvas: this });
      } as unknown as typeof original;
    });

    afterEach(() => {
      HTMLCanvasElement.prototype.getContext = original;
      canvases.length = 0;
      document.head.replaceChildren();
      document.documentElement.removeAttribute('style');
    });

    const href = (): string | null | undefined => document.querySelector('link[rel~="icon"]')?.getAttribute('href');

    it("draws the board page's icon in its colours with no worker to tell, and again only when they change", async () => {
      await start({ storage: { local: new FakeArea() } });
      expect(href()).toBe('data:image/png;tile,#7aa2f7');
      expect(canvases).toHaveLength(1);
      expect(canvases[0]?.width).toBe(32);
      document.documentElement.style.setProperty('--accent', '#9ece6a');
      await flush();
      expect(href()).toBe('data:image/png;tile,#9ece6a');
      document.documentElement.dataset['mode'] = 'dark';
      await flush();
      expect(canvases).toHaveLength(2);
    });

    it('draws it in the same moment as the message to the worker', async () => {
      const sent: unknown[] = [];
      await start({
        storage: { local: new FakeArea() },
        runtime: {
          getURL: (path) => path,
          sendMessage: (message) => {
            sent.push(message);
            return Promise.resolve();
          },
        },
      });
      expect(sent).toHaveLength(1);
      expect(href()).toBe('data:image/png;tile,#7aa2f7');
    });

    it('leaves the settings page its static icon', async () => {
      await start({ storage: { local: new FakeArea() } }, { settings: true });
      expect(href()).toBe('data:,');
      expect(canvases).toEqual([]);
    });
  });

  it('asks the native theme host for the Omarchy theme, paints what it answers and tells the worker its colours', async () => {
    const asked: [string, object][] = [];
    const sent: { accent?: string; bg?: string; text?: string }[] = [];
    await start({
      storage: { local: new FakeArea() },
      runtime: {
        getURL: (path) => path,
        sendMessage: (message) => {
          sent.push(message);
          return Promise.resolve();
        },
        sendNativeMessage: (host, message) => {
          asked.push([host, message]);
          return Promise.resolve({
            type: 'theme',
            name: 'paper',
            mode: 'light',
            font: null,
            colors: { background: '#faf4ed', foreground: '#575279', accent: '#56949f' },
          });
        },
      },
    });
    await flush();
    expect(asked).toEqual([['com.omaboard.theme', { type: 'theme' }]]);
    expect(document.documentElement.dataset['palette']).toBe('omarchy');
    expect(sent.at(-1)).toMatchObject({ accent: '#56949f', bg: '#faf4ed', text: '#575279' });
  });

  it('keeps the bundled palette when the native theme host is not installed', async () => {
    await start({
      storage: { local: new FakeArea() },
      runtime: { getURL: (path) => path, sendNativeMessage: () => Promise.reject(new Error('Specified native messaging host not found.')) },
    });
    await flush();
    expect(document.documentElement.dataset['palette']).toBe('tokyo-night');
  });

  it('opens a tab behind this one through the tabs API', async () => {
    const created: unknown[] = [];
    const root = await start({
      storage: { local: new FakeArea() },
      tabs: {
        create: (properties) => {
          created.push(properties);
          return Promise.resolve();
        },
      },
    });
    expect(root.isConnected).toBe(true);
    press(document, '3');
    press(document, 'f');
    press(document, 'A', { shiftKey: true });
    expect(created).toEqual([{ url: sample.groups[2]?.sites[0]?.url, active: false }]);
  });

  it("shows the browser's stored favicons in the favicon mode once the permission is given", async () => {
    const area = await faviconArea();
    const asked: unknown[] = [];
    const chrome: ExtensionApi = {
      storage: { local: area },
      runtime: { getURL: (path) => `chrome-extension://abc/${path}` },
      permissions: {
        request: (permissions) => {
          asked.push(permissions);
          return Promise.resolve(true);
        },
        contains: () => Promise.resolve(true),
      },
    };
    // the browser has the favicon of github.com only; every other page gets the default globe
    const pixels = (url: string): Promise<Uint8ClampedArray> =>
      Promise.resolve(new Uint8ClampedArray(url.includes('github.com') ? [9, 9, 9, 255] : [1, 2, 3, 255]));
    const root = await start(chrome, { pixels });
    await flush();
    const images = [...part(root, 'grid').querySelectorAll('.ob-icon img')].map((img) => img.getAttribute('src'));
    expect(images).toEqual(['chrome-extension://abc/_favicon/?pageUrl=https%3A%2F%2Fgithub.com&size=64']);
    // showing what the browser already has asks for nothing
    expect(asked).toEqual([]);
  });

  it('shows no favicon without the permission', async () => {
    const chrome: ExtensionApi = {
      storage: { local: await faviconArea() },
      runtime: { getURL: (path) => `chrome-extension://abc/${path}` },
      permissions: { request: () => Promise.resolve(false), contains: () => Promise.resolve(false) },
    };
    const root = await start(chrome, { pixels: () => Promise.resolve(new Uint8ClampedArray([9, 9, 9, 255])) });
    await flush();
    expect(part(root, 'grid').querySelector('.ob-icon img')).toBeNull();
  });

  it("reads the favicons through the page's own images when it is given no reader", async () => {
    const chrome: ExtensionApi = {
      storage: { local: await faviconArea() },
      runtime: { getURL: (path) => `chrome-extension://abc/${path}` },
      permissions: { request: () => Promise.resolve(true), contains: () => Promise.resolve(true) },
    };
    const root = await start(chrome);
    await flush();
    // this document draws no image, so no favicon can be read and every tile keeps its icon
    expect(part(root, 'grid').querySelector('.ob-icon img')).toBeNull();
    expect(part(root, 'grid').querySelectorAll('.ob-icon').length).toBeGreaterThan(0);
  });

  it('offers no favicons outside the extension', async () => {
    const root = await start({ storage: { local: await faviconArea() }, permissions: { request: () => Promise.resolve(true), contains: () => Promise.resolve(true) } });
    await flush();
    expect(part(root, 'grid').querySelector('.ob-icon img')).toBeNull();
  });
});

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
}
