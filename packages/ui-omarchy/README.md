# @omaboard/ui-omarchy

The page of omaboard in Omarchy's visual language: the group in view as a grid pane of site tiles, in one of the
bundled Omarchy palettes, as a grid, a list or compact tiles. The extension mounts it on its new tab page. `src/index.ts` is the only entry; it exports
`mountBoard`, `memoryHistory` and `faviconTone`, the palettes and their types.

`npm run dev` at the repository root serves it on a store in memory with the sample library.

## Rules

- Data changes only through the `Store` and the core commands: every edit is one `store.apply`. The page knows no
  host and no Node module.
- What only changes the view is page state, never a command and never a snapshot. Switching the group in view is
  one: the page remembers the group shown last as a page-local preference (`PagePrefs` in `src/prefs.ts`, key
  `group`), which the host keeps outside the library (the extension: `prefs` in its local storage). It opens on that
  group while the library has it, else on `settings.activeGroup`, else on the first. The settings' `palette` and the
  second pane's `secondGroup` (an id, or null once that group is gone) and `split` (`auto`, `on` or `off`) are the next keys of the same preferences.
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
pane's border in the accent colour, a monospace font (the theme's font where the native host names one, otherwise the
bundled JetBrains Mono, then `ui-monospace, monospace`), Phosphor glyphs for icons (`assets/fonts/`, see
`ATTRIBUTION.md`), and in the brand icon mode the Simple Icons marks (`assets/brands/`) drawn in the palette's text
colour only.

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
| `shift` and `1` to `8` | while two panes show: puts that group in the second pane (the physical key, so any layout); `1` to `9` keep the first pane. The mouse: a shift-click on the group, its ◨ button, or a drag onto either pane |
| `tab` | while two panes show, outside edit mode: moves the focus between the two panes; the jump codes act on the pane with the focus |
| `p` | the split view: auto (two panes from 2800 CSS px), on (two panes at any width), off (one pane); a page-local preference, never a command |
| `Escape` | puts the jump codes away |
| `e` | turns edit mode on or off (the pane is drawn in the yellow); see Editing sites |
| `n` | opens the new site window in the group in view |
| `v` | the next view: grid, list, compact, grid; runs `settings.set` with the new `layout` (one snapshot, one undo) |
| `t` | the focus to the to-do pane: its first to-do, or the new to-do line when there is none |

With the focus in the to-do pane: `Up`, `Down`, `Home` and `End` move between the to-dos and the new to-do line;
`Enter` or `Space` toggles a to-do (`todo.toggle`); `Delete` or `Backspace` removes it (`todo.remove`); `Escape`
leaves the pane. On the new to-do line `Enter` opens the entry; there `Enter` adds the to-do (`todo.add`) and keeps
the entry open, `Escape` closes it.

## Views

`settings.layout` is a library field: it picks how the pane draws the group, and it travels with the library. The
pane's grid carries it as `data-layout`, and each view is its own CSS grid (`src/views.css`): `grid` tiles, `list`
a row per site (icon, name, address, description, key) under a header, `compact` smaller tiles. The three names sit
in the pane's top border, the one in view in the accent; a click on one is the same change as `v`.

## The second pane

The split view: a second sites pane sits beside the first, the two-group frame of the drawing (`src/second.ts`,
`src/second.css`). The page-local preference `split` decides whether it shows: `auto` (the default) from 2800 CSS px (`(min-width: 2800px)`, `BoardOptions.wide` in tests), `on` at any width (the two panes share the space and each draws the columns its own width gives), `off` never. The `p` key and the settings window (under view) change it. It shows the group named by the page-local
preference `secondGroup` and draws through the same tile and view code as the first (`siteTiles` in `src/sites.ts`),
so both show the view the library holds. Deleting that group sets the preference to null. Which pane has the focus is
page state only: the pane without it has the quiet border and a dim title ending in `tab to focus`, and a reload or a
narrow page starts on the first pane. Edit mode takes the focus back to the first pane and `tab` is the group editor's
there.

Between the panes, by the mouse: in edit mode a tile of either pane is dragged onto the other pane. On a tile it goes
before that tile, on the pane's free space or its grid to the end of that group: one `site.move`, one snapshot, one
undo (a tile dropped in its own pane takes the place of the tile it falls on, as in the first). Drag is edit mode
only, as everywhere else on the page: outside it the tiles are links, and a slip of the mouse must not rewrite the
library. A group dragged from the groups pane onto either pane is shown there (page state, no command): the first pane
as a click on the group does, the second as `shift` and a number does, and a shift-click on the group does the same.
Both panes draw the same accent outline on the pane the drag is over. By the keys: `m`, then `tab`.

## Editing sites

`src/edit.ts` (edit mode, the cursor, a tile in hand, the inline confirmation) and `src/site-window.ts` (the floating
window that adds or edits a site), styled in `src/edit.css`. Every edit is one `store.apply` of a core library
command (`site.add`, `site.update`, `site.move`, `site.remove`), the first of it with `alone` so one undo takes the whole
edit back; an edit of two commands (fields and group in the window) passes `alone` to the first only. Edit mode, the
cursor and a tile in hand are page state, never a command.

| In edit mode | |
|---|---|
| arrows | the cursor; the tile in hand, a row at a time by the columns the grid draws |
| `Enter` | takes the tile under the cursor in hand; again drops it (`site.move`) |
| `m`, then a number | sends the site to the end of that group |
| `m`, then `tab` | while two panes show: sends the site to the end of the other pane's group |
| `r` | edits the site in the window |
| `x`, then `x` | deletes the site after an inline red confirmation; any other key cancels |
| `Escape` | cancels what is in hand or asked, else leaves edit mode |

The window shows every problem core names next to its field. The favicon icon mode asks the host for the optional
`favicon` permission (`FaviconSource.allow()`) in the click that selects it, and is selected only when it is given.

## The clock and the to-dos

The column at the right (`src/side.ts`, `src/side.css`) holds the clock pane above the to-do pane, as the drawing's
Start frame does. The clock (`src/clock.ts`) shows the time, the day, the date and the ISO week from a time source
the page is given (`BoardOptions.now`, the system clock when left out). It has no seconds, no weather and no
network call: it draws once a minute and again when the page becomes visible. The to-dos (`src/todos.ts`) are the
library's `todos`, changed only by `todo.add`, `todo.toggle` and `todo.remove` through the store.
