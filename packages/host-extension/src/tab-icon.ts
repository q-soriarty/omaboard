import { drawIcon } from './icon';
import type { Colours, Surface } from './icon';
import type { ColoursMessage } from './toolbar';

/** The size of the tab icon: the browser draws it at 16 px, and at 32 px on a screen of two pixels to the point. */
export const TAB_ICON_SIZE = 32;

/** A surface the page can read back as an image: a 2D canvas context does, through its canvas. */
export interface TabSurface extends Surface {
  readonly canvas: { toDataURL(type: string): string };
}

/** A blank surface of `size` x `size` pixels; nothing where the page cannot draw one. */
export type MakeTabSurface = (size: number) => TabSurface | undefined;

/** The part of the document the icon is set on: the link of its head. */
export interface IconDocument {
  querySelector(selector: string): Element | null;
  createElement(tag: string): Element;
  readonly head: { append(node: Element): void };
}

/** The tab icon in `colours` as a PNG data URL, with the geometry of the toolbar icon; nothing where `make` has no canvas. */
export function tabIconUrl(colours: Colours, make: MakeTabSurface): string | undefined {
  const surface = make(TAB_ICON_SIZE);
  if (!surface) return undefined;
  drawIcon(surface, TAB_ICON_SIZE, colours);
  return surface.canvas.toDataURL('image/png');
}

/** A 2D canvas of the page. The icon is whole-pixel rectangles, so it is crisp. */
export function pageSurface(doc: Document): MakeTabSurface {
  return (size) => {
    const canvas = doc.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas.getContext('2d') ?? undefined;
  };
}

/**
 * Draws the tab icon in the colours of each message on the page's `link[rel=icon]` (made when the page has none).
 * Nothing leaves the page: the address is a data URL. The same colours are drawn once.
 */
export function followTabIcon(doc: IconDocument, make: MakeTabSurface): (message: ColoursMessage) => void {
  let last = '';
  return ({ accent, bg, text }) => {
    const seen = `${accent}${bg}${text}`;
    if (seen === last) return;
    const href = tabIconUrl({ accent, bg, text }, make);
    if (!href) return;
    last = seen;
    let link = doc.querySelector('link[rel~="icon"]');
    if (!link) {
      link = doc.createElement('link');
      link.setAttribute('rel', 'icon');
      doc.head.append(link);
    }
    link.setAttribute('type', 'image/png');
    link.setAttribute('sizes', `${String(TAB_ICON_SIZE)}x${String(TAB_ICON_SIZE)}`);
    link.setAttribute('href', href);
  };
}
