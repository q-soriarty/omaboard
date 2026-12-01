import { jumpCode } from '@omaboard/core';
import type { Group, Layout } from '@omaboard/core';
import type { FaviconCache } from './favicons';
import { siteIcon, tile } from './tiles';
import { gridDetails, listDetails, listHeader } from './views';

/**
 * The children of a sites pane's grid: the tiles of `group` in the view `layout`, with the list's header over the
 * columns. Every sites pane draws through this, the group in view and the one in the second pane alike, so they show
 * the same views. Only the favicon mode asks the browser's store, and only for the sites it draws.
 */
export function siteTiles(doc: Document, group: Group | undefined, layout: Layout, favicons: FaviconCache): HTMLElement[] {
  const sites = group?.sites ?? [];
  const count = sites.length;
  const mode = group?.iconMode ?? 'phosphor';
  return [
    ...(layout === 'list' && count > 0 ? [listHeader(doc)] : []),
    ...sites.map((site, i) => {
      const favicon = (site.icon ?? mode) === 'favicon' ? favicons.get(site.url) : undefined;
      const details = layout === 'list' ? listDetails(doc, site) : layout === 'grid' ? gridDetails(doc, site) : [];
      return tile(doc, site, i, jumpCode(i, count), siteIcon(doc, site, mode, favicon), details);
    }),
  ];
}
