/**
 * The omaboard icon: four tiles in a 2 x 2 grid, the top-left one filled and the other three drawn as outlines
 * (the page "Extension icon" of the design file, option A). Every size from the drawing is a multiple of 16, and
 * so every edge falls on a whole pixel: the icon is drawn with filled rectangles only, with no smoothing.
 *
 * `scripts/draw-icons.mjs` draws the PNG files of the manifest with the same numbers; a test holds the two together.
 */

/** The sizes the manifest names. */
export const ICON_SIZES = [16, 32, 48, 128] as const;

/** The green of Omarchy's own extension icons: the only colour of the files in the manifest's `icons`. */
export const INK = '#9ECE6A';

/** A rectangle in pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Every rectangle the ink fills at `size` (a multiple of 16): the top-left tile whole, and the other three as four
 * strips each. The margin and the gap are an eighth of the size, a tile five sixteenths and the outline a sixteenth
 * (128 px: 16, 40 and 8; 16 px: 2, 5 and 1).
 */
export function inkBoxes(size: number): Box[] {
  return [...filledBoxes(size), ...outlineBoxes(size)];
}

/** The size checked, and the lengths the drawing is made of at it. */
function measures(size: number): { margin: number; tile: number; line: number } {
  if (!Number.isInteger(size) || size < 16 || size % 16 !== 0) throw new RangeError(`no icon of ${String(size)} px`);
  return { margin: size / 8, tile: (size * 5) / 16, line: size / 16 };
}

/** The boxes of the filled tile, the top-left one: the whole tile. */
export function filledBoxes(size: number): Box[] {
  const { margin, tile } = measures(size);
  return [{ x: margin, y: margin, width: tile, height: tile }];
}

/** The boxes of the three hollow tiles: four strips each. */
export function outlineBoxes(size: number): Box[] {
  const { margin, tile, line } = measures(size);
  const boxes: Box[] = [];
  for (const [column, row] of [
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    const x = margin + column * (tile + margin);
    const y = margin + row * (tile + margin);
    boxes.push(
      { x, y, width: tile, height: line },
      { x, y: y + tile - line, width: tile, height: line },
      { x, y: y + line, width: line, height: tile - 2 * line },
      { x: x + tile - line, y: y + line, width: line, height: tile - 2 * line },
    );
  }
  return boxes;
}

/** The part of a canvas context the icon is drawn with. */
export interface Surface {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, width: number, height: number): void;
  getImageData(x: number, y: number, width: number, height: number): ImageData;
}

/** A blank surface of `size` x `size` pixels. */
export type MakeSurface = (size: number) => Surface;

/**
 * The three colours of the toolbar icon, roles of the palette: the accent of the filled tile, the text colour the
 * hollow tiles are outlined in (as the drawing has it), and the background.
 */
export interface Colours {
  readonly accent: string;
  readonly bg: string;
  readonly text: string;
}

/** Draws the icon on `surface`: `bg` over the whole of it, the filled tile in `accent`, the outlined ones in `text`. */
export function drawIcon(surface: Surface, size: number, { accent, bg, text }: Colours): void {
  surface.fillStyle = bg;
  surface.fillRect(0, 0, size, size);
  surface.fillStyle = accent;
  for (const box of filledBoxes(size)) surface.fillRect(box.x, box.y, box.width, box.height);
  surface.fillStyle = text;
  for (const box of outlineBoxes(size)) surface.fillRect(box.x, box.y, box.width, box.height);
}

/** What the toolbar icon is drawn at: the two sizes the toolbar asks for, at one and at two pixels per point. */
export const TOOLBAR_SIZES = [16, 32] as const;

/** The toolbar icon in `colours`, by size, ready for `chrome.action.setIcon`. */
export function toolbarImages(colours: Colours, make: MakeSurface): Record<number, ImageData> {
  return Object.fromEntries(
    TOOLBAR_SIZES.map((size) => {
      const surface = make(size);
      drawIcon(surface, size, colours);
      return [size, surface.getImageData(0, 0, size, size)];
    }),
  );
}
