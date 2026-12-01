import { previewRestore } from '@omaboard/core';
import type { History, Snapshot, SnapshotSource } from '@omaboard/core';
import type { State } from '@omaboard/store';
import './restore.css';
import { make } from './dom';
import type { Hint } from './edit';
import { floatingWindow } from './floating';
import type { Floating } from './floating';

/**
 * The restore panel (`shift r`), in the floating window of the drawing's Settings frame (floating.ts). It lists the
 * snapshots the store keeps, newest first, each with its source, its time and what it changed; the one under the
 * cursor is previewed on the right with core's diff phrases, as "what restoring it would change". Enter restores it
 * through `Store.restore`, which adds a snapshot of its own, so nothing is lost and the restore can be undone.
 */

export interface RestorePanelOptions {
  readonly doc: Document;
  /** Where the panel goes: the page. */
  readonly parent: HTMLElement;
  /** The snapshots as the panel opens; `update` brings later ones. */
  readonly history: History;
  /** Goes back to snapshot `id`: `Store.restore`. */
  readonly restore: (id: number) => Promise<State | undefined>;
  /** Milliseconds since the epoch; `Date.now` when left out. */
  readonly now?: () => number;
  /** Called once the panel is gone. */
  readonly done: () => void;
}

const two = (n: number): string => String(n).padStart(2, '0');

/**
 * When a snapshot was made, as the user's clock reads it: `14:32:07`, with the date in front when it was not today,
 * then how long ago that was (`2 min ago`).
 */
