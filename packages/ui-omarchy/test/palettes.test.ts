// @vitest-environment happy-dom
import { MemoryStore } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { PALETTES, PALETTE_IDS, ROLES, ROLE_KEYS, THEME_KEYS, defaultPalette, mountBoard, palette, roleColors } from '../src/index';
import { library } from './library';
import { fakeScheme, mount } from './mount';

const root = (): HTMLElement => document.documentElement;
const property = (name: string): string => root().style.getPropertyValue(name);

describe('the bundled palettes', () => {
  it('are the seven Omarchy themes, each with every colour the roles use', () => {
    expect(PALETTES.map((entry) => entry.id)).toEqual([...PALETTE_IDS]);
    expect(PALETTES.map((entry) => entry.name)).toEqual([
      'Tokyo Night',
      'Catppuccin Latte',
      'Gruvbox',
      'Everforest',
      'Nord',
      'Rose Pine',
      'Kanagawa',
    ]);
    for (const entry of PALETTES) {
      expect(Object.keys(entry.colors).sort(), entry.id).toEqual([...THEME_KEYS].sort());
      for (const value of Object.values(entry.colors)) expect(value, entry.id).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(PALETTES.filter((entry) => entry.mode === 'light').map((entry) => entry.id)).toEqual(['catppuccin-latte', 'rose-pine']);
  });

  it('give every role a colours.toml key', () => {
    expect(Object.keys(ROLE_KEYS)).toEqual([...ROLES]);
    expect(roleColors(palette('tokyo-night').colors)).toEqual({
      bg: '#1a1b26',
      surface: '#24283b',
      selection: '#292e42',
      border: '#414868',
      borderBright: '#565f89',
      text: '#a9b1d6',
      textBright: '#c0caf5',
      textDim: '#565f89',
      accent: '#7aa2f7',
      red: '#f7768e',
      yellow: '#e0af68',
      green: '#9ece6a',
    });
  });

  it('start on Tokyo Night for a dark system and Catppuccin Latte for a light one', () => {
    expect(defaultPalette(true).id).toBe('tokyo-night');
    expect(defaultPalette(false).id).toBe('catppuccin-latte');
  });
});

describe('the page colours', () => {
  it('come from Tokyo Night on the root when the system asks for a dark page', async () => {
    await mount(library(), { colorScheme: fakeScheme(true) });
    expect(property('--bg')).toBe('#1a1b26');
    expect(property('--accent')).toBe('#7aa2f7');
    expect(property('--border-bright')).toBe('#565f89');
    expect(property('--text-dim')).toBe('#565f89');
    expect(property('--text-bright')).toBe('#c0caf5');
    expect(property('--selection')).toBe('#292e42');
    expect(root().style.colorScheme).toBe('dark');
    expect(root().dataset['palette']).toBe('tokyo-night');
    expect(root().dataset['mode']).toBe('dark');
  });

  it('come from Catppuccin Latte when it asks for a light page, and follow a change', async () => {
    const scheme = fakeScheme(false);
    const { stop } = await mount(library(), { colorScheme: scheme });
    expect(property('--bg')).toBe('#eff1f5');
    expect(property('--text')).toBe('#4c4f69');
    expect(root().dataset['mode']).toBe('light');
    scheme.set(true);
    expect(property('--bg')).toBe('#1a1b26');
    expect(root().dataset['palette']).toBe('tokyo-night');
    stop();
    expect(scheme.listeners).toBe(0);
    expect(root().hasAttribute('data-palette')).toBe(false);
    expect(root().style.colorScheme).toBe('');
  });

  it("read the system's colour scheme when the host gives none", async () => {
    const original = window.matchMedia;
    const asked: string[] = [];
    window.matchMedia = ((query: string) => {
      asked.push(query);
      return fakeScheme(false) as unknown as MediaQueryList;
    }) as typeof window.matchMedia;
    try {
      const main = document.createElement('main');
      document.body.append(main);
      const stop = await mountBoard(main, new MemoryStore({ initial: library }));
      // the page also asks whether it is ultrawide (second.ts)
      expect([...asked].sort()).toEqual(['(min-width: 2800px)', '(prefers-color-scheme: dark)']);
      expect(property('--bg')).toBe('#eff1f5');
      stop();
    } finally {
      window.matchMedia = original;
    }
  });
});
