import { describe, expect, it } from 'vitest';
import { storedPrefs } from '../src/index';
import { FakeArea } from './area';

// The last theme the theme host answered is a page-local preference: it lives in the extension's local storage under
// `prefs`, beside the library and never in it, and a damaged record is read as none.

const COLORS = {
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
};
const THEME = { name: 'night-owl', mode: 'dark' as const, font: null, colors: COLORS };

describe('storedPrefs', () => {
  it('writes the theme under prefs, not in the library, and reads it back on the next load', async () => {
    const area = new FakeArea();
    const prefs = await storedPrefs(area);
    prefs.set('theme', THEME);
    expect(area.read('prefs')).toEqual({ theme: THEME });
    expect(area.read('library')).toBeUndefined();
    expect((await storedPrefs(area)).get('theme')).toEqual(THEME);
  });

  it('reads a kept theme that is no theme as none', async () => {
    const area = new FakeArea();
    await area.set({ prefs: { group: 'g1', theme: { ...THEME, colors: { ...COLORS, accent: 'blue' } } } });
    const prefs = await storedPrefs(area);
    expect(prefs.get('theme')).toBeUndefined();
    expect(prefs.get('group')).toBe('g1');
  });
});
