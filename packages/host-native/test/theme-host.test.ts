import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SAMPLE_COLORS, SAMPLE_PARSED, currentTheme, fontsConf, frame, put, run, scratch, toolbox } from './host';

const THEME = '{"type":"theme"}';

describe('omaboard-theme-host: a theme request', () => {
  it('answers with the theme name, every hex colour and the font', async () => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    put(join(home, '.config', 'fontconfig', 'fonts.conf'), fontsConf('JetBrainsMono Nerd Font'));

    const { reply, code, stderr } = await run({ input: THEME, home });

    expect(reply).toEqual({
      type: 'theme',
      name: 'catppuccin',
      mode: 'dark',
      colors: SAMPLE_PARSED,
      font: 'JetBrainsMono Nerd Font',
    });
    expect(code).toBe(0);
    expect(stderr).toBe('');
  });

  it('reports the theme mode: dark or light as the file says, a quoted or commented one too, else null', async () => {
    const ask = async (colors: string): Promise<unknown> => {
      const home = scratch();
      currentTheme(home, 'm', colors);
      return ((await run({ input: THEME, home })).reply as { mode: unknown }).mode;
    };
    expect(await ask('mode = "light"\naccent = "#111111"\n')).toBe('light');
    expect(await ask("  mode='dark'  # a dark one\naccent = \"#111111\"\n")).toBe('dark');
    expect(await ask('accent = "#111111"\nmode = "light"\r\n')).toBe('light');
    expect(await ask('accent = "#111111"\n')).toBeNull();
    expect(await ask('mode = "sepia"\naccent = "#111111"\n')).toBeNull();
    // a mode inside a table is not the theme's
    expect(await ask('accent = "#111111"\n[extra]\nmode = "light"\n')).toBeNull();
  });

  it('skips comments, other values, tables and bad hex, and reads CRLF files', async () => {
    const home = scratch();
    currentTheme(
      home,
      'crlf',
      ['a = "#111111"', '# b = "#222222"', 'c = "not a colour"', '[extra]', 'd = "#333333"', ''].join('\r\n'),
    );
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'theme', colors: { a: '#111111' } });
    expect(Object.keys((reply as { colors: object }).colors)).toEqual(['a']);
  });

  it('reads a last line with no newline, and keeps the first of a repeated key', async () => {
    const home = scratch();
    currentTheme(home, 'bare', 'x = "#000001"\nx = "#000002"\ny = "#000003"');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ colors: { x: '#000001', y: '#000003' } });
  });

  it('accepts extra fields in the request', async () => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    const { reply } = await run({ input: '{ "id": 7, "type" : "theme" }', home });
    expect(reply).toMatchObject({ type: 'theme', name: 'catppuccin' });
  });

  it('names the theme after the folder when theme.name is absent', async () => {
    const home = scratch();
    const real = join(home, '.config', 'omarchy', 'themes', 'gruvbox');
    put(join(real, 'colors.toml'), 'accent = "#d79921"\n');
    mkdirSync(join(home, '.config', 'omarchy', 'current'), { recursive: true });
    symlinkSync(real, join(home, '.config', 'omarchy', 'current', 'theme'));
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'theme', name: 'gruvbox', colors: { accent: '#d79921' } });
  });

  it('finds a user theme by name when the current folder holds none', async () => {
    const home = scratch();
    put(join(home, '.local', 'state', 'omarchy', 'current', 'theme.name'), 'mine\n');
    put(join(home, '.config', 'omarchy', 'themes', 'mine', 'colors.toml'), 'accent = "#010203"\n');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'theme', name: 'mine', colors: { accent: '#010203' } });
  });

  it('finds a packaged theme by name, from OMARCHY_PATH, when nothing else has it', async () => {
    const home = scratch();
    put(join(home, '.local', 'state', 'omarchy', 'current', 'theme.name'), 'shipped\n');
    put(join(home, 'system-omarchy', 'themes', 'shipped', 'colors.toml'), 'accent = "#0a0b0c"\n');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'theme', name: 'shipped', colors: { accent: '#0a0b0c' } });
  });

  it('does not follow a theme name that climbs out of the themes folder', async () => {
    const home = scratch();
    put(join(home, '.local', 'state', 'omarchy', 'current', 'theme.name'), '../../../../outside\n');
    put(join(home, 'outside', 'colors.toml'), 'accent = "#0a0b0c"\n');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'error' });
  });

  it('escapes JSON in the name and the font, and unescapes the XML of the font', async () => {
    const home = scratch();
    currentTheme(home, 'odd "name" \\ tab', 'accent = "#010203"\n');
    put(join(home, '.config', 'fontconfig', 'fonts.conf'), fontsConf('Fira &amp; &quot;Code&quot; &lt;1&gt;'));
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ name: 'odd "name" \\ tab', font: 'Fira & "Code" <1>' });
  });

  it('counts the length header in bytes, for a name with non-ASCII letters', async () => {
    const home = scratch();
    currentTheme(home, 'téma-ő', 'accent = "#010203"\n');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ name: 'téma-ő' });
  });
});

