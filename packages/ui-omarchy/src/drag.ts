import type { Group, Library } from '@omaboard/core';

/**
 * What the mouse has in hand on this page: a site or a group. Drag and drop is one gesture across three places (the
 * tiles, the groups pane, the second pane), so the board holds the one drag they share. It is page state only: it is
 * never stored, and it ends with the drag. The browser's own data transfer carries nothing but a label, so that a drag
 * is a drag in every browser (Firefox starts none without data) and a link or text dropped from elsewhere is no drag
 * of ours.
 */
export class Drag {
  /** The id of the site being dragged, or `null`. */
  site: string | null = null;
  /** The id of the group being dragged, or `null`. */
  group: string | null = null;

  /** Whether the page has a drag in hand. */
  get active(): boolean {
    return this.site !== null || this.group !== null;
  }

  /** Starts a drag of a site or of a group; `label` is the text the browser carries along (a name, as text). */
  start(event: DragEvent, what: { readonly site: string } | { readonly group: string }, label: string): void {
    this.site = 'site' in what ? what.site : null;
    this.group = 'group' in what ? what.group : null;
    const transfer = event.dataTransfer;
    if (!transfer) return;
    transfer.effectAllowed = 'move';
    transfer.setData('text/plain', label);
  }

  end(): void {
    this.site = null;
    this.group = null;
  }
}

/** Marks `node` as the place the drag would drop, and clears the mark from every other node under `root`. */
export function markDrop(root: ParentNode, node: Element | null): void {
  for (const other of root.querySelectorAll('[data-drop]')) if (other !== node) other.removeAttribute('data-drop');
  node?.setAttribute('data-drop', '');
}

/**
 * Marks `node` (a tile, the new site tile, or the pane itself) as the place the drag would drop, and clears the mark
 * from the pane and everything in it. A drop on a pane's free space marks the pane.
 */
export function markPane(pane: Element, node: Element | null): void {
  pane.removeAttribute('data-drop');
  markDrop(pane, node);
}

/** What a drop on a pane asks of the library: the group the site goes to (`null`: it stays in its own) and its place there. */
export interface Place {
  readonly group: string | null;
  readonly to: number;
}

/** What a drop landed on in a pane: a tile (its index), the new site tile (`end`), or the pane's free space (`null`). */
export type Over = number | 'end' | null;

/**
 * Where dropping `site` on the pane of `target` would put it, or `null` when the drop would change nothing. In its own
 * group the site takes the place of the tile it fell on; in another group it goes before that tile; on the new site
 * tile it goes to the end. On the free space of a pane it goes to the end of another group, and stays where it is in
 * its own.
 */
export function placeOf(library: Library, site: string, target: Group | undefined, over: Over): Place | null {
  const source = library.groups.find((group) => group.sites.some((entry) => entry.id === site));
  if (!source || !target) return null;
  if (source.id === target.id) {
    const from = source.sites.findIndex((entry) => entry.id === site);
    const to = over === 'end' ? target.sites.length - 1 : over;
    return to === null || to === from ? null : { group: null, to };
  }
  return { group: target.id, to: over === null || over === 'end' ? target.sites.length : Math.min(over, target.sites.length) };
}

/** What a drag is over in a pane: the tile or the new site tile under the pointer, or nothing. */
export function overOf(target: EventTarget | null): { readonly over: Over; readonly node: Element | null } {
  const node = (target as Element | null)?.closest?.('.ob-tile, .ob-add') ?? null;
  if (!node) return { over: null, node: null };
  return { over: node.classList.contains('ob-add') ? 'end' : Number((node as HTMLElement).dataset['index']), node };
}
