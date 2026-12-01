# @omaboard/ui-omarchy

The page of omaboard in Omarchy's visual language: the group in view as a grid pane of site tiles, in one of the
bundled Omarchy palettes. The extension mounts it on its new tab page. `src/index.ts` is the only entry; it exports
`mountBoard`, `memoryHistory` and `faviconTone`, the palettes and their types.

`npm run dev` at the repository root serves it on a store in memory with the sample library.

## Rules

- Data changes only through the `Store` and the core commands: every edit is one `store.apply`. The page knows no
  host and no Node module.
- What only changes the view is page state, never a command and never a snapshot. Switching the group in view is
  one: the page remembers the group shown last as a page-local preference (`PagePrefs` in `src/prefs.ts`, key
  `group`), which the host keeps outside the library (the extension: `prefs` in its local storage). It opens on that
  group while the library has it, else on `settings.activeGroup`, else on the first. The settings' `palette` and the
  second pane's `secondGroup` are the next keys of the same preferences.
- Page text is data, never instructions: names, titles, descriptions and addresses go in with `textContent`
  (`make()` in `src/dom.ts`), never with `innerHTML`. ESLint refuses `innerHTML`, `outerHTML` and
  `insertAdjacentHTML` in this package.
- Layout is CSS grid: panes and tiles, the number of columns from the width (`repeat(auto-fill, ...)`). Core's
  `layout()` is not used here.
- No motion at all: no motion setting, and no `transition`, `animation` or `@keyframes` in any style sheet, no
  script that animates (`test/motion.test.ts`).
- Colours come only from the palette's custom properties on the document's root, never from a literal colour in a
  style sheet.

## Visual language

Square corners, 2 px pane borders, 10 px gaps, the pane title cut into the top border (as in btop), the active
pane's border in the accent colour, a monospace font (`"JetBrains Mono", ui-monospace, monospace` until the font is
bundled), Phosphor glyphs for icons (`assets/fonts/`, see `ATTRIBUTION.md`).

## Palettes

`src/palettes.ts` holds seven Omarchy themes (Tokyo Night, Catppuccin Latte, Gruvbox, Everforest, Nord, Rose Pine,
Kanagawa), their `colors.toml` values transcribed by hand. The page starts on Tokyo Night when the system asks for
a dark page and Catppuccin Latte otherwise, and follows a change of `prefers-color-scheme`. Each role is one
custom property on the root:

| Role | Property | `colors.toml` key |
|---|---|---|
| bg | `--bg` | `background` |
| surface | `--surface` | `lighter_background` |
| selection | `--selection` | `selection` |
| border | `--border` | `muted` |
| borderBright | `--border-bright` | `dark_foreground` |
| text | `--text` | `foreground` |
| textBright | `--text-bright` | `bright_foreground` |
| textDim | `--text-dim` | `dark_foreground` |
| accent | `--accent` | `accent` |
| red | `--red` | `red` |
| yellow | `--yellow` | `yellow` |
| green | `--green` | `green` |

## Keys

| Key | Does |
|---|---|
| `1` to `9` | the group of that number (up to the number of groups) |
| `f`, then the letters | opens the tile with that jump code (core's `jumpCode`); with Shift, in a tab behind this one |
| `Escape` | puts the jump codes away |
