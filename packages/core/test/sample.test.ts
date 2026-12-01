import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkLibraryFile, sampleLibrary, writeLibraryFile } from '../src/index';
import { readDrawing } from './drawing';

const glyphs = JSON.parse(
  readFileSync(new URL('../../../packages/ui-omarchy/assets/fonts/phosphor-map.json', import.meta.url), 'utf8'),
) as { regular: Record<string, string> };

describe('sampleLibrary', () => {
  const sample = sampleLibrary();
  // the data of docs/design/omaboard.figcraft, read from the drawing itself
  const design = readDrawing();

  it('has the groups of the drawing, in its order', () => {
    expect(design.groups.length).toBeGreaterThan(0);
    // the drawing writes its labels in lower case (the Omarchy style); the sample keeps its capitals
    expect(sample.groups.map((group) => group.name.toLowerCase())).toEqual(design.groups.map((n) => n.toLowerCase()));
  });

  it('has as many sites in each group as the drawing counts', () => {
    expect(sample.groups.map((group) => group.sites.length)).toEqual(design.counts);
  });

  it('opens on the active group of the drawing', () => {
    expect(design.active).toBeGreaterThanOrEqual(0);
    expect(sample.settings.activeGroup).toBe(sample.groups[design.active]?.id);
  });

  it('has the sites of the drawing in the active group, as they are', () => {
    const active = sample.groups[design.active]?.sites ?? [];
    expect(active.map((site) => [site.name, site.description, site.url])).toEqual(
      design.sites.map(({ name, description, host }) => [name, description, `https://${host}`]),
    );
  });

  it('gives those sites the glyphs of the drawing, except where it shows a stored favicon', () => {
    const active = sample.groups[design.active]?.sites ?? [];
    const drawn = design.sites.flatMap(({ name, glyph }, i) => (glyph === null ? [] : [[name, active[i]?.glyph, glyph]]));
    expect(drawn.length).toBeGreaterThan(0);
    for (const [name, sampleGlyph, glyph] of drawn) expect([name, sampleGlyph]).toEqual([name, glyph]);
    // the tiles with a stored favicon have no glyph in the drawing: the sample gives them one as the fallback
    expect(design.sites.filter(({ glyph }) => glyph === null).map(({ name }) => name)).toEqual(['github', 'claude']);
  });

  it('gives the sites the drawing only counts example.com addresses', () => {
    const others = sample.groups.filter((_, i) => i !== design.active).flatMap((group) => group.sites);
    expect(others.length).toBeGreaterThan(0);
    for (const site of others) expect(site.url).toMatch(/^https:\/\/([a-z0-9-]+\.)*example\.com(\/|$)/);
  });

  it('uses only glyphs of the bundled Phosphor set', () => {
    const missing = sample.groups.flatMap((group) => group.sites).filter((site) => !(site.glyph in glyphs.regular));
    expect(missing).toEqual([]);
  });

  it('gives the sites of the active group their bundled brand marks', () => {
    // the Simple Icons slug of every site whose mark is bundled; the drawing does not carry it (it shows glyphs
    // and stored favicons), so this list is the sample's own; the made-up sites have none
    const brands = (sample.groups[design.active]?.sites ?? []).flatMap((site) =>
      site.brand ? [[site.name, site.brand]] : [],
    );
    expect(brands).toEqual([
      ['github', 'github'],
      ['claude', 'claude'],
      ['docs.rs', 'docsdotrs'],
      ['mdn', 'mdnwebdocs'],
      ['flathub', 'flathub'],
      ['nextcloud', 'nextcloud'],
      ['hetzner', 'hetzner'],
      ['gitlab', 'gitlab'],
      ['codeberg', 'codeberg'],
      ['grafana', 'grafana'],
      ['home assistant', 'homeassistant'],
      ['stack overflow', 'stackoverflow'],
    ]);
    const others = sample.groups.filter((_, i) => i !== design.active).flatMap((group) => group.sites);
    expect(others.filter((site) => site.brand !== null)).toEqual([]);
  });

  it('has the todos of the drawing', () => {
    expect(design.todos.length).toBeGreaterThan(0);
    const folded = (todos: readonly { text: string; done: boolean }[]) => todos.map(({ text, done }) => [text.toLowerCase(), done]);
    expect(folded(sample.todos)).toEqual(folded(design.todos));
  });

  it('is a valid library', () => {
    expect(checkLibraryFile(writeLibraryFile(sample))).toEqual([]);
  });

  it('gives a new copy every time', () => {
    expect(sampleLibrary()).not.toBe(sample);
    expect(sampleLibrary()).toEqual(sample);
  });
});
