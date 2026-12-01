// @vitest-environment happy-dom
import { sampleLibrary } from '@omaboard/core';
import type { IconMode, Layout, Library, Site } from '@omaboard/core';
import { describe, expect, it } from 'vitest';
import { memoryPrefs } from '../src/index';
import { brandSlugs, hasBrand } from '../src/brands';
import { library, site } from './library';
import { fakeScheme, mount, part } from './mount';

// The brand icon mode: a site's Simple Icons mark, one colour (the icon's text colour), in every view and in the
// second pane; a site with no brand, or one the page does not bundle, shows its glyph.

const FILES = import.meta.glob<string>('../assets/brands/*.svg', { query: '?raw', import: 'default', eager: true });
/** The path in the file of the mark `slug`, read here on its own. */
const pathOf = (slug: string): string => /<path d="([^"]*)"/.exec(FILES[`../assets/brands/${slug}.svg`] ?? '')?.[1] ?? '';

const branded = (id: string, name: string, brand: string | null, icon: IconMode | null = null): Site => ({
  ...site(id, name, `https://${id}.example.com/`, 'globe', icon),
  brand,
});

/** One group of four: a known mark, another known mark, a slug nobody bundles, and no brand at all. */
function board(layout: Layout = 'grid', iconMode: IconMode = 'brand', icon: IconMode | null = null): Library {
  const base = library(iconMode);
  return {
    ...base,
    groups: [
      {
        id: 'g1',
        name: 'Start',
        iconMode,
        sites: [
          branded('s1', 'Code', 'github', icon),
          branded('s2', 'Docs', 'docsdotrs', icon),
          branded('s3', 'Odd', 'no-such-brand', icon),
          branded('s4', 'Plain', null, icon),
        ],
      },
      { id: 'g2', name: 'Other', iconMode, sites: [branded('s5', 'Maps', 'openstreetmap', icon), branded('s6', 'Mail', 'nope', icon)] },
    ],
    settings: { ...base.settings, layout, activeGroup: 'g1' },
  };
}

/** What each tile of `grid` shows: the path of its mark, or `glyph`. */
const marks = (grid: HTMLElement): string[] =>
  [...grid.querySelectorAll('.ob-icon')].map((icon) => {
    const svg = icon.querySelector('svg.ob-brand');
    if (!svg) return icon.querySelector('.ob-glyph') ? 'glyph' : 'other';
    return svg.querySelector('path')?.getAttribute('d') ?? 'empty';
  });

describe('the bundled brand marks', () => {
  it('are the 43 Simple Icons files of assets/brands, by slug', () => {
    const files = Object.keys(FILES)
      .map((name) => name.slice(name.lastIndexOf('/') + 1, -'.svg'.length))
      .sort();
    expect(files).toHaveLength(43);
    expect(brandSlugs()).toEqual(files);
    expect(hasBrand('github')).toBe(true);
    expect(hasBrand('no-such-brand')).toBe(false);
    expect(hasBrand(null)).toBe(false);
  });

  it('cover every brand slug the sample library holds', () => {
    const slugs = sampleLibrary()
      .groups.flatMap((group) => group.sites.map((each) => each.brand))
      .filter((slug): slug is string => slug !== null);
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) expect(hasBrand(slug), slug).toBe(true);
  });
});

describe('the brand icon mode', () => {
  it('draws the mark of a site with a bundled brand and the glyph for the rest', async () => {
    const { main } = await mount(board());
    expect(marks(part(main, 'grid'))).toEqual([pathOf('github'), pathOf('docsdotrs'), 'glyph', 'glyph']);
    expect(pathOf('github')).not.toBe('');
    expect(pathOf('github')).not.toBe(pathOf('docsdotrs'));
  });

  it('draws one colour: an svg with the current colour, no fill or colour of its own, hidden from readers', async () => {
    const { main } = await mount(board());
    const svg = part(main, 'grid').querySelector('svg.ob-brand') as SVGSVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.parentElement?.className).toBe('ob-icon');
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const name of ['fill', 'stroke', 'style', 'color']) expect(node.hasAttribute(name), name).toBe(false);
    }
  });

  it('draws the marks in the list view and the compact view too', async () => {
    for (const layout of ['list', 'compact'] as const) {
      const { main, stop } = await mount(board(layout));
      expect(part(main, 'grid').dataset['layout']).toBe(layout);
      expect(marks(part(main, 'grid')), layout).toEqual([pathOf('github'), pathOf('docsdotrs'), 'glyph', 'glyph']);
      stop();
    }
  });

  it('draws them in the second pane', async () => {
    const wide = fakeScheme(true);
    const { main } = await mount(board(), { wide, prefs: memoryPrefs({ secondGroup: 'g2' }) });
    expect(marks(part(main, 'grid-second'))).toEqual([pathOf('openstreetmap'), 'glyph']);
  });

  it("follows a site's own icon mode over its group's, both ways", async () => {
    const own = await mount(board('grid', 'phosphor', 'brand'));
    expect(marks(part(own.main, 'grid'))).toEqual([pathOf('github'), pathOf('docsdotrs'), 'glyph', 'glyph']);
    own.stop();
    const away = await mount(board('grid', 'brand', 'phosphor'));
    expect(marks(part(away.main, 'grid'))).toEqual(['glyph', 'glyph', 'glyph', 'glyph']);
  });

  it('shows no mark in the other icon modes', async () => {
    for (const mode of ['phosphor', 'initial', 'favicon'] as const) {
      const { main, stop } = await mount(board('grid', mode));
      expect(part(main, 'grid').querySelector('svg'), mode).toBeNull();
      stop();
    }
  });
});
