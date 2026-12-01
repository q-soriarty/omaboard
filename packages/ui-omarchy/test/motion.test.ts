import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Nothing on this page moves: no CSS transition, no CSS animation, no keyframes, and no script that animates.

const packageDir = fileURLToPath(new URL('../', import.meta.url));

/** Every file under `dir` whose name ends in `ending`, outside node_modules and the build. */
function filesUnder(dir: string, ending: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path, ending);
    return entry.name.endsWith(ending) ? [path] : [];
  });
}

const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The motion in a style sheet: every transition or animation property, and every keyframes rule. */
function motionIn(css: string): string[] {
  const found: string[] = [];
  const text = withoutComments(css);
  for (const match of text.matchAll(/(?:^|[;{\s])((?:-[a-z]+-)?(?:transition|animation)(?:-[a-z-]+)?)\s*:/g)) found.push(match[1] as string);
  for (const match of text.matchAll(/@(?:-[a-z]+-)?keyframes\b/g)) found.push(match[0]);
  return found;
}

describe('no motion', () => {
  it('finds every kind of motion it looks for', () => {
    expect(
      motionIn(`
        a { transition: color 1s; }
        b { color: red; animation-name: spin }
        c{-webkit-transition-duration:2s}
        /* transition: in a comment is no motion */
        @keyframes spin { to { opacity: 0 } }
        @-webkit-keyframes spin {}
      `),
    ).toEqual(['transition', 'animation-name', '-webkit-transition-duration', '@keyframes', '@-webkit-keyframes']);
    expect(motionIn('.ob-transition-free { color: red; } .x { --animation: none; }')).toEqual([]);
  });

  it('has no transition, animation or keyframes in any style sheet of the package', () => {
    const sheets = filesUnder(packageDir, '.css');
    expect(sheets.length).toBeGreaterThan(0);
    const found = sheets.flatMap((file) => motionIn(readFileSync(file, 'utf8')).map((what) => `${file}: ${what}`));
    expect(found).toEqual([]);
  });

  it('sets no transition or animation from a script, and animates nothing', () => {
    const scripts = filesUnder(join(packageDir, 'src'), '.ts');
    expect(scripts.length).toBeGreaterThan(0);
    const found = scripts.filter((file) =>
      /\.animate\s*\(|style\.(?:transition|animation)|['"](?:transition|animation)['"]|requestAnimationFrame/.test(readFileSync(file, 'utf8')),
    );
    expect(found).toEqual([]);
  });
});
