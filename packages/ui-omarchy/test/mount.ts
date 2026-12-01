import { sampleLibrary } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import { MemoryStore } from '@omaboard/store';
import { afterEach } from 'vitest';
import { mountBoard } from '../src/index';
import type { BoardOptions, SchemeQuery } from '../src/index';

// What the board tests share: a board on a memory store, and a few ways to poke it.

let stops: (() => void)[] = [];

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  document.body.replaceChildren();
});

/** A colour scheme query the test can flip: `set(true)` asks for a dark page and tells the listeners. */
export function fakeScheme(dark: boolean): SchemeQuery & { set(dark: boolean): void; listeners: number } {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    get listeners() {
      return listeners.size;
    },
    addEventListener: (_type: 'change', listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: 'change', listener: () => void) => listeners.delete(listener),
    set(next: boolean) {
      query.matches = next;
      for (const listener of listeners) listener();
    },
  };
  return query;
}

export async function mount(
  library: Library = sampleLibrary(),
  options: BoardOptions = {},
): Promise<{ main: HTMLElement; store: MemoryStore; stop: () => void }> {
  const main = document.createElement('main');
  document.body.append(main);
  const store = new MemoryStore({ initial: () => library });
  const stop = await mountBoard(main, store, { colorScheme: fakeScheme(true), ...options });
  stops.push(stop);
  return { main, store, stop };
}

export const part = (root: ParentNode, name: string): HTMLElement => {
  const node = root.querySelector<HTMLElement>(`[data-part="${name}"]`);
  if (!node) throw new Error(`no ${name}`);
  return node;
};

export const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

/** Lets the store's promises and the redraw they start run. */
export const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

export const click = (node: Element | null | undefined): void => {
  if (!node) throw new Error('nothing to click');
  node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

/** The names on the tiles of the pane, in order. */
export const names = (main: HTMLElement): string[] =>
  [...part(main, 'grid').querySelectorAll('.ob-tile .ob-name')].map((node) => node.textContent ?? '');

/** The key hints of the status line as they read: `/ search · 1-3 group · f jump`. */
export const hints = (main: HTMLElement): string =>
  [...part(main, 'keys').querySelectorAll('.ob-hint')]
    .map((hint) => [...hint.children].map((node) => node.textContent ?? '').join(' '))
    .join(' · ');

/** The status line of a page on a library with groups, and without them: every key that names an action, in order. */
export const PAGE_HINTS =
  '/ search · 1-3 group · f jump · e edit · n new site · t to-do · v view · p split auto · u undo · shift u redo · shift r restore · s settings';
export const PAGE_HINTS_WIDE =
  '/ search · 1-3 group · f jump · e edit · tab other pane · n new site · t to-do · v view · p split auto · u undo · shift u redo · shift r restore · s settings';
export const BARE_HINTS = '/ search · t to-do · u undo · shift u redo · shift r restore · s settings';

/** The status line's hint whose key is `key`, a button when it names an action. */
export const hint = (main: HTMLElement, key: string): HTMLElement => {
  const found = [...part(main, 'keys').querySelectorAll<HTMLElement>('.ob-hint')].find((node) => node.querySelector('.ob-key')?.textContent === key);
  if (!found) throw new Error(`no hint ${key}`);
  return found;
};

/** The pane's title as it reads: number, group name, count. */
export const title = (main: HTMLElement): string =>
  [...part(main, 'pane-title').children].map((node) => node.textContent ?? '').join(' ');
