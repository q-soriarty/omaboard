// @vitest-environment happy-dom
import { MemoryStore } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { memoryPrefs, palette, readPrefs, themeFromReport } from '../src/index';
import type { PagePrefs, ThemeHost } from '../src/index';
import { applyFont, normaliseHex } from '../src/theme';
import { library } from './library';
import { click, flush, mount, part, press } from './mount';

// The Omarchy theme a host reports: painted on load and when the page is shown again, with the bundled palette as
// the fallback, and said in the settings window.

const TOKYO = {
  type: 'theme',
  name: 'night-owl',
  mode: 'dark',
  font: 'JetBrainsMono Nerd Font',
  colors: {
    background: '#011627',
    lighter_background: '#0b2942',
    selection: '#1d3b53',
    muted: '#5f7e97',
    dark_foreground: '#637777',
    foreground: '#d6deeb',
    bright_foreground: '#ffffff',
    accent: '#82aaff',
    red: '#ef5350',
    yellow: '#addb67',
    green: '#22da6e',
  },
};

/** A host the test answers by hand: each `ask` waits for `answer` or `fail`. */
function fakeHost(): ThemeHost & {
  asked: number;
  answer(report: unknown, which?: number): void;
  fail(message: string, which?: number): void;
} {
  const pending: { resolve(value: unknown): void; reject(error: unknown): void }[] = [];
  const host = {
    asked: 0,
    ask: () => {
      host.asked += 1;
      return new Promise<unknown>((resolve, reject) => pending.push({ resolve, reject }));
    },
    answer: (report: unknown, which = pending.length - 1) => pending[which]?.resolve(report),
    fail: (message: string, which = pending.length - 1) => pending[which]?.reject(new Error(message)),
  };
  return host;
}

const root = (): HTMLElement => document.documentElement;
const property = (name: string): string => root().style.getPropertyValue(name);
const win = (main: HTMLElement): HTMLElement => part(main, 'settings');
const hostLine = (main: HTMLElement): string => part(win(main), 'settings-native-host').textContent ?? '';
const helps = (main: HTMLElement): string[] => [...win(main).querySelectorAll('.ob-set-help')].map((node) => node.textContent ?? '');

describe('themeFromReport', () => {
  it('takes the theme name, its colours, its mode and its font', () => {
    const theme = themeFromReport(TOKYO);
    expect(theme).toMatchObject({ id: 'omarchy', name: 'night-owl', mode: 'dark', font: 'JetBrainsMono Nerd Font' });
    expect(theme?.colors.accent).toBe('#82aaff');
    expect(theme?.colors.bright_foreground).toBe('#ffffff');
  });

  it('writes every colour as lower case #rrggbb: short hex is doubled and an alpha is dropped', () => {
    expect(normaliseHex('#ABC')).toBe('#aabbcc');
    expect(normaliseHex('#11223344')).toBe('#112233');
    expect(normaliseHex('#A9B1D6')).toBe('#a9b1d6');
    for (const bad of ['red', '#12', '#12345', '#ggg', 7, null, 'rgba(1,2,3,4)']) expect(normaliseHex(bad), String(bad)).toBeUndefined();
  });

  it('fills a colour the theme lacks from the bundled palette of its mode', () => {
    const rest: Record<string, string> = { ...TOKYO.colors };
    Reflect.deleteProperty(rest, 'lighter_background');
    Reflect.deleteProperty(rest, 'muted');
    const theme = themeFromReport({ ...TOKYO, colors: { ...rest, red: 'nonsense' } });
    expect(theme?.colors.lighter_background).toBe(palette('tokyo-night').colors.lighter_background);
    expect(theme?.colors.red).toBe(palette('tokyo-night').colors.red);
    const light = themeFromReport({ ...TOKYO, mode: 'light', colors: { background: '#fff', foreground: '#000', accent: '#00f' } });
    expect(light?.mode).toBe('light');
    expect(light?.colors.red).toBe(palette('catppuccin-latte').colors.red);
  });

  it('works out the mode from the background when the host names none, or names a wrong one', () => {
    const colors = { background: '#fafafa', foreground: '#222222', accent: '#0000ff' };
    expect(themeFromReport({ name: 'x', colors })?.mode).toBe('light');
    expect(themeFromReport({ name: 'x', mode: 'sepia', colors })?.mode).toBe('light');
    expect(themeFromReport({ name: 'x', colors: { ...colors, background: '#101010' } })?.mode).toBe('dark');
  });

  it('refuses an answer without the three colours it needs, and anything that is not an object', () => {
    for (const report of [
      undefined,
      null,
      'theme',
      {},
      { colors: null },
      { colors: { background: '#000000', foreground: '#ffffff' } },
      { colors: { background: 'black', foreground: '#ffffff', accent: '#00f' } },
    ]) {
      expect(themeFromReport(report), JSON.stringify(report)).toBeUndefined();
    }
  });

  it('names an unnamed theme omarchy and keeps only a plain font name', () => {
    expect(themeFromReport({ ...TOKYO, name: '  ' })?.name).toBe('omarchy');
    expect(themeFromReport({ ...TOKYO, name: 4 })?.name).toBe('omarchy');
    expect(themeFromReport({ ...TOKYO, font: null })?.font).toBeNull();
    expect(themeFromReport({ ...TOKYO, font: '' })?.font).toBeNull();
    expect(themeFromReport({ ...TOKYO, font: 7 })?.font).toBeNull();
    expect(themeFromReport({ ...TOKYO, font: 'Bad\nFont' })?.font).toBeNull();
    expect(themeFromReport({ ...TOKYO, font: 'x'.repeat(201) })?.font).toBeNull();
    expect(themeFromReport({ ...TOKYO, font: '  Iosevka  ' })?.font).toBe('Iosevka');
  });
});

