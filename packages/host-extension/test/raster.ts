import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import type { Surface } from '../src/index';

/** A canvas in memory: filled rectangles on whole pixels, as the icon is drawn, readable as ImageData. */
export class Raster implements Surface {
  fillStyle = '#000000';
  readonly data: Uint8ClampedArray;

  constructor(readonly size: number) {
    this.data = new Uint8ClampedArray(size * size * 4);
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    const hex = /^#([0-9a-f]{6})$/i.exec(this.fillStyle)?.[1];
    if (!hex) throw new Error(`not a colour: ${this.fillStyle}`);
    const rgba = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(255);
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) this.data.set(rgba, (row * this.size + column) * 4);
    }
  }

  getImageData(x: number, y: number, width: number, height: number): ImageData {
    if (x !== 0 || y !== 0 || width !== this.size || height !== this.size) throw new Error('only the whole canvas is read');
    return { data: this.data, width, height, colorSpace: 'srgb' } as ImageData;
  }
}

/** The pixel at (x, y) of RGBA `data`, as `#rrggbb` and its opacity out of 255. */
export function pixel(data: Uint8ClampedArray | Uint8Array, size: number, x: number, y: number): { colour: string; alpha: number } {
  const at = (y * size + x) * 4;
  const colour = `#${[0, 1, 2].map((channel) => (data[at + channel] ?? 0).toString(16).padStart(2, '0')).join('')}`;
  return { colour, alpha: data[at + 3] ?? 0 };
}

/** The size and the RGBA pixels of a PNG of 8-bit RGBA, not interlaced, filtered with none, as `scripts/draw-icons.mjs` writes. */
export function decodePng(file: Buffer): { size: number; data: Uint8Array } {
  expect(file.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  let at = 8;
  let header: Buffer | undefined;
  const parts: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('ascii', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = body;
    if (type === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  if (!header) throw new Error('no IHDR');
  const size = header.readUInt32BE(0);
  expect([header.readUInt32BE(4), header[8], header[9], header[10], header[11], header[12]]).toEqual([size, 8, 6, 0, 0, 0]);
  const rows = inflateSync(Buffer.concat(parts));
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const start = y * (size * 4 + 1);
    expect(rows[start], `the filter of row ${String(y)}`).toBe(0);
    data.set(rows.subarray(start + 1, start + 1 + size * 4), y * size * 4);
  }
  return { size, data };
}
