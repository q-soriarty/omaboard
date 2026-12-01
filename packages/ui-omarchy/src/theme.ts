import { THEME_KEYS, defaultPalette } from './palettes';
import type { Painting, ThemeColors, ThemeKey } from './palettes';

/**
 * The Omarchy theme, as a host reports it. The page knows no host: whoever mounts it gives a `ThemeHost`, the one
 * seam to wherever the theme comes from (in the extension, a native messaging host that reads the active theme from
 * the user's home folder). Without one the page keeps the bundled palette of the colour scheme.
 */
export interface ThemeHost {
  /**
   * Asks for the active theme. The answer is an object with the theme's `name`, its `colors` (the keys of its
   * `colors.toml`, each a `#rgb`, `#rrggbb` or `#rrggbbaa`), its `font` family or null, and optionally its `mode`.
   * It rejects, with a reason in its message, when nothing answers; the page shows that reason as text.
   */
  ask(): Promise<unknown>;
}

/** A theme the host reported and the page accepted: what to paint and the font to set. */
export interface Theme extends Painting {
  /** The font family the theme names, or null when it names none. */
  readonly font: string | null;
}

/** What the page can say about its theme host. */
export type ThemeStatus =
  /** The page was given no host (the preview, the dev server). */
  | { readonly kind: 'none' }
  /** The palette preference is a bundled palette, so the host is not asked. */
  | { readonly kind: 'idle' }
  /** Asked, no answer yet. */
  | { readonly kind: 'asking' }
  /** The host answered with a theme the page uses. */
  | { readonly kind: 'connected'; readonly name: string }
  /** The host did not answer, or its answer was no usable theme: the bundled palette is painted. `why` says it. */
  | { readonly kind: 'absent'; readonly why: string };

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** The colours without which a theme is not usable; any other the theme lacks is taken from the bundled palette. */
const NEEDED: readonly ThemeKey[] = ['background', 'foreground', 'accent'];
/** A longest family name worth believing. */
const LONGEST_FONT = 200;

/** `#rgb`, `#rrggbb` or `#rrggbbaa` as `#rrggbb` in lower case (a colour with alpha is drawn opaque), or undefined. */
export function normaliseHex(value: unknown): string | undefined {
  if (typeof value !== 'string' || !HEX.test(value)) return undefined;
  const digits = value.slice(1).toLowerCase();
  if (digits.length === 3) return `#${[...digits].map((digit) => digit + digit).join('')}`;
  return `#${digits.slice(0, 6)}`;
}

/** Dark when the colour is nearer black than white, by its relative luminance. */
function isDark(hex: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.5;
}

/** The font family a report names: a plain, short name, else null. */
function familyOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const family = value.trim();
  // eslint-disable-next-line no-control-regex -- a name with a control character is no font name
  return family !== '' && family.length <= LONGEST_FONT && !/[\u0000-\u001f\u007f]/.test(family) ? family : null;
}

/**
 * The theme in a host's answer, or undefined when the answer is not one. A theme needs `background`, `foreground` and
 * `accent` as hex colours; any other colour it lacks comes from the bundled palette of its mode. The mode is the
 * answer's own when it says `dark` or `light`, else it follows the background's lightness.
 */
export function themeFromReport(report: unknown): Theme | undefined {
  if (typeof report !== 'object' || report === null) return undefined;
  const { name, colors, font, mode } = report as Record<string, unknown>;
  if (typeof colors !== 'object' || colors === null) return undefined;
  const given = colors as Record<string, unknown>;
  const background = normaliseHex(given['background']);
  if (NEEDED.some((key) => normaliseHex(given[key]) === undefined) || background === undefined) return undefined;
  const dark = mode === 'dark' || mode === 'light' ? mode === 'dark' : isDark(background);
  const fallback = defaultPalette(dark).colors;
  const resolved = Object.fromEntries(THEME_KEYS.map((key) => [key, normaliseHex(given[key]) ?? fallback[key]])) as ThemeColors;
  return {
    id: 'omarchy',
    name: typeof name === 'string' && name.trim() !== '' ? name.trim() : 'omarchy',
    mode: dark ? 'dark' : 'light',
    colors: resolved,
    font: familyOf(font),
  };
}

const STYLE_PART = 'theme-font';
const FACE = 'omaboard-theme';
const BUNDLED = '"JetBrains Mono"';

/** `text` as the inside of a CSS string. */
const cssString = (text: string): string => text.replace(/[\\"]/g, '\\$&');

/**
 * Sets the font family on the page: `--font` on the root names the theme's font first, then the bundled JetBrains Mono.
 * The family is also declared as an `@font-face` face, regular and bold, whose source is the installed font
 * (`local()`); the plain family name stays in the stack behind it for a system that matches fonts by family only.
 * `null` takes it all away again.
 */
export function applyFont(doc: Document, family: string | null): void {
  const root = doc.documentElement;
  const head = doc.head;
  const old = head.querySelector<HTMLStyleElement>(`style[data-part="${STYLE_PART}"]`);
  if (family === null) {
    old?.remove();
    root.style.removeProperty('--font');
    return;
  }
  const name = cssString(family);
  const style = old ?? doc.createElement('style');
  style.dataset['part'] = STYLE_PART;
  style.textContent =
    `@font-face { font-family: "${FACE}"; font-weight: 400; src: local("${name}"), local("${name} Regular"); }\n` +
    `@font-face { font-family: "${FACE}"; font-weight: 700; src: local("${name} Bold"), local("${name}-Bold"); }\n`;
  if (!old) head.append(style);
  root.style.setProperty('--font', `"${FACE}", "${name}", ${BUNDLED}`);
}

/**
 * The page's link to its theme host: asks, keeps the last answer, and says what it knows. The palette preference
 * decides whether the host is wanted at all; `changed` hears every answer, so the page paints again.
 */
export class ThemeLink {
  private theme: Theme | undefined;
  private status: ThemeStatus = { kind: 'asking' };
  /** The number of the question the answer is waited for: an older answer than the last question is dropped. */
  private asked = 0;

  constructor(
    private readonly host: ThemeHost | undefined,
    /** Whether the palette preference asks for the Omarchy theme. */
    private readonly wanted: () => boolean,
    private readonly changed: () => void,
  ) {}

  /** What the page can say about the host now. */
  state(): ThemeStatus {
    if (!this.host) return { kind: 'none' };
    return this.wanted() ? this.status : { kind: 'idle' };
  }

  /** The theme to paint: the host's, while it is wanted and has answered. */
  painting(): Theme | undefined {
    return this.host && this.wanted() ? this.theme : undefined;
  }

  /** Asks the host for the theme, when there is one and the preference wants it. */
  ask(): void {
    const host = this.host;
    if (!host || !this.wanted()) return;
    this.asked += 1;
    const question = this.asked;
    // a theme already in use stays until the answer comes: asking again must not blink the page
    if (!this.theme) this.status = { kind: 'asking' };
    Promise.resolve()
      .then(() => host.ask())
      .then(
        (report) => {
          if (question !== this.asked) return;
          const theme = themeFromReport(report);
          this.theme = theme;
          this.status = theme ? { kind: 'connected', name: theme.name } : { kind: 'absent', why: 'the host answered without the colours of a theme' };
          this.changed();
        },
        (error: unknown) => {
          if (question !== this.asked) return;
          this.theme = undefined;
          this.status = { kind: 'absent', why: error instanceof Error && error.message !== '' ? error.message : 'no answer' };
          this.changed();
        },
      );
  }
}
