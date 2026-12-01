import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ICON_SIZES, INK, drawIcon, filledBoxes, inkBoxes, outlineBoxes } from '../src/index';
import { Raster, decodePng, pixel } from './raster';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const manifest = JSON.parse(readFileSync(publicDir + 'manifest.json', 'utf8')) as {
  icons: Record<string, string>;
  action: { default_icon: Record<string, string> };
};
const file = (size: number): { size: number; data: Uint8Array } =>
  decodePng(readFileSync(publicDir + (manifest.icons[String(size)] ?? 'missing')));

describe('the icons of the manifest', () => {
  it('are the four sizes of the drawing, each a PNG of its size', () => {
    expect(Object.keys(manifest.icons).map(Number)).toEqual([16, 32, 48, 128]);
    expect([...ICON_SIZES]).toEqual([16, 32, 48, 128]);
    for (const size of ICON_SIZES) expect(file(size).size).toBe(size);
  });

  it('have one opaque colour, #9ECE6A, and are transparent everywhere else', () => {
    for (const size of ICON_SIZES) {
      const { data } = file(size);
      const seen = new Set<string>();
      for (let at = 0; at < size * size; at += 1) {
        const { colour, alpha } = pixel(data, size, at % size, Math.floor(at / size));
        expect([0, 255], `${String(size)} px, pixel ${String(at)}`).toContain(alpha);
        if (alpha === 255) seen.add(colour);
      }
      expect([...seen]).toEqual([INK.toLowerCase()]);
    }
  });

  it('draw four tiles in a 2 x 2 grid, the top-left one filled and the others outlines, as the drawing has them', () => {
    // the 128 px drawing: tiles of 40 px at 16 and 72, an outline of 8 px inside the tile
    const { data } = file(128);
    const inked = (x: number, y: number): boolean => pixel(data, 128, x, y).alpha === 255;
    expect(inked(36, 36)).toBe(true); // the middle of the filled tile
    for (const [x, y] of [
      [92, 36],
      [36, 92],
      [92, 92],
    ] as const) {
      expect(inked(x, y), `the middle of the tile at ${String(x)}, ${String(y)}`).toBe(false);
      expect(inked(x - 18, y), 'its outline').toBe(true);
      expect(inked(x + 17, y), 'its outline').toBe(true);
    }
    expect(inked(0, 0)).toBe(false); // the corner: transparent
    expect(inked(64, 64)).toBe(false); // the gap between the tiles
  });

  it('are what the worker draws, with the ink on nothing: the same boxes at every size', () => {
    for (const size of ICON_SIZES) {
      const raster = new Raster(size);
      raster.fillStyle = INK;
      for (const box of inkBoxes(size)) raster.fillRect(box.x, box.y, box.width, box.height);
      const { data } = file(size);
      for (let at = 0; at < size * size; at += 1) {
        const x = at % size;
        const y = Math.floor(at / size);
        expect(pixel(data, size, x, y).alpha, `${String(size)} px at ${String(x)}, ${String(y)}`).toBe(pixel(raster.data, size, x, y).alpha);
      }
    }
  });

  it('are the toolbar icon until a page reports its colours', () => {
    expect(Object.values(manifest.action.default_icon)).toEqual([manifest.icons['16'], manifest.icons['32']]);
  });
});

describe('inkBoxes', () => {
  it('lays out the tiles of the drawing: 40 px tiles at 16 and 72 on 128 px, an outline of 8 px', () => {
    const boxes = inkBoxes(128);
    expect(boxes[0]).toEqual({ x: 16, y: 16, width: 40, height: 40 });
    expect(boxes).toContainEqual({ x: 72, y: 72, width: 40, height: 8 });
    expect(boxes).toHaveLength(13);
  });

  it('keeps every edge on a whole pixel and inside the icon, at every size', () => {
    for (const size of ICON_SIZES) {
      for (const { x, y, width, height } of inkBoxes(size)) {
        for (const edge of [x, y, width, height]) expect(Number.isInteger(edge)).toBe(true);
        expect(width).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(0);
        expect(x + width).toBeLessThanOrEqual(size);
        expect(y + height).toBeLessThanOrEqual(size);
      }
    }
  });

  it('refuses a size whose tiles would fall between pixels', () => {
    for (const size of [0, 8, 24, 20.5]) expect(() => inkBoxes(size)).toThrow(RangeError);
  });
});

describe('drawIcon', () => {
  it('fills the background, the filled tile in the accent and the outlined tiles in the text colour', () => {
    const raster = new Raster(16);
    drawIcon(raster, 16, { accent: '#7aa2f7', bg: '#1a1b26', text: '#a9b1d6' });
    expect(pixel(raster.data, 16, 0, 0)).toEqual({ colour: '#1a1b26', alpha: 255 });
    expect(pixel(raster.data, 16, 3, 3)).toEqual({ colour: '#7aa2f7', alpha: 255 });
    // the hollow tile at the top right: its outline is the text colour, its middle the background
    expect(pixel(raster.data, 16, 9, 3)).toEqual({ colour: '#a9b1d6', alpha: 255 });
    expect(pixel(raster.data, 16, 11, 3)).toEqual({ colour: '#1a1b26', alpha: 255 });
    expect(pixel(raster.data, 16, 11, 11)).toEqual({ colour: '#1a1b26', alpha: 255 });
  });

  it('keeps the two kinds of boxes apart: one filled tile, twelve strips, together the ink', () => {
    expect(filledBoxes(128)).toEqual([{ x: 16, y: 16, width: 40, height: 40 }]);
    expect(outlineBoxes(128)).toHaveLength(12);
    expect([...filledBoxes(128), ...outlineBoxes(128)]).toEqual(inkBoxes(128));
  });
});
