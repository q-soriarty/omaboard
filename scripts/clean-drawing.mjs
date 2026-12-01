#!/usr/bin/env node
// Makes docs/design/omaboard.figcraft from the working drawing. Run by hand, never in CI: the working drawing is
// not in the repository.
// Usage: node scripts/clean-drawing.mjs <working-drawing.figcraft> [output] (output: docs/design/omaboard.figcraft)
//
// A `.figcraft` file is a zip archive: `document.json` (every layer), `images/<sha256>` (the pictures) and
// `thumbnail.png`. The cleaned copy:
//   - keeps only the pages in KEEP_PAGES, with every layer under them, and drops all other layers;
//   - replaces each picture fill (the favicons of two sites, on the favicon tiles) with a plain grey square drawn
//     here, and drops the picture files and the image index, so no picture of a third party remains;
//   - names the document omaboard and drops the thumbnail, which is a picture of the first page of the working drawing.
// The result is reproducible: the same working drawing gives the same bytes.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';

const KEEP_PAGES = ['Omarchy native', 'Extension icon'];
/** The plain fill that stands where a site's favicon was: a mid grey that reads on the light and dark themes. */
const PLACEHOLDER = { r: 0.45, g: 0.47, b: 0.56, a: 1 };

const [source, output = 'docs/design/omaboard.figcraft'] = process.argv.slice(2);
if (!source) {
  console.error('usage: node scripts/clean-drawing.mjs <working-drawing.figcraft> [output]');
  process.exit(2);
}

/** Reads one file out of a zip archive through its central directory. */
function unzip(archive, wanted) {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip archive');
  let at = archive.readUInt32LE(end + 16);
  for (let i = 0, n = archive.readUInt16LE(end + 10); i < n; i++) {
    const method = archive.readUInt16LE(at + 10);
    const size = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const next = at + 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
    const local = archive.readUInt32LE(at + 42);
    if (archive.toString('utf8', at + 46, at + 46 + nameLength) === wanted) {
      const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
      const data = archive.subarray(start, start + size);
      return method === 8 ? inflateRawSync(data) : data;
    }
    at = next;
  }
  throw new Error(`${wanted} is not in the archive`);
}

/** Writes a zip archive of one deflated file, with the fixed date 1980-01-01 so the bytes do not depend on the day. */
function zip(name, content) {
  const nameBytes = Buffer.from(name);
  const data = deflateRawSync(content, { level: 9 });
  const crc = crc32(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0x21, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0x21, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  const centralAt = local.length + nameBytes.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(centralAt, 16);
  return Buffer.concat([local, nameBytes, data, central, nameBytes, end]);
}

const doc = JSON.parse(unzip(readFileSync(source), 'document.json').toString('utf8'));

const pages = doc.pages.filter((id) => KEEP_PAGES.includes(doc.nodes[id]?.name));
if (pages.length !== KEEP_PAGES.length) throw new Error(`expected the pages ${KEEP_PAGES.join(', ')}`);

const kept = {};
const keep = (id) => {
  const layer = doc.nodes[String(id)];
  if (!layer) throw new Error(`layer ${id} is missing`);
  kept[String(id)] = layer;
  for (const child of layer.children ?? []) keep(child);
};
for (const id of pages) keep(id);

let replaced = 0;
for (const layer of Object.values(kept)) {
  if (!layer.fills) continue;
  layer.fills = layer.fills.map((fill) => {
    if (fill.type !== 'image') return fill;
    replaced++;
    return { type: 'solid', color: PLACEHOLDER, opacity: 1, visible: true, blend: 'normal' };
  });
}

doc.nodes = kept;
doc.pages = pages;
doc.imageIndex = [];
doc.name = 'omaboard';
if (!pages.includes(doc.current_page)) doc.current_page = pages[0];

const text = JSON.stringify(doc);
if (/"image"|"hash"/.test(text)) throw new Error('a picture reference is left in the document');
writeFileSync(output, zip('document.json', Buffer.from(text)));
console.log(`${output}: ${pages.length} pages, ${Object.keys(kept).length} layers, ${replaced} picture fills replaced`);
