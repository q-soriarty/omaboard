import { toolbarImages } from './icon';
import type { MakeSurface } from './icon';

/** The part of `chrome.action` the toolbar icon needs. */
export interface ActionApi {
  setIcon(details: { imageData: Record<number, ImageData> }): Promise<void>;
}

/** What a page tells the service worker when its colours change: the resolved `--accent` and `--bg`, as `#rrggbb`. */
export interface ColoursMessage {
  readonly kind: 'colours';
  readonly accent: string;
  readonly bg: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Redraws the toolbar icon for a message of colours: the palette's background with the tiles in its accent. Whether
 * the message was one. A message that is not, or carries anything but two `#rrggbb` colours, changes nothing.
 */
export function followColours(message: unknown, action: ActionApi, make: MakeSurface): boolean {
  const colours = message as Partial<ColoursMessage> | null;
  if (colours?.kind !== 'colours') return false;
  const { accent, bg } = colours;
  if (typeof accent !== 'string' || typeof bg !== 'string' || !HEX.test(accent) || !HEX.test(bg)) return false;
  // the icon is a courtesy: a refusal of the browser must not break the worker
  void action.setIcon({ imageData: toolbarImages({ accent, bg }, make) }).catch(() => undefined);
  return true;
}

/** The part of the document the colours are read from: its root element and the window that resolves its style. */
export interface ColourSource {
  readonly documentElement: HTMLElement;
  readonly defaultView: {
    getComputedStyle(element: Element): { getPropertyValue(name: string): string };
    MutationObserver: typeof MutationObserver;
  } | null;
}

/** The accent and the background the page resolved for its roles, when both are `#rrggbb`. */
export function readColours(source: ColourSource): { accent: string; bg: string } | undefined {
  const style = source.defaultView?.getComputedStyle(source.documentElement);
  const accent = style?.getPropertyValue('--accent').trim();
  const bg = style?.getPropertyValue('--bg').trim();
  return accent !== undefined && bg !== undefined && HEX.test(accent) && HEX.test(bg) ? { accent, bg } : undefined;
}

/**
 * Tells `send` the page's colours now and whenever the root element's style or palette attributes change (the page
 * paints a palette as custom properties on it). The same colours are sent once. Returns the function that stops it.
 */
export function reportColours(source: ColourSource, send: (message: ColoursMessage) => Promise<unknown>): () => void {
  let last = '';
  const report = (): void => {
    const colours = readColours(source);
    if (!colours || `${colours.accent}${colours.bg}` === last) return;
    last = `${colours.accent}${colours.bg}`;
    // no worker to hear it (the page in a preview, a worker that is starting) is no reason to fail
    void Promise.resolve()
      .then(() => send({ kind: 'colours', ...colours }))
      .catch(() => undefined);
  };
  report();
  const Observer = source.defaultView?.MutationObserver;
  if (!Observer) return () => undefined;
  const observer = new Observer(report);
  observer.observe(source.documentElement, { attributes: true, attributeFilter: ['style', 'data-palette', 'data-mode'] });
  return () => observer.disconnect();
}
