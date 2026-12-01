// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { localiseTitle } from '../src/index';

// the folder of this file, without URL: happy-dom brings a URL of its own
const packageDir = join(import.meta.dirname, '..');
const publicDir = join(packageDir, 'public/');
const messages = (locale: string): Record<string, { message: string }> =>
  JSON.parse(readFileSync(`${publicDir}_locales/${locale}/messages.json`, 'utf8')) as Record<string, { message: string }>;

/** `chrome.i18n` as the browser answers in `locale`: the message, or an empty string for one the locales lack. */
const i18n = (locale: string) => ({ getMessage: (name: string) => messages(locale)[name]?.message ?? '' });

afterEach(() => {
  document.title = '';
});

describe('the title of the new tab', () => {
  it("is the browser's own wording, in English and in Hungarian", () => {
    localiseTitle(document, i18n('en'));
    expect(document.title).toBe('New Tab');
    localiseTitle(document, i18n('hu'));
    expect(document.title).toBe('Új lap');
  });

  it('stays as the page has it outside the extension, or for a message the locales lack', () => {
    document.title = 'New Tab';
    localiseTitle(document, undefined);
    expect(document.title).toBe('New Tab');
    localiseTitle(document, { getMessage: () => '' });
    expect(document.title).toBe('New Tab');
  });

  it('is the same in the HTML of the pages that show the board as a new tab, with an empty tab icon', () => {
    for (const page of ['newtab.html', 'board.html']) {
      const html = readFileSync(join(packageDir, page), 'utf8');
      expect(html, page).toContain('<title>New Tab</title>');
      expect(html, page).toContain('<link rel="icon" href="data:," />');
    }
  });
});
