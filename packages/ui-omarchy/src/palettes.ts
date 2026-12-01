/**
 * The bundled palettes: seven Omarchy themes, their `colors.toml` values transcribed by hand (hex in lower case),
 * so the page reads no file at run time. Only the keys the roles below use are kept.
 *
 * Source: `/usr/share/omarchy/themes/<id>/colors.toml` of an Omarchy install.
 */

/** The keys of an Omarchy theme's `colors.toml` that the page uses. */
export const THEME_KEYS = [
  'background',
  'lighter_background',
  'selection',
  'muted',
  'dark_foreground',
  'foreground',
  'bright_foreground',
  'accent',
  'red',
  'yellow',
  'green',
] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

/** A theme's colours, by their `colors.toml` key: a `#rrggbb` each. */
export type ThemeColors = Readonly<Record<ThemeKey, string>>;

/**
 * What the page paints, by role. Each role is one CSS custom property on the document's root (`--bg`, `--surface`,
 * `--selection`, `--border`, `--border-bright`, `--text`, `--text-bright`, `--text-dim`, `--accent`, `--red`, `--yellow`,
 * `--green`).
 */
export const ROLES = [
  'bg',
  'surface',
  'selection',
  'border',
  'borderBright',
  'text',
  'textBright',
  'textDim',
  'accent',
  'red',
  'yellow',
  'green',
] as const;
export type Role = (typeof ROLES)[number];

/**
 * Which `colors.toml` key fills each role. `muted` is the colour Omarchy draws inactive borders and quiet text in;
 * `dark_foreground` is the theme's dim text (comments, hints), one step past `muted` towards the text, so it also
 * draws a border that must stand out (a tile under the pointer). `lighter_background` is the theme's raised
 * background: a shade off `background` towards the text in a dark theme and towards grey in a light one.
 * `selection` is the theme's selection background, which the drawing outlines the tiles in; `bright_foreground` is its
 * strongest text, for names.
 */
export const ROLE_KEYS: Readonly<Record<Role, ThemeKey>> = {
  bg: 'background',
  surface: 'lighter_background',
  selection: 'selection',
  border: 'muted',
  borderBright: 'dark_foreground',
  text: 'foreground',
  textBright: 'bright_foreground',
  textDim: 'dark_foreground',
  accent: 'accent',
  red: 'red',
  yellow: 'yellow',
  green: 'green',
};

export const PALETTE_IDS = ['tokyo-night', 'catppuccin-latte', 'gruvbox', 'everforest', 'nord', 'rose-pine', 'kanagawa'] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];

export interface Palette {
  /** The theme's folder name in Omarchy. */
  readonly id: PaletteId;
  readonly name: string;
  /** The theme's `mode`: whether it is a dark or a light theme. */
  readonly mode: 'dark' | 'light';
  readonly colors: ThemeColors;
}

