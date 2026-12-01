// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isoWeek, readClock, untilNextMinute } from '../src/clock';
import { library } from './library';
import { mount, part } from './mount';

// The clock pane: time, date and ISO week from an injected time source, drawn once a minute, never a network call.

/** A local date and time; the tests read local fields, so they hold in every time zone. */
const at = (y: number, month: number, day: number, h = 0, min = 0, s = 0, ms = 0): Date => new Date(y, month - 1, day, h, min, s, ms);

afterEach(() => vi.useRealTimers());

const text = (main: HTMLElement, name: string): string => part(main, name).textContent ?? '';

describe('the ISO week', () => {
  it.each([
    [at(2026, 11, 23), 48],
    [at(2026, 12, 1), 49],
    [at(2024, 12, 29), 52],
    [at(2024, 12, 30), 1],
    [at(2026, 12, 31), 53],
    [at(2027, 1, 1), 53],
    [at(2027, 1, 3), 53],
    [at(2027, 1, 4), 1],
    [at(2021, 1, 3), 53],
    [at(2020, 12, 31), 53],
    [at(2026, 1, 1), 1],
    [at(2028, 2, 29), 9],
  ])('of %s is %i', (date, week) => {
    expect(isoWeek(date)).toBe(week);
  });
});

describe('the reading', () => {
  it('gives the time in 24 hours, the date and the week, in lower case English', () => {
    expect(readClock(at(2026, 11, 23, 14, 32, 7))).toEqual({
      time: '14:32',
      day: 'monday',
      date: '23 november 2026',
      week: 'week 48',
      iso: '2026-11-23T14:32',
    });
    expect(readClock(at(2027, 1, 3, 0, 5))).toMatchObject({ time: '00:05', day: 'sunday', date: '3 january 2027', week: 'week 53' });
  });

  it('waits for the next minute, and never less than a second', () => {
    expect(untilNextMinute(at(2026, 11, 23, 14, 32, 7, 250))).toBe(52_750);
    expect(untilNextMinute(at(2026, 11, 23, 14, 32, 0))).toBe(60_000);
    expect(untilNextMinute(at(2026, 11, 23, 14, 32, 59, 999))).toBe(1000);
  });
});

describe('the clock pane', () => {
  it('shows the time, the day and the week in the title, and the date, from the time source', async () => {
    const { main } = await mount(library(), { now: () => at(2026, 11, 23, 14, 32, 7) });
    expect(text(main, 'clock-time')).toBe('14:32');
    expect(text(main, 'clock-day')).toBe('monday');
    expect(text(main, 'clock-week')).toBe('week 48');
    expect(text(main, 'clock-date')).toBe('23 november 2026');
    expect(part(main, 'clock-time').getAttribute('datetime')).toBe('2026-11-23T14:32');
    expect(part(main, 'clock-date').getAttribute('datetime')).toBe('2026-11-23');
    // the pane is named by its title, and there are no seconds and no weather
    const pane = part(main, 'clock');
    expect(pane.getAttribute('aria-labelledby')).toBe(pane.querySelector('h2')?.id);
    expect(pane.textContent).toBe('mondayweek 4814:3223 november 2026');
  });

  it('draws again at the start of every minute, and only then', async () => {
    vi.useFakeTimers();
    let now = at(2026, 11, 23, 14, 32, 40);
    const { main } = await mount(library(), { now: () => now });
    expect(text(main, 'clock-time')).toBe('14:32');
    now = at(2026, 11, 23, 14, 32, 55);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(text(main, 'clock-time')).toBe('14:32');
    now = at(2026, 11, 23, 14, 33, 0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(text(main, 'clock-time')).toBe('14:33');
    now = at(2026, 11, 24, 0, 0, 0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(text(main, 'clock-time')).toBe('00:00');
    expect(text(main, 'clock-day')).toBe('tuesday');
    expect(text(main, 'clock-date')).toBe('24 november 2026');
  });

  it('draws at once when the page becomes visible, and sleeps while it is hidden', async () => {
    vi.useFakeTimers();
    let now = at(2026, 11, 23, 14, 32, 0);
    const { main } = await mount(library(), { now: () => now });
    expect(vi.getTimerCount()).toBe(1);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    now = at(2026, 11, 23, 16, 5, 30);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(text(main, 'clock-time')).toBe('16:05');
    expect(vi.getTimerCount()).toBe(1);
    visibility.mockRestore();
  });

  it('leaves no timer behind when the page stops', async () => {
    vi.useFakeTimers();
    const { stop } = await mount(library(), { now: () => at(2026, 11, 23, 14, 32) });
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('takes the system clock when no time source is given', async () => {
    const { main } = await mount(library());
    expect(text(main, 'clock-time')).toMatch(/^\d\d:\d\d$/);
    expect(text(main, 'clock-week')).toMatch(/^week \d+$/);
  });
});
