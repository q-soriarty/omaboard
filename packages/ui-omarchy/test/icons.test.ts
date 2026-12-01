// @vitest-environment happy-dom
import type { IconMode, Library } from '@omaboard/core';
import { describe, expect, it } from 'vitest';
import type { FaviconSource } from '../src/index';
import { library, site } from './library';
import { flush, mount, part } from './mount';

/** One group: a site the browser has a favicon for, one it has none for, one without a Phosphor glyph, two toned. */
function board(iconMode: IconMode, own: IconMode | null = null): Library {
  const base = library(iconMode);
  return {
    ...base,
    groups: [
      {
        id: 'g1',
        name: 'Start',
        iconMode,
        sites: [
          site('s1', 'Mail', 'https://mail.example.com/', 'envelope-simple', own),
          site('s2', 'News', 'https://news.example.org/', 'newspaper', own),
          site('s3', 'Wiki', 'https://wiki.example.net/', 'no-such-glyph', own),
          site('s4', 'Dark', 'https://dark.example.com/', 'moon', own),
          site('s5', 'Light', 'https://light.example.com/', 'sun', own),
        ],
      },
    ],
    settings: { ...base.settings, activeGroup: 'g1' },
  };
}

/** A source that has the favicons of mail, dark and light; dark and light have a tone. */
function source(): FaviconSource & { found: string[] } {
  const fake = {
    found: [] as string[],
    allow: () => Promise.resolve(true),
    find: (url: string) => {
      fake.found.push(url);
      const tone = (['dark', 'light'] as const).find((name) => url.includes(`//${name}.`));
      const stored = url.includes('mail.example.com') || tone !== undefined;
      return Promise.resolve(stored ? { image: `chrome-extension://id/_favicon/?pageUrl=${url}`, ...(tone && { tone }) } : undefined);
    },
  };
  return fake;
}

/** What each tile shows: `img <address> <tone>`, `glyph` or `initial <letter>`. */
const icons = (main: HTMLElement): string[] =>
  [...part(main, 'grid').querySelectorAll('.ob-icon')].map((icon) => {
    const img = icon.querySelector('img');
    if (img) return `img ${img.getAttribute('src') ?? ''} ${img.dataset['tone'] ?? '-'}`;
    const shown = icon.firstElementChild as HTMLElement;
    return shown.classList.contains('ob-glyph') ? 'glyph' : `initial ${shown.textContent ?? ''}`;
  });

describe('the tile icons', () => {
  it('show the Phosphor glyph, and the initial where the font has no glyph', async () => {
    const { main } = await mount(board('phosphor'));
    expect(icons(main)).toEqual(['glyph', 'glyph', 'initial w', 'glyph', 'glyph']);
    // the glyph is the character the Phosphor font has for the name
    expect(part(main, 'grid').querySelector('.ob-glyph')?.textContent?.codePointAt(0)).toBe(0xe218);
  });

  it('show the glyph in the brand mode too, until the brand marks come', async () => {
    const { main } = await mount(board('brand'));
    expect(icons(main)).toEqual(['glyph', 'glyph', 'initial w', 'glyph', 'glyph']);
  });

  it('show the initials in the initial mode', async () => {
    const { main } = await mount(board('initial'));
    expect(icons(main)).toEqual(['initial m', 'initial n', 'initial w', 'initial d', 'initial l']);
  });

  it("show the browser's stored favicon in the favicon mode, marked with its tone, and the glyph where it has none", async () => {
    const favicons = source();
    const { main } = await mount(board('favicon'), { favicons });
    await flush();
    expect(icons(main)).toEqual([
      'img chrome-extension://id/_favicon/?pageUrl=https://mail.example.com/ -',
      'glyph',
      'initial w',
      'img chrome-extension://id/_favicon/?pageUrl=https://dark.example.com/ dark',
      'img chrome-extension://id/_favicon/?pageUrl=https://light.example.com/ light',
    ]);
    // each address is asked once, however often the pane is drawn
    expect(favicons.found).toHaveLength(5);
  });

  it("follow a site's own icon mode over its group's", async () => {
    const favicons = source();
    const { main } = await mount(board('phosphor', 'favicon'), { favicons });
    await flush();
    expect(icons(main)[0]).toBe('img chrome-extension://id/_favicon/?pageUrl=https://mail.example.com/ -');
  });

  it('ask the browser for nothing outside the favicon mode, and show glyphs without a favicon source', async () => {
    const favicons = source();
    await mount(board('phosphor'), { favicons });
    await flush();
    expect(favicons.found).toEqual([]);
    const { main } = await mount(board('favicon'));
    expect(icons(main)).toEqual(['glyph', 'glyph', 'initial w', 'glyph', 'glyph']);
  });

  it('keep the glyph when the source fails', async () => {
    const failing: FaviconSource = { allow: () => Promise.resolve(true), find: () => Promise.reject(new Error('no store')) };
    const { main } = await mount(board('favicon'), { favicons: failing });
    await flush();
    expect(icons(main)).toEqual(['glyph', 'glyph', 'initial w', 'glyph', 'glyph']);
  });
});
