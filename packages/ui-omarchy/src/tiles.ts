import phosphor from '../assets/fonts/phosphor-map.json';
import type { IconMode, Site } from '@omaboard/core';
import { brandMark } from './brands';
import { make } from './dom';
import type { Favicon } from './favicons';

/** A site's tile in a grid pane. Every name, address and description goes in as text. */

const GLYPHS = new Map(Object.entries(phosphor.regular));

/** Whether `url` is an `http` or `https` address, the only kind a tile opens. */
export function isWebAddress(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The icon of a site in the icon mode `mode` of its group (the site's own mode wins). The favicon mode shows
 * `favicon`, the image the browser stored, marked with its tone; every other mode, and the favicon mode while the
 * browser has none, shows the site's Phosphor glyph, or the initial of its name when the font lacks the glyph or
 * the mode asks for initials. The brand mode shows the site's brand mark, one colour in the text role, and the
 * glyph for a site with no brand or a brand the page does not bundle.
 */
export function siteIcon(doc: Document, site: Site, mode: IconMode, favicon: Favicon | undefined): HTMLElement {
  const own = site.icon ?? mode;
  const box = make(doc, 'span', 'ob-icon');
  box.setAttribute('aria-hidden', 'true');
  const code = GLYPHS.get(site.glyph);
  const mark = own === 'brand' ? brandMark(doc, site.brand) : null;
  if (mark) box.append(mark);
  else if (own === 'favicon' && favicon) {
    const image = make(doc, 'img', 'ob-favicon');
    image.alt = '';
    image.src = favicon.image;
    if (favicon.tone) image.dataset['tone'] = favicon.tone;
    box.append(image);
  } else if (own !== 'initial' && code) box.append(make(doc, 'span', 'ob-glyph', String.fromCodePoint(parseInt(code, 16))));
  else box.append(make(doc, 'span', 'ob-initial', (site.name.trim()[0] ?? '?').toLowerCase()));
  return box;
}

/**
 * A site's tile: a link that opens the site, or a plain tile where the address is not a web address. It carries
 * its jump `code`, which shows while the codes do. `details` sit between the name and the code (the list view's
 * address and description).
 */
export function tile(
  doc: Document,
  site: Site,
  index: number,
  code: string,
  icon: HTMLElement,
  details: readonly HTMLElement[] = [],
): HTMLElement {
  const web = isWebAddress(site.url);
  const node = web ? make(doc, 'a', 'ob-tile') : make(doc, 'div', 'ob-tile');
  if (node instanceof HTMLAnchorElement) {
    node.href = site.url;
    node.rel = 'noopener noreferrer';
  }
  if (site.description) node.title = site.description;
  node.dataset['index'] = String(index);
  node.dataset['code'] = code;
  const hint = make(doc, 'span', 'ob-code', code);
  hint.setAttribute('aria-hidden', 'true');
  node.append(icon, make(doc, 'span', 'ob-name', site.name), ...details, hint);
  return node;
}
