import { LAYOUTS } from '@omaboard/core';
import type { Layout, Site } from '@omaboard/core';
import { make } from './dom';
import { isWebAddress } from './tiles';
import './views.css';

/**
 * The three views of a group's pane: `grid` (tiles), `list` (a row per site: icon, name, address, description, key)
 * and `compact` (small tiles). Which one shows is the library's `settings.layout`; this module only draws it.
 */

/** The view the `v` key brings next: grid, then list, then compact, then grid again. */
export function nextLayout(layout: Layout): Layout {
  return LAYOUTS[(LAYOUTS.indexOf(layout) + 1) % LAYOUTS.length] as Layout;
}

/** The three names in the pane's top border, the one in view in the accent. They are buttons: a click is a `v`. */
export function viewSwitch(doc: Document, current: Layout): HTMLButtonElement[] {
  return LAYOUTS.map((layout) => {
    const button = make(doc, 'button', 'ob-view', layout);
    button.type = 'button';
    button.dataset['layout'] = layout;
    button.setAttribute('aria-pressed', String(layout === current));
    return button;
  });
}

/** The labels over the columns of the list view; the first column holds the icons and has none. */
export function listHeader(doc: Document): HTMLElement {
  const header = make(doc, 'div', 'ob-list-header');
  header.dataset['part'] = 'list-header';
  header.setAttribute('aria-hidden', 'true');
  header.append(make(doc, 'span'), ...['name', 'address', 'description', 'key'].map((label) => make(doc, 'span', '', label)));
  return header;
}

/** A site's address as the list shows it: the host and path of a web address, without the scheme, else the text as is. */
export function shownAddress(url: string): string {
  if (!isWebAddress(url)) return url;
  const { host, pathname } = new URL(url);
  return host + (pathname === '/' ? '' : pathname.replace(/\/$/, ''));
}

/**
 * The lines the grid view adds to a tile (the drawing's Start frame): the site's address under its name, and its
 * description under both, in two lines at most. A site with no description gets no description element, so its
 * tile takes no line for one. Both are text.
 */
export function gridDetails(doc: Document, site: Site): HTMLElement[] {
  const address = make(doc, 'span', 'ob-address', shownAddress(site.url));
  return site.description ? [address, make(doc, 'span', 'ob-description', site.description)] : [address];
}

/** The address and the description of a site, the two columns the list adds to a tile. Both are text. */
export function listDetails(doc: Document, site: Site): HTMLElement[] {
  return [make(doc, 'span', 'ob-address', shownAddress(site.url)), make(doc, 'span', 'ob-description', site.description)];
}
