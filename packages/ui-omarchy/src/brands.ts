/// <reference types="vite/client" />

/** The brand marks of the sites: Simple Icons files bundled with the page (see `assets/brands/NOTICE`). */

// Every file is a Simple Icons SVG on a 24 x 24 box with one path. The page bundles the text of the files and draws
// the path; nothing is fetched at run time, and the text never goes in as markup.
const FILES = import.meta.glob<string>('../assets/brands/*.svg', { query: '?raw', import: 'default', eager: true });

/** The path of each bundled mark, by Simple Icons slug (the file's name). */
const PATHS = new Map(
  Object.entries(FILES).flatMap(([file, svg]): [string, string][] => {
    const slug = file.slice(file.lastIndexOf('/') + 1, -'.svg'.length);
    const path = /<path d="([^"]*)"/.exec(svg)?.[1];
    return path === undefined ? [] : [[slug, path]];
  }),
);

/** Whether the page bundles a mark for `slug`. */
export const hasBrand = (slug: string | null): boolean => slug !== null && PATHS.has(slug);

/** The slugs of the bundled marks, in order. */
export const brandSlugs = (): string[] => [...PATHS.keys()].sort();

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The mark of `slug` as an SVG that fills with the current colour, or `null` for a slug the page does not bundle.
 * The colour is the icon's own (the palette's text role); the mark has no colour of its own.
 */
export function brandMark(doc: Document, slug: string | null): SVGSVGElement | null {
  const path = slug === null ? undefined : PATHS.get(slug);
  if (path === undefined) return null;
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ob-brand');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const shape = doc.createElementNS(SVG, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}
