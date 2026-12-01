#!/usr/bin/env node
// Draws the extension icons the manifest names: packages/host-extension/public/icons/<size>.png for 16, 32, 48 and
// 128 px. Line art in #9ECE6A on a transparent background, four tiles in a 2 x 2 grid with the top-left one filled
// (the page "Extension icon" of docs/design/omaboard.figcraft, option A).
//
// Run by hand when the drawing changes, then pin the new files in .config/assets.toml (`sha256sum`); never in CI.
// The same numbers are in packages/host-extension/src/icon.ts, which draws the toolbar icon at run time;
// packages/host-extension/test/icons.test.ts decodes these files and holds the two together.
// Usage: node scripts/draw-icons.mjs [output folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const INK = [0x9e, 0xce, 0x6a];
const SIZES = [16, 32, 48, 128];
const output = process.argv[2] ?? 'packages/host-extension/public/icons';

/** The filled tile, then four strips for each of the three outlined ones, as [x, y, width, height]. */
function boxes(size) {
  const margin = size / 8;
  const tile = (size * 5) / 16;
  const line = size / 16;
  const list = [[margin, margin, tile, tile]];
  for (const [column, row] of [[1, 0], [0, 1], [1, 1]]) {
    const x = margin + column * (tile + margin);
    const y = margin + row * (tile + margin);
    list.push([x, y, tile, line], [x, y + tile - line, tile, line], [x, y + line, line, tile - 2 * line], [x + tile - line, y + line, line, tile - 2 * line]);
  }
  return list;
}

/** RGBA pixels: the ink, opaque, where a box covers; the same ink with no opacity everywhere else. */
function pixels(size) {
  const data = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) data.set([...INK, 0], i * 4);
  for (const [x0, y0, width, height] of boxes(size)) {
    for (let y = y0; y < y0 + height; y += 1) for (let x = x0; x < x0 + width; x += 1) data[(y * size + x) * 4 + 3] = 255;
  }
  return data;
}

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}

/** A PNG of `size` x `size` RGBA pixels, 8 bits a channel, no filtering, no interlacing, no other chunks. */
function png(size, data) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) data.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(output, { recursive: true });
for (const size of SIZES) writeFileSync(join(output, `${size}.png`), png(size, pixels(size)));
console.log(`draw-icons: wrote ${SIZES.map((size) => `${size}.png`).join(', ')} to ${output}`);