export function whenText(at: number, now: number): { readonly clock: string; readonly ago: string } {
  const date = new Date(at);
  const today = new Date(now);
  const sameDay = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
  const time = `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
  const clock = sameDay ? time : `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${time}`;
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  let ago: string;
  if (seconds < 5) ago = 'just now';
  else if (seconds < 60) ago = `${seconds} s ago`;
  else if (seconds < 3600) ago = `${Math.floor(seconds / 60)} min ago`;
  else if (seconds < 86_400) ago = `${Math.floor(seconds / 3600)} h ago`;
  else ago = `${Math.floor(seconds / 86_400)} d ago`;
  return { clock, ago };
}

/** Who made a snapshot, as a name. An agent is named by its key's name, which is user data: it is shown as text. */
export function sourceText(source: SnapshotSource): string {
  return source.kind === 'user' ? 'you' : `agent ${source.key}`;
}

/** The snapshot the cursor starts on: the one before the newest (the newest is the library as it is). */
const firstCursor = (history: History): number => (history.snapshots[1] ?? history.snapshots[0])?.id ?? 0;

export class RestorePanel {
  private readonly doc: Document;
  private readonly floating: Floating;
  private readonly count: HTMLElement;
  private readonly list: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly lines: HTMLElement;
  private readonly problem: HTMLElement;
  private readonly submit: HTMLButtonElement;
  private history: History;
  /** The id of the snapshot under the cursor. */
  private cursor: number;
  private busy = false;
  private closed = false;

  constructor(private readonly options: RestorePanelOptions) {
    const doc = options.doc;
    this.doc = doc;
    this.history = options.history;
    this.cursor = firstCursor(this.history);

    // the frame, the close button, the scrim, Escape, the Tab trap and the focus come from the floating window
    this.floating = floatingWindow(doc, {
      title: 'restore',
      part: 'restore',
      note: 'snapshots',
      keys: this.hints(),
      onClose: () => this.close(),
    });
    const { body, frame } = this.floating;
    this.count = frame.querySelector<HTMLElement>('.ob-float-note') as HTMLElement;
    this.count.dataset['part'] = 'restore-count';
    body.classList.add('ob-restore');

    this.list = make(doc, 'div', 'ob-snaps');
    this.list.dataset['part'] = 'snapshots';
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', 'Snapshots');
    this.list.tabIndex = 0;
    this.list.addEventListener('click', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-snapshot]');
      if (row) this.select(Number(row.dataset['snapshot']));
    });

    const side = make(doc, 'div', 'ob-restore-side');
    this.heading = make(doc, 'p', 'ob-restore-head');
    this.heading.dataset['part'] = 'restore-head';
    this.lines = make(doc, 'ul', 'ob-changes');
    this.lines.dataset['part'] = 'restore-changes';
    this.problem = make(doc, 'p', 'ob-restore-error');
    this.problem.dataset['part'] = 'restore-error';
    this.problem.setAttribute('role', 'alert');
    this.problem.hidden = true;
    this.submit = make(doc, 'button', 'ob-restore-button');
    this.submit.type = 'button';
    this.submit.dataset['part'] = 'restore-submit';
    this.submit.append(make(doc, 'span', 'ob-key', '↵'), make(doc, 'span', '', 'restore'));
    this.submit.addEventListener('click', () => void this.restore());
    side.append(
      make(doc, 'span', 'ob-restore-label', 'restoring it changes'),
      this.heading,
      this.lines,
      make(doc, 'p', 'ob-restore-note', 'a restore adds a snapshot of its own. nothing is lost; u takes it back.'),
      this.problem,
      this.submit,
    );
    body.append(this.list, side);
    this.draw();
    this.floating.open(options.parent, this.list);
  }

  /** The key hints of the status line while the panel is open (and of the window's own line). */
  hints(): readonly Hint[] {
    return [
      ['↑↓', 'choose'],
      ['↵', 'restore'],
      ['esc', 'close'],
    ];
  }

  /** The snapshots changed (a change here, in another page, or by an agent). The cursor stays on its snapshot. */
  update(history: History): void {
    if (this.closed) return;
    this.history = history;
    if (!history.snapshots.some((snapshot) => snapshot.id === this.cursor)) this.cursor = firstCursor(history);
    this.draw();
  }

  private index(): number {
    return this.history.snapshots.findIndex((snapshot) => snapshot.id === this.cursor);
  }

  private select(id: number): void {
    if (id === this.cursor) return;
    this.cursor = id;
    this.problem.hidden = true;
    this.draw();
  }

  /**
   * The keys of the panel, which the board hands over while it is open (Escape and Tab are the floating window's).
   * The page behind hears none of them, so a key the panel has no use for does nothing.
   */
  key(event: KeyboardEvent): void {
    const { key } = event;
    const snapshots = this.history.snapshots;
    if (key === 'R' && event.shiftKey && !event.repeat) {
      event.preventDefault();
      this.close();
    } else if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      const step = key === 'ArrowDown' ? 1 : -1;
      const to = key === 'Home' ? 0 : key === 'End' ? snapshots.length - 1 : Math.min(snapshots.length - 1, Math.max(0, this.index() + step));
      const next = snapshots[to];
      if (next) this.select(next.id);
    } else if (key === 'Enter' && !event.repeat) {
      // Enter on a focused button presses the button
      if ((event.target as Element | null)?.closest?.('button')) return;
      event.preventDefault();
      void this.restore();
    }
  }

  /** What restoring the snapshot under the cursor would change, in core's phrases; none for the library as it is. */
  private changes(): readonly string[] {
    return previewRestore(this.history, this.cursor);
  }

  private async restore(): Promise<void> {
    if (this.busy || this.closed || this.index() <= 0 || this.changes().length === 0) return;
    this.busy = true;
    this.problem.hidden = true;
    try {
      await this.options.restore(this.cursor);
      this.close();
    } catch (error) {
      this.problem.textContent = error instanceof Error ? error.message : String(error);
      this.problem.hidden = false;
    } finally {
      this.busy = false;
    }
  }

  private draw(): void {
    const doc = this.doc;
    const { snapshots } = this.history;
    const now = (this.options.now ?? Date.now)();
    this.count.textContent = `${snapshots.length} ${snapshots.length === 1 ? 'snapshot' : 'snapshots'}`;
    this.list.replaceChildren(
      ...snapshots.map((snapshot, i) => {
        const row = make(doc, 'div', 'ob-snap');
        row.id = `ob-snap-${snapshot.id}`;
        row.dataset['snapshot'] = String(snapshot.id);
        row.setAttribute('role', 'option');
        const on = snapshot.id === this.cursor;
        row.setAttribute('aria-selected', String(on));
        if (on) this.list.setAttribute('aria-activedescendant', row.id);
        if (i === 0) row.dataset['now'] = '';
        const when = whenText(snapshot.at, now);
        const top = make(doc, 'span', 'ob-snap-top');
        top.append(
          make(doc, 'span', 'ob-snap-when', when.clock),
          make(doc, 'span', 'ob-snap-ago', when.ago),
          make(doc, 'span', 'ob-snap-who', `${sourceText(snapshot.source)} · ${snapshot.cause}`),
          make(doc, 'span', 'ob-snap-sites', `${snapshot.sites} ${snapshot.sites === 1 ? 'site' : 'sites'}`),
        );
        const summary = make(doc, 'span', 'ob-snap-summary', i === 0 ? `now · ${snapshot.summary}` : snapshot.summary);
        summary.title = snapshot.summary;
        row.append(top, summary);
        return row;
      }),
    );
    this.list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });

    const at = this.index();
    const current = snapshots[at];
    this.drawSide(current, at);
    this.submit.disabled = at <= 0 || (current !== undefined && this.changes().length === 0);
  }

  private drawSide(snapshot: Snapshot | undefined, at: number): void {
    const doc = this.doc;
    if (!snapshot) {
      this.heading.textContent = 'no snapshots yet.';
      this.lines.replaceChildren();
      return;
    }
    const when = whenText(snapshot.at, (this.options.now ?? Date.now)());
    this.heading.textContent = `${when.clock} · ${sourceText(snapshot.source)} · ${snapshot.cause}`;
    if (at === 0) {
      this.lines.replaceChildren(make(doc, 'li', 'ob-change-none', 'this is the library as it is now.'));
      return;
    }
    const changes = this.changes();
    this.lines.replaceChildren(
      ...(changes.length === 0
        ? [make(doc, 'li', 'ob-change-none', 'nothing: the library already reads like this.')]
        : changes.map((change) => make(doc, 'li', 'ob-change', change))),
    );
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.floating.close();
    this.options.done();
  }
}