export const PALETTES: readonly Palette[] = [
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    mode: 'dark',
    colors: {
      background: '#1a1b26',
      lighter_background: '#24283b',
      selection: '#292e42',
      muted: '#414868',
      dark_foreground: '#565f89',
      foreground: '#a9b1d6',
      bright_foreground: '#c0caf5',
      accent: '#7aa2f7',
      red: '#f7768e',
      yellow: '#e0af68',
      green: '#9ece6a',
    },
  },
  {
    id: 'catppuccin-latte',
    name: 'Catppuccin Latte',
    mode: 'light',
    colors: {
      background: '#eff1f5',
      lighter_background: '#dce0e8',
      selection: '#ccd0da',
      muted: '#acb0be',
      dark_foreground: '#9ca0b0',
      foreground: '#4c4f69',
      bright_foreground: '#4c4f69',
      accent: '#1e66f5',
      red: '#d20f39',
      yellow: '#df8e1d',
      green: '#40a02b',
    },
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox',
    mode: 'dark',
    colors: {
      background: '#282828',
      lighter_background: '#3c3836',
      selection: '#504945',
      muted: '#665c54',
      dark_foreground: '#7c6f64',
      foreground: '#d4be98',
      bright_foreground: '#d4be98',
      accent: '#7daea3',
      red: '#ea6962',
      yellow: '#d8a657',
      green: '#a9b665',
    },
  },
  {
    id: 'everforest',
    name: 'Everforest',
    mode: 'dark',
    colors: {
      background: '#2d353b',
      lighter_background: '#343f44',
      selection: '#3d484d',
      muted: '#475258',
      dark_foreground: '#4f585e',
      foreground: '#d3c6aa',
      bright_foreground: '#d3c6aa',
      accent: '#7fbbb3',
      red: '#e67e80',
      yellow: '#dbbc7f',
      green: '#a7c080',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    mode: 'dark',
    colors: {
      background: '#2e3440',
      lighter_background: '#3b4252',
      selection: '#434c5e',
      muted: '#4c566a',
      dark_foreground: '#667080',
      foreground: '#d8dee9',
      bright_foreground: '#d8dee9',
      accent: '#81a1c1',
      red: '#bf616a',
      yellow: '#ebcb8b',
      green: '#a3be8c',
    },
  },
  {
    id: 'rose-pine',
    name: 'Rose Pine',
    mode: 'light',
    colors: {
      background: '#faf4ed',
      lighter_background: '#f2e9e1',
      selection: '#dfdad9',
      muted: '#cecacd',
      dark_foreground: '#9893a5',
      foreground: '#575279',
      bright_foreground: '#575279',
      accent: '#56949f',
      red: '#b4637a',
      yellow: '#ea9d34',
      green: '#286983',
    },
  },
  {
    id: 'kanagawa',
    name: 'Kanagawa',
    mode: 'dark',
    colors: {
      background: '#1f1f28',
      lighter_background: '#223249',
      selection: '#363646',
      muted: '#54546d',
      dark_foreground: '#727169',
      foreground: '#dcd7ba',
      bright_foreground: '#dcd7ba',
      accent: '#dcd7ba',
      red: '#c34043',
      yellow: '#c0a36e',
      green: '#76946a',
    },
  },
];

/** The palette `id`. */
export function palette(id: PaletteId): Palette {
  // every id of PALETTE_IDS has its palette (palettes.test.ts)
  return PALETTES.find((entry) => entry.id === id) as Palette;
}

/** The palette the page starts with: Tokyo Night when the system asks for a dark page, Catppuccin Latte otherwise. */
export function defaultPalette(dark: boolean): Palette {
  return palette(dark ? 'tokyo-night' : 'catppuccin-latte');
}

/** The colour of every role, from a theme's colours. */
export function roleColors(colors: ThemeColors): Readonly<Record<Role, string>> {
  return Object.fromEntries(ROLES.map((role) => [role, colors[ROLE_KEYS[role]]])) as Record<Role, string>;
}

/** The CSS custom property of a role: `borderBright` is `--border-bright`. */
export const roleProperty = (role: Role): string => `--${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/**
 * What the page paints: a bundled palette, or the colours of the Omarchy theme the native host reported (theme.ts),
 * which has `omarchy` for an id and the theme's name for its name.
 */
export interface Painting {
  readonly id: string;
  readonly name: string;
  readonly mode: 'dark' | 'light';
  readonly colors: ThemeColors;
}

/**
 * Paints `root` (the document's root element) in `chosen`: one custom property per role, its colour scheme, and
 * its id and mode as `data-palette` and `data-mode`.
 */
export function applyPalette(root: HTMLElement, chosen: Painting): void {
  const colors = roleColors(chosen.colors);
  for (const role of ROLES) root.style.setProperty(roleProperty(role), colors[role]);
  root.style.colorScheme = chosen.mode;
  root.dataset['palette'] = chosen.id;
  root.dataset['mode'] = chosen.mode;
}

/** Takes off what `applyPalette` put on `root`. */
export function clearPalette(root: HTMLElement): void {
  for (const role of ROLES) root.style.removeProperty(roleProperty(role));
  root.style.removeProperty('color-scheme');
  delete root.dataset['palette'];
  delete root.dataset['mode'];
}
