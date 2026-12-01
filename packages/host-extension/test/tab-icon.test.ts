// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { TAB_ICON_SIZE, followTabIcon, pageSurface, tabIconUrl } from '../src/index';
import type { ColoursMessage, MakeTabSurface, TabSurface } from '../src/index';
import { Raster, pixel } from './raster';

const TOKYO = {
  kind: 'colours',
  accent: '#7aa2f7',
  bg: '#1a1b26',
  text: '#a9b1d6',
} as const;
const LATTE = {
  kind: 'colours',
  accent: '#1e66f5',
  bg: '#eff1f5',
  text: '#4c4f69',
} as const;

/** A canvas in memory whose "PNG" is the hex of its pixels, so a test reads back what was drawn. */
class TabRaster extends Raster implements TabSurface {
  readonly canvas = {
    toDataURL: (type: string): string => `data:${type};hex,${Buffer.from(this.data).toString('hex')}`,
  };
}

/** The pixels of a data URL made by `TabRaster`. */
function drawn(href: string | null | undefined): Uint8Array {
  const hex = /^data:image\/png;hex,([0-9a-f]+)$/.exec(href ?? '')?.[1];
  if (!hex) throw new Error(`not a drawn icon: ${String(href)}`);
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

function recording(): { make: MakeTabSurface; made: number[] } {
  const made: number[] = [];
  return {
    made,
    make: (size) => {
      made.push(size);
      return new TabRaster(size);
    },
  };
}

const link = (): Element | null => document.querySelector('link[rel~="icon"]');

afterEach(() => {
  document.head.replaceChildren();
});

describe('tabIconUrl', () => {
  it('draws the toolbar icon at 32 px: bg over all, the filled tile in the accent, the hollow ones in the text colour', () => {
    const { make, made } = recording();
    const data = drawn(tabIconUrl(TOKYO, make));
    expect(made).toEqual([TAB_ICON_SIZE]);
    expect(pixel(data, 32, 0, 0)).toEqual({ colour: '#1a1b26', alpha: 255 });
    expect(pixel(data, 32, 8, 8)).toEqual({ colour: '#7aa2f7', alpha: 255 });
    expect(pixel(data, 32, 23, 9)).toEqual({ colour: '#1a1b26', alpha: 255 }); // inside the hollow tile at the top right
    expect(pixel(data, 32, 18, 8)).toEqual({ colour: '#a9b1d6', alpha: 255 }); // its outline
    expect(pixel(data, 32, 8, 18)).toEqual({ colour: '#a9b1d6', alpha: 255 }); // the one below the filled tile
  });

  it('says nothing where the page has no canvas', () => {
    expect(tabIconUrl(TOKYO, () => undefined)).toBeUndefined();
  });
});

describe('followTabIcon', () => {
  it('sets the head link to the drawn PNG, and makes the link when the page has none', () => {
    const follow = followTabIcon(document, recording().make);
    follow(TOKYO);
    const made = link();
    expect(made?.getAttribute('type')).toBe('image/png');
    expect(made?.getAttribute('sizes')).toBe('32x32');
    expect(pixel(drawn(made?.getAttribute('href')), 32, 8, 8).colour).toBe('#7aa2f7');
    expect(document.head.querySelectorAll('link')).toHaveLength(1);
  });

  it('changes the link the page has, and redraws only when a colour changes', () => {
    document.head.innerHTML = '<link rel="icon" href="data:,">';
    const { make, made } = recording();
    const follow = followTabIcon(document, make);
    follow(TOKYO);
    follow({ ...TOKYO });
    expect(made).toHaveLength(1);
    expect(document.head.querySelectorAll('link')).toHaveLength(1);
    follow(LATTE);
    expect(made).toHaveLength(2);
    const data = drawn(link()?.getAttribute('href'));
    expect(pixel(data, 32, 8, 8).colour).toBe('#1e66f5');
    expect(pixel(data, 32, 0, 0).colour).toBe('#eff1f5');
    // the text colour alone is a change too
    follow({ ...LATTE, text: '#000000' } satisfies ColoursMessage);
    expect(made).toHaveLength(3);
    expect(pixel(drawn(link()?.getAttribute('href')), 32, 18, 8).colour).toBe('#000000');
  });

  it('leaves the link alone where the page cannot draw', () => {
    document.head.innerHTML = '<link rel="icon" href="data:,">';
    followTabIcon(document, () => undefined)(TOKYO);
    expect(link()?.getAttribute('href')).toBe('data:,');
  });
});

describe('pageSurface', () => {
  it('asks the page for a canvas of the size, or makes nothing when it has no 2D context', () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: (kind: string): unknown => (kind === '2d' ? 'context' : null),
    };
    const doc = { createElement: () => canvas } as unknown as Document;
    expect(pageSurface(doc)(32)).toBe('context');
    expect([canvas.width, canvas.height]).toEqual([32, 32]);
    canvas.getContext = () => null;
    expect(pageSurface(doc)(32)).toBeUndefined();
  });
});
