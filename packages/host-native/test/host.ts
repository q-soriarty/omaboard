import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const HOST = join(here, '..', 'bin', 'omaboard-theme-host');
export const INSTALL = join(here, '..', 'bin', 'install.sh');

/** The tools the host may use, and nothing else: a test that needs more fails, as it would on a bare machine. */
const TOOLS = ['dd', 'od', 'timeout', 'head', 'readlink'];

/** Where `name` is on the PATH of the test process. */
export function find(name: string): string {
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    const path = join(folder, name);
    if (folder && existsSync(path)) return path;
  }
  throw new Error(`${name} is not on the PATH`);
}

/** A fresh temporary folder. */
export function scratch(prefix = 'omaboard-native-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** A bin folder that holds the host's tools only, plus any extra scripts (name to body). */
export function toolbox(extra: Record<string, string> = {}): string {
  const bin = scratch('omaboard-bin-');
  for (const tool of TOOLS) symlinkSync(find(tool), join(bin, tool));
  for (const [name, body] of Object.entries(extra)) {
    writeFileSync(join(bin, name), `#!${find('bash')}\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  return bin;
}

/** One message in Chrome's framing: a 4-byte little-endian length, then the JSON text. */
export function frame(text: string): Buffer {
  const body = Buffer.from(text, 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

/** The one message in a reply, which must be exactly one frame and nothing else. */
export function unframe(output: Buffer): unknown {
  if (output.length < 4) throw new Error(`output of ${output.length} bytes has no length header`);
  const length = output.readUInt32LE(0);
  if (output.length !== 4 + length) {
    throw new Error(`header says ${length} bytes, output has ${output.length - 4} after it`);
  }
  return JSON.parse(output.subarray(4).toString('utf8'));
}

export interface Run {
  reply: unknown;
  stdout: Buffer;
  stderr: string;
  code: number | null;
}

export interface RunOptions {
  /** The bytes to send; a string is sent as one framed message. */
  input: Buffer | string;
  home: string;
  /** The folder for the PATH; the host's tools only when left out. */
  bin?: string;
  /** Leave stdin open after the input, as a browser that never closes the pipe would. */
  keepOpen?: boolean;
  /** Longest wait for the host to end, in ms. */
  limit?: number;
}

/** Run the host with a fake HOME and a bare PATH and read its reply. */
export async function run(options: RunOptions): Promise<Run> {
  const bin = options.bin ?? toolbox();
  const env = {
    HOME: options.home,
    PATH: bin,
    OMARCHY_PATH: join(options.home, 'system-omarchy'),
    LANG: 'C.UTF-8',
  };
  const child = spawn(find('bash'), [HOST], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
  child.stdin.on('error', () => undefined);
  const input = typeof options.input === 'string' ? frame(options.input) : options.input;
  if (options.keepOpen) child.stdin.write(input);
  else child.stdin.end(input);

  const limit = options.limit ?? 10_000;
  const code = await new Promise<number | null>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`the host did not end within ${limit} ms`));
    }, limit);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve(status);
    });
  });
  const stdout = Buffer.concat(out);
  return { reply: unframe(stdout), stdout, stderr: Buffer.concat(err).toString('utf8'), code };
}

/** Write a file, with its folders. */
export function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** The sample theme, small hand-made values. */
export const SAMPLE_COLORS = `# a hand-made sample, not a real theme
mode = "dark"

accent = "#89b4fa"
background = "#1e1e2e"   # trailing comment
foreground = "#cdd6f4"
red = '#f38ba8'
short = "#abc"
with_alpha = "#11223344"
hyprland_active_border = "rgba(26a269ee) rgba(2ec27eee) 45deg"
not_a_colour = "#xyz123"
`;

export const SAMPLE_PARSED = {
  accent: '#89b4fa',
  background: '#1e1e2e',
  foreground: '#cdd6f4',
  red: '#f38ba8',
  short: '#abc',
  with_alpha: '#11223344',
};

/** The file `omarchy-font-set` writes. */
export function fontsConf(family: string): string {
  return `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <match target="pattern">
    <test name="family" qual="any">
      <string>monospace</string>
    </test>
    <edit name="family" mode="prepend_first" binding="strong">
      <string>${family}</string>
    </edit>
  </match>
</fontconfig>
`;
}

/** Make Omarchy's current theme in a fake HOME. */
export function currentTheme(home: string, name: string, colors: string): void {
  const state = join(home, '.local', 'state', 'omarchy', 'current');
  put(join(state, 'theme.name'), `${name}\n`);
  put(join(state, 'theme', 'colors.toml'), colors);
}
