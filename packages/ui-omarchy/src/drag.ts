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