describe('omaboard-theme-host: the font', () => {
  it('is null when there is no fonts.conf and no fc-match', async () => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    const { reply } = await run({ input: THEME, home });
    expect(reply).toMatchObject({ type: 'theme', font: null });
  });

  it('falls back to the first family fc-match names for monospace', async () => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    const bin = toolbox({ 'fc-match': 'echo "JetBrainsMono Nerd Font,JetBrainsMono NF"' });
    const { reply } = await run({ input: THEME, home, bin });
    expect(reply).toMatchObject({ type: 'theme', font: 'JetBrainsMono Nerd Font' });
  });

  it('prefers the family in fonts.conf to fc-match', async () => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    put(join(home, '.config', 'fontconfig', 'fonts.conf'), fontsConf('CaskaydiaMono Nerd Font'));
    const bin = toolbox({ 'fc-match': 'echo "DejaVu Sans Mono"' });
    const { reply } = await run({ input: THEME, home, bin });
    expect(reply).toMatchObject({ font: 'CaskaydiaMono Nerd Font' });
  });
});

describe('omaboard-theme-host: problems', () => {
  const error = (message: string | RegExp) => ({ type: 'error', message: expect.stringMatching(message) as unknown });

  it('reports a missing theme as a framed error', async () => {
    const home = scratch();
    const { reply, code } = await run({ input: THEME, home });
    expect(reply).toEqual(error(/no active Omarchy theme/));
    expect(code).toBe(0);
  });

  it('reports a theme whose colors.toml has no colours', async () => {
    const home = scratch();
    currentTheme(home, 'empty', '# nothing here\nmode = "dark"\n');
    const { reply } = await run({ input: THEME, home });
    expect(reply).toEqual(error(/no colours/));
  });

  it('reports a HOME that is not a folder', async () => {
    const { reply } = await run({ input: THEME, home: join(scratch(), 'nope') });
    expect(reply).toEqual(error(/HOME/));
  });

  it.each([
    ['nothing at all', Buffer.alloc(0), /incomplete length header/],
    ['a short header', Buffer.from([16, 0]), /incomplete length header/],
    ['a zero length', Buffer.from([0, 0, 0, 0]), /empty request/],
    ['a length that is too large', Buffer.from([0xff, 0xff, 0xff, 0x7f]), /too large/],
    ['a body shorter than its length', Buffer.concat([Buffer.from([40, 0, 0, 0]), Buffer.from('{"type":')]), /incomplete request/],
    ['text that is not JSON', frame('theme please'), /not a JSON object/],
    ['an array', frame('["theme"]'), /not a JSON object/],
    ['an unknown type', frame('{"type":"fonts"}'), /unknown request type/],
    ['a missing type', frame('{}'), /unknown request type/],
    ['a type that is not a string', frame('{"type":7}'), /unknown request type/],
  ])('answers %s with a framed error', async (_label, input, message) => {
    const home = scratch();
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    const { reply, code } = await run({ input, home });
    expect(reply).toEqual(error(message));
    expect(code).toBe(0);
  });

  it('does not hang on a body that never completes while stdin stays open', async () => {
    const home = scratch();
    const input = Buffer.concat([Buffer.from([40, 0, 0, 0]), Buffer.from('{"type":')]);
    const started = Date.now();
    const { reply } = await run({ input, home, keepOpen: true, limit: 15_000 });
    expect(reply).toEqual(error(/incomplete request/));
    expect(Date.now() - started).toBeLessThan(12_000);
  }, 20_000);

  it('does not hang on a header that never completes while stdin stays open', async () => {
    const home = scratch();
    const { reply } = await run({ input: Buffer.from([16, 0]), home, keepOpen: true, limit: 15_000 });
    expect(reply).toEqual(error(/incomplete length header/));
  }, 20_000);
});
