// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { TOOLBAR_SIZES, followColours, readColours, reportColours, toolbarImages } from '../src/index';
import type { ActionApi, ColoursMessage } from '../src/index';
import { Raster, pixel } from './raster';

const make = (size: number): Raster => new Raster(size);

function fakeAction(refuse = false): { action: ActionApi; calls: Record<number, ImageData>[] } {
  const calls: Record<number, ImageData>[] = [];
  return {
    calls,
    action: {
      setIcon: (details) => {
        calls.push(details.imageData);
        return refuse ? Promise.reject(new Error('the browser refused')) : Promise.resolve();
      },
    },
  };
}

const TOKYO = { kind: 'colours', accent: '#7aa2f7', bg: '#1a1b26' } as const;

describe('toolbarImages', () => {
  it('draws the toolbar sizes, the palette background with the tiles in its accent', () => {
    const images = toolbarImages(TOKYO, make);
    expect(Object.keys(images).map(Number)).toEqual([...TOOLBAR_SIZES]);
    const big = images[32] as ImageData;
    expect(pixel(big.data, 32, 0, 0)).toEqual({ colour: '#1a1b26', alpha: 255 });
    expect(pixel(big.data, 32, 8, 8)).toEqual({ colour: '#7aa2f7', alpha: 255 });
    expect(pixel(big.data, 32, 22, 8)).toEqual({ colour: '#1a1b26', alpha: 255 });
  });
});

describe('followColours', () => {
  it('redraws the toolbar icon in the colours of the message: one setIcon call with the pixels, no path', () => {
    const { action, calls } = fakeAction();
    expect(followColours(TOKYO, action, make)).toBe(true);
    expect(calls).toHaveLength(1);
    const call = calls[0] as Record<number, ImageData>;
    expect(Object.keys(call).map(Number)).toEqual([16, 32]);
    // 16 px: the filled tile is the accent, the middle of an outlined one and the corner are the background
    const small = call[16] as ImageData;
    expect([small.width, small.height]).toEqual([16, 16]);
    expect(pixel(small.data, 16, 3, 3).colour).toBe('#7aa2f7');
    expect(pixel(small.data, 16, 11, 3).colour).toBe('#1a1b26'); // inside the hollow tile at the top right
    expect(pixel(small.data, 16, 9, 3).colour).toBe('#7aa2f7'); // its outline
    expect(pixel(small.data, 16, 0, 0).colour).toBe('#1a1b26');
  });

  it('draws another palette in its own colours', () => {
    const { action, calls } = fakeAction();
    followColours({ kind: 'colours', accent: '#1e66f5', bg: '#eff1f5' }, action, make);
    const small = (calls[0] as Record<number, ImageData>)[16] as ImageData;
    expect(pixel(small.data, 16, 3, 3).colour).toBe('#1e66f5');
    expect(pixel(small.data, 16, 0, 0).colour).toBe('#eff1f5');
  });

  it('leaves every other message alone, and so every message with a colour that is not #rrggbb', () => {
    const { action, calls } = fakeAction();
    for (const message of [
      null,
      'colours',
      { kind: 'other' },
      { kind: 'colours' },
      { kind: 'colours', accent: '#7aa2f7' },
      { kind: 'colours', accent: 7, bg: '#1a1b26' },
      { kind: 'colours', accent: 'red', bg: '#1a1b26' },
      { kind: 'colours', accent: '#7aa2f7', bg: 'url(https://example.com/x)' },
      { kind: 'colours', accent: '#7aa2f7', bg: '#1a1b2' },
    ]) {
      expect(followColours(message, action, make), JSON.stringify(message)).toBe(false);
    }
    expect(calls).toEqual([]);
  });

  it('survives a browser that refuses the icon', async () => {
    const { action } = fakeAction(true);
    expect(followColours(TOKYO, action, make)).toBe(true);
    await Promise.resolve();
  });
});

describe('readColours and reportColours', () => {
  const paint = (accent: string, bg: string): void => {
    document.documentElement.style.setProperty('--accent', accent);
    document.documentElement.style.setProperty('--bg', bg);
  };
  const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  let stop: (() => void) | undefined;

  afterEach(() => {
    stop?.();
    stop = undefined;
    document.documentElement.removeAttribute('style');
  });

  it('reads the resolved accent and background, and nothing when the page has not painted yet', () => {
    expect(readColours(document)).toBeUndefined();
    paint('#7aa2f7', '#1a1b26');
    expect(readColours(document)).toEqual({ accent: '#7aa2f7', bg: '#1a1b26' });
    paint('#7aa2f7', 'rgb(1, 2, 3)');
    expect(readColours(document)).toBeUndefined();
  });

  it('reports the colours at once, again when a palette is painted, and once for the same colours', async () => {
    const sent: ColoursMessage[] = [];
    paint('#7aa2f7', '#1a1b26');
    stop = reportColours(document, (message) => {
      sent.push(message);
      return Promise.resolve();
    });
    await flush();
    expect(sent).toEqual([TOKYO]);
    paint('#7aa2f7', '#1a1b26');
    document.documentElement.dataset['mode'] = 'dark';
    await flush();
    expect(sent).toHaveLength(1);
    paint('#1e66f5', '#eff1f5');
    await flush();
    expect(sent).toEqual([TOKYO, { kind: 'colours', accent: '#1e66f5', bg: '#eff1f5' }]);
    stop();
    paint('#a9b665', '#282828');
    await flush();
    expect(sent).toHaveLength(2);
  });

  it('says nothing before the page has colours, and does not fail when nobody listens', async () => {
    const sent: ColoursMessage[] = [];
    stop = reportColours(document, (message) => {
      sent.push(message);
      return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
    });
    await flush();
    expect(sent).toEqual([]);
    paint('#7aa2f7', '#1a1b26');
    await flush();
    expect(sent).toEqual([TOKYO]);
  });

  it('does not fail when sending throws at once', async () => {
    paint('#7aa2f7', '#1a1b26');
    stop = reportColours(document, () => {
      throw new Error('Extension context invalidated.');
    });
    await flush();
  });

  it('reports nothing for a document with no window', () => {
    const detached = { documentElement: document.documentElement, defaultView: null };
    expect(readColours(detached)).toBeUndefined();
    expect(reportColours(detached, () => Promise.resolve())()).toBeUndefined();
  });
});