describe('applyFont', () => {
  it('names the installed family with local(), regular and bold, and puts it first in --font; null takes it away', () => {
    applyFont(document, 'JetBrainsMono Nerd Font');
    const css = document.head.querySelector('style[data-part="theme-font"]')?.textContent ?? '';
    expect(css).toContain('src: local("JetBrainsMono Nerd Font"), local("JetBrainsMono Nerd Font Regular")');
    expect(css).toContain('font-weight: 700; src: local("JetBrainsMono Nerd Font Bold")');
    expect(property('--font')).toBe('"omaboard-theme", "JetBrainsMono Nerd Font", "JetBrains Mono"');
    applyFont(document, 'Iosevka');
    expect(document.head.querySelectorAll('style[data-part="theme-font"]')).toHaveLength(1);
    expect(property('--font')).toContain('"Iosevka"');
    applyFont(document, null);
    expect(document.head.querySelector('style[data-part="theme-font"]')).toBeNull();
    expect(property('--font')).toBe('');
  });

  it('escapes a quote or a backslash in the family name, so the name cannot leave its string', () => {
    applyFont(document, 'A"); } body { display: none } /*\\');
    const css = document.head.querySelector('style[data-part="theme-font"]')?.textContent ?? '';
    expect(css).toContain('local("A\\"); } body { display: none } /*\\\\")');
    applyFont(document, null);
  });
});

describe('the page and its theme host', () => {
  it('paints the bundled palette at once, the theme as soon as the host answers, and the theme font with it', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    expect(host.asked).toBe(1);
    expect(root().dataset['palette']).toBe('tokyo-night');
    host.answer(TOKYO);
    await flush();
    expect(root().dataset['palette']).toBe('omarchy');
    expect(root().dataset['mode']).toBe('dark');
    expect(root().style.colorScheme).toBe('dark');
    expect(property('--bg')).toBe('#011627');
    expect(property('--accent')).toBe('#82aaff');
    expect(property('--surface')).toBe('#0b2942');
    expect(property('--font')).toBe('"omaboard-theme", "JetBrainsMono Nerd Font", "JetBrains Mono"');
  });

  it('asks again whenever the page is shown, and paints the new theme without a reload', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    host.answer(TOKYO);
    await flush();
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(host.asked).toBe(2);
    // a theme in use stays painted while the question is out
    expect(property('--bg')).toBe('#011627');
    host.answer({ ...TOKYO, name: 'paper', mode: 'light', font: null, colors: { ...TOKYO.colors, background: '#faf4ed', foreground: '#575279' } });
    await flush();
    expect(property('--bg')).toBe('#faf4ed');
    expect(root().dataset['mode']).toBe('light');
    expect(property('--font')).toBe('');
  });

  it('does not ask when the page is hidden', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
    }
    expect(host.asked).toBe(1);
  });

  it('keeps the bundled palette when the host does not answer, and falls back when a later answer fails', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    host.fail('Specified native messaging host not found.');
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
    expect(property('--font')).toBe('');
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    host.answer(TOKYO);
    await flush();
    expect(root().dataset['palette']).toBe('omarchy');
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    host.fail('Native host has exited.');
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
  });

  it('keeps the bundled palette when the host answers with no usable theme', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    host.answer({ type: 'theme', name: 'broken', colors: {} });
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
  });

  it('drops an answer to an older question than the last', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    host.answer(TOKYO, 1);
    await flush();
    host.answer({ ...TOKYO, colors: { ...TOKYO.colors, background: '#000001' } }, 0);
    host.fail('too late', 0);
    await flush();
    expect(property('--bg')).toBe('#011627');
  });

  it('survives a host that throws at once', async () => {
    await mount(library(), {
      theme: {
        ask: () => {
          throw new Error('chrome is gone');
        },
      },
    });
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
  });

  it('does not ask while the preference keeps a bundled palette, and asks when omarchy is chosen', async () => {
    const host = fakeHost();
    const { main } = await mount(library(), { theme: host, prefs: memoryPrefs({ palette: 'nord' }) });
    expect(host.asked).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(host.asked).toBe(0);
    expect(root().dataset['palette']).toBe('nord');
    press('s');
    click(win(main).querySelector('[data-field="palette"] [data-value="omarchy"]'));
    await flush();
    expect(host.asked).toBe(1);
    host.answer(TOKYO);
    await flush();
    expect(root().dataset['palette']).toBe('omarchy');
    // and a bundled palette chosen again takes the theme and its font away
    click(win(main).querySelector('[data-field="palette"] [data-value="gruvbox"]'));
    expect(root().dataset['palette']).toBe('gruvbox');
    expect(property('--font')).toBe('');
  });

  it('puts the colours and the font away when the page stops, and stops listening', async () => {
    const host = fakeHost();
    const { stop } = await mount(library(), { theme: host });
    host.answer(TOKYO);
    await flush();
    stop();
    expect(root().dataset['palette']).toBeUndefined();
    expect(document.head.querySelector('style[data-part="theme-font"]')).toBeNull();
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(host.asked).toBe(1);
  });

  it('is no part of the library: no snapshot, nothing in the store', async () => {
    const host = fakeHost();
    const { store } = await mount(library(), { theme: host });
    const before = (await store.load()).history.snapshots.length;
    host.answer(TOKYO);
    await flush();
    const state = await (store as MemoryStore).load();
    expect(state.history.snapshots).toHaveLength(before);
    expect(JSON.stringify(state)).not.toContain('night-owl');
  });
});

