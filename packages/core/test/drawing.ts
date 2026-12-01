import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

/**
 * The sample data of the omaboard drawing, `docs/design/omaboard.figcraft`, read as it is.
 *
 * A `.figcraft` file is a zip archive whose `document.json` holds every layer. The data is read from the frame
 * "Start · Omarchy · 1920×1080" of the page "Omarchy native": its groups pane (the names, the number of sites of
 * each, and the active group, which has a marker), the site tiles of the active group, and the to-do pane.
 */
export interface Drawing {
  groups: string[];
  /** The number of sites of each group the drawing shows; the "empty" label counts as 0. */
  counts: number[];
  /** The index of the active group. */
  active: number;
  /** The tiles of the active group. `glyph` is the Phosphor glyph name; null where the tile shows a stored favicon. */
  sites: { name: string; glyph: string | null; description: string; host: string }[];
  todos: { text: string; done: boolean }[];
}

interface Layer {
  id: number;
  name: string;
  type: string;
  characters?: string;
  children?: number[];
}

interface DrawingDocument {
  nodes: Record<string, Layer>;
}

const DRAWING = new URL('../../../docs/design/omaboard.figcraft', import.meta.url);
const PHOSPHOR_MAP = new URL('../../../packages/ui-omarchy/assets/fonts/phosphor-map.json', import.meta.url);

/** Reads one file out of a zip archive through its central directory (deflate or stored). */
function unzip(archive: Buffer, wanted: string): Buffer {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip archive');
  const entries = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  for (let i = 0; i < entries; i++) {
    if (archive.readUInt32LE(at) !== 0x02014b50) throw new Error('broken zip directory');
    const method = archive.readUInt16LE(at + 10);
    const size = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const extraLength = archive.readUInt16LE(at + 30);
    const commentLength = archive.readUInt16LE(at + 32);
    const local = archive.readUInt32LE(at + 42);
    const name = archive.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;
    if (name !== wanted) continue;
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + size);
    if (method === 0) return data;
    if (method === 8) return inflateRawSync(data);
    throw new Error(`${name}: unknown zip method ${method}`);
  }
  throw new Error(`${wanted} is not in the archive`);
}

/** The glyph name of a Phosphor code point, from the bundled map; undefined if the set does not have it. */
function glyphOf(character: string): string | undefined {
  const map = (JSON.parse(readFileSync(PHOSPHOR_MAP, 'utf8')) as { regular: Record<string, string> }).regular;
  const code = (character.codePointAt(0) ?? 0).toString(16);
  return Object.entries(map).find(([, point]) => point === code)?.[0];
}

export function readDrawing(): Drawing {
  const document = JSON.parse(unzip(readFileSync(DRAWING), 'document.json').toString('utf8')) as DrawingDocument;
  const layer = (id: number): Layer => {
    const found = document.nodes[String(id)];
    if (!found) throw new Error(`the drawing has no layer ${id}`);
    return found;
  };
  const kids = (parent: Layer): Layer[] => (parent.children ?? []).map(layer);
  const text = (parent: Layer): string[] =>
    kids(parent)
      .filter((child) => child.type === 'text')
      .map((child) => child.characters ?? '');

  const page = Object.values(document.nodes).find((l) => l.type === 'page' && l.name === 'Omarchy native');
  const frame = kids(page ?? fail('the page "Omarchy native"')).find((l) => l.name === 'Start · Omarchy · 1920×1080');
  const panes = kids(frame ?? fail('the frame "Start · Omarchy · 1920×1080"'));
  const pane = (name: string): Layer => panes.find((l) => l.name === name) ?? fail(`the pane "${name}"`);

  const rows = kids(pane('pane · groups')).filter((l) => l.name.startsWith('group · '));
  const groups = rows.map((row) => text(row)[1] ?? '');
  const counts = rows.map((row) => {
    const label = text(row)[2] ?? '';
    return label === 'empty' ? 0 : Number(label);
  });
  const active = rows.findIndex((row) => kids(row).some((child) => child.name === 'marker'));

  const sites = kids(pane('pane · sites'))
    .filter((l) => l.name.startsWith('tile · ') && l.name !== 'tile · new site')
    .map((tile) => {
      const [icon, name, host] = kids(tile);
      const description = kids(tile).find((child) => child.name === 'description');
      // A tile with a stored favicon has a picture where the others have the glyph.
      const glyph = icon?.type === 'text' ? (glyphOf(icon.characters ?? '') ?? fail(`a Phosphor glyph in ${tile.name}`)) : null;
      return { name: name?.characters ?? '', glyph, description: description?.characters ?? '', host: host?.characters ?? '' };
    });

  const todoPane = text(pane('pane · todo'));
  const todos: Drawing['todos'] = [];
  for (let i = 0; i < todoPane.length; i++) {
    const box = todoPane[i];
    if (box === '[ ]' || box === '[x]') todos.push({ text: todoPane[i + 1] ?? '', done: box === '[x]' });
  }
  return { groups, counts, active, sites, todos };
}

function fail(what: string): never {
  throw new Error(`the drawing has no ${what}`);
}
