import type { LocalArea } from '@omaboard/store';
import { toolbarImages } from './icon';
import type { Colours, MakeSurface } from './icon';

/** The part of `chrome.action` the toolbar icon needs. */
export interface ActionApi {
  setIcon(details: { imageData: Record<number, ImageData> }): Promise<void>;
}

/**
 * What a page tells the service worker when its colours change: the resolved `--accent`, `--bg` and `--text`, as
 * `#rrggbb`.
 */
export interface ColoursMessage extends Colours {
  readonly kind: 'colours';
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The key under which the worker keeps the last colours in `chrome.storage.local`, beside the library and never in it. */
export const COLOURS_KEY = 'toolbarColours';

/** The three colours in `value`, when each is a `#rrggbb`; nothing otherwise. */
function coloursIn(value: unknown): Colours | undefined {
  const { accent, bg, text } = (value ?? {}) as Partial<Record<keyof Colours, unknown>>;
  for (const colour of [accent, bg, text]) if (typeof colour !== 'string' || !HEX.test(colour)) return undefined;
  return { accent, bg, text } as Colours;
}

/** The icon drawn in `colours`. The icon is a courtesy: a refusal of the browser must not break the worker. */
function draw(colours: Colours, action: ActionApi, make: MakeSurface): void {
  void action.setIcon({ imageData: toolbarImages(colours, make) }).catch(() => undefined);
}

/**
 * Redraws the toolbar icon for a message of colours: the palette's background, the filled tile in its accent and the
 * outlined ones in its text colour. Whether the message was one. A message that is not, or carries anything but three
 * `#rrggbb` colours, changes nothing. `keep` hears the colours that were drawn, so the worker can remember them.
 */
export function followColours(message: unknown, action: ActionApi, make: MakeSurface, keep?: (colours: Colours) => void): boolean {
  if ((message as { kind?: unknown } | null)?.kind !== 'colours') return false;
  const colours = coloursIn(message);
  if (!colours) return false;
  draw(colours, action, make);
  keep?.(colours);
  return true;
}

/** Remembers the colours in the extension's local storage. A write the area refuses is lost, and the worker goes on. */
export function keepColours(area: Pick<LocalArea, 'set'>): (colours: Colours) => void {
  return (colours) => {
    area.set({ [COLOURS_KEY]: colours }).catch(() => undefined);
  };
}

/**
 * Draws the icon in the colours kept last, for the start of the browser: until a page reports its colours the toolbar
 * shows the file of the manifest. Nothing kept, or anything but three `#rrggbb`, changes nothing.
 */
export async function restoreColours(area: Pick<LocalArea, 'get'>, action: ActionApi, make: MakeSurface): Promise<boolean> {
  const colours = coloursIn((await area.get([COLOURS_KEY]))[COLOURS_KEY]);
  if (!colours) return false;
  draw(colours, action, make);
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

/** The accent, background and text colours the page resolved for its roles, when all three are `#rrggbb`. */
export function readColours(source: ColourSource): Colours | undefined {
  const style = source.defaultView?.getComputedStyle(source.documentElement);
  const read = (name: string): string | undefined => style?.getPropertyValue(name).trim();
  return coloursIn({ accent: read('--accent'), bg: read('--bg'), text: read('--text') });
}

/**
 * Tells `send` the page's colours now and whenever the root element's style or palette attributes change (the page
 * paints a palette as custom properties on it). The same colours are sent once. Returns the function that stops it.
 */
export function reportColours(source: ColourSource, send: (message: ColoursMessage) => Promise<unknown>): () => void {
  let last = '';
  const report = (): void => {
    const colours = readColours(source);
    const seen = colours ? `${colours.accent}${colours.bg}${colours.text}` : '';
    if (!colours || seen === last) return;
    last = seen;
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