/** What the page keeps of TOKYO between loads. */
const KEPT = { name: 'night-owl', mode: 'dark' as const, font: 'JetBrainsMono Nerd Font', colors: TOKYO.colors };

describe('the last theme, kept page-locally', () => {
  it('is painted before the host answers, with its font, when omarchy is chosen; the answer replaces it', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host, prefs: memoryPrefs({ theme: KEPT }) });
    // the host has not answered, and the page is already in the theme of the last load
    expect(host.asked).toBe(1);
    expect(root().dataset['palette']).toBe('omarchy');
    expect(property('--bg')).toBe('#011627');
    expect(property('--accent')).toBe('#82aaff');
    expect(property('--font')).toBe('"omaboard-theme", "JetBrainsMono Nerd Font", "JetBrains Mono"');
    host.answer({ ...TOKYO, name: 'newer', colors: { ...TOKYO.colors, background: '#102030' } });
    await flush();
    expect(property('--bg')).toBe('#102030');
  });

  it('keeps every answer of the host, as the theme the page uses, and only when it changed', async () => {
    const host = fakeHost();
    const writes: unknown[] = [];
    const prefs = memoryPrefs({}, (values) => writes.push(values.theme));
    await mount(library(), { theme: host, prefs });
    expect(prefs.get('theme')).toBeUndefined();
    host.answer({ ...TOKYO, colors: { ...TOKYO.colors, accent: '#abc' }, extra: 'not kept' });
    await flush();
    expect(prefs.get('theme')).toEqual({ ...KEPT, colors: { ...TOKYO.colors, accent: '#aabbcc' } });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    host.answer({ ...TOKYO, colors: { ...TOKYO.colors, accent: '#abc' } });
    await flush();
    expect(writes).toHaveLength(1);
  });

  it('falls back to the bundled palette, as it does without a kept theme, when the host fails, and forgets the theme', async () => {
    const host = fakeHost();
    const prefs = memoryPrefs({ theme: KEPT });
    await mount(library(), { theme: host, prefs });
    expect(root().dataset['palette']).toBe('omarchy');
    host.fail('Specified native messaging host not found.');
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
    expect(property('--font')).toBe('');
    expect(prefs.get('theme')).toBeNull();
    // and the host answering with no usable theme does the same
    const other = fakeHost();
    const second = memoryPrefs({ theme: KEPT });
    await mount(library(), { theme: other, prefs: second });
    other.answer({ type: 'theme', name: 'broken', colors: {} });
    await flush();
    expect(root().dataset['palette']).toBe('tokyo-night');
    expect(second.get('theme')).toBeNull();
  });

  it('is not painted while a bundled palette is chosen, or when the page has no host', async () => {
    const host = fakeHost();
    await mount(library(), { theme: host, prefs: memoryPrefs({ palette: 'nord', theme: KEPT }) });
    expect(root().dataset['palette']).toBe('nord');
    expect(host.asked).toBe(0);
    await mount(library(), { prefs: memoryPrefs({ theme: KEPT }) });
    expect(root().dataset['palette']).toBe('tokyo-night');
    expect(property('--font')).toBe('');
  });

  it('is checked as strictly as a host answer: a damaged one is no theme and the bundled palette shows', async () => {
    const damaged: unknown[] = [
      { ...KEPT, colors: { ...KEPT.colors, accent: 'blue' } },
      { ...KEPT, colors: { ...KEPT.colors, background: undefined } },
      { ...KEPT, colors: {} },
      { ...KEPT, colors: 'dark' },
      'night-owl',
      42,
    ];
    for (const theme of damaged) {
      expect(readPrefs({ theme })).toEqual({});
      // even a prefs seam that does not check what it holds cannot make the page paint it
      const host = fakeHost();
      const raw: PagePrefs = { get: ((name: string) => (name === 'theme' ? theme : undefined)) as PagePrefs['get'], set: () => undefined };
      await mount(library(), { theme: host, prefs: raw });
      expect(root().dataset['palette']).toBe('tokyo-night');
    }
    expect(readPrefs({ theme: { ...KEPT, extra: 'x', mode: 'sepia', colors: { ...KEPT.colors, accent: '#ABC' } } })).toEqual({
      theme: { ...KEPT, colors: { ...KEPT.colors, accent: '#aabbcc' } },
    });
  });

  it('is not in the library, a snapshot or an export: nothing but the preference holds it', async () => {
    const host = fakeHost();
    const saved: string[] = [];
    const prefs = memoryPrefs();
    const { main, store } = await mount(library(), { theme: host, prefs, save: (_name, text) => saved.push(text) });
    const before = (await store.load()).history.snapshots.length;
    host.answer(TOKYO);
    await flush();
    expect(prefs.get('theme')?.name).toBe('night-owl');
    press('s');
    click(win(main).querySelector('[data-focus="button:export"]'));
    await flush();
    const state = await store.load();
    expect(state.history.snapshots).toHaveLength(before);
    expect(JSON.stringify(state)).not.toContain('night-owl');
    expect(saved).toHaveLength(1);
    expect(saved[0]).not.toContain('night-owl');
    expect(saved[0]).not.toContain('#011627');
  });
});

describe('the theme host in the settings window', () => {
  it('says it is asking, then that the host answered and with which theme, painting the theme in the swatches', async () => {
    const host = fakeHost();
    const { main } = await mount(library(), { theme: host });
    press('s');
    expect(hostLine(main)).toBe('theme hostasking …');
    expect(win(main).querySelectorAll('button[aria-disabled], [data-part="settings-native-host"] button')).toHaveLength(0);
    host.answer(TOKYO);
    await flush();
    expect(hostLine(main)).toBe('theme hostanswered · night-owl');
    expect(part(win(main), 'settings-native-host').querySelector('[role="status"]')?.getAttribute('data-state')).toBe('connected');
    expect(part(win(main), 'settings-appearance').textContent).toContain('night-owl · dark');
    expect(helps(main).join(' ')).toContain('colours and font follow the Omarchy theme');
  });

  it('says the host is not answering, with the reason as text, and that the bundled palette is painted', async () => {
    const host = fakeHost();
    const { main } = await mount(library(), { theme: host });
    press('s');
    host.fail('Specified native messaging host not found.');
    await flush();
    expect(hostLine(main)).toBe('theme hostnot answering');
    expect(part(win(main), 'settings-native-host').querySelector('[role="status"]')?.getAttribute('data-state')).toBe('absent');
    expect(helps(main)).toContain('Specified native messaging host not found.');
    expect(part(win(main), 'settings-appearance').textContent).toContain('tokyo night · dark');
  });

  it('gives a reason for a host that rejected with nothing to say and for a theme it could not use', async () => {
    const host = fakeHost();
    const { main } = await mount(library(), { theme: host });
    press('s');
    host.fail('');
    await flush();
    expect(helps(main)).toContain('no answer');
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    host.answer({ colors: {} });
    await flush();
    expect(helps(main)).toContain('the host answered without the colours of a theme');
  });

  it('says the host is not asked while a bundled palette is chosen', async () => {
    const { main } = await mount(library(), { theme: fakeHost(), prefs: memoryPrefs({ palette: 'nord' }) });
    press('s');
    expect(hostLine(main)).toBe('theme hostnot asked');
    expect(part(win(main), 'settings-native-host').querySelector('[role="status"]')?.getAttribute('data-state')).toBe('idle');
  });
});
