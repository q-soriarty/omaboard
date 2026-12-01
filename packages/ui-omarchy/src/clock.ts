import { make } from './dom';

/**
 * The clock pane: the time, the date and the ISO week number, from the time source the page is given. There is no
 * weather and no network call. The clock never ticks seconds: it draws once a minute, and again when the page
 * becomes visible, so a page that was hidden or asleep shows the right time as soon as it is seen.
 */

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

const pad = (value: number): string => String(value).padStart(2, '0');

/** The ISO 8601 week number (1 to 53) of the local calendar day of `date`: weeks start on Monday, week 1 holds the first Thursday. */
export function isoWeek(date: Date): number {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  // the Thursday of this week decides the year the week belongs to
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** What the pane shows for one moment, as text. English names, always in lower case, whatever the browser's locale. */
export interface ClockReading {
  /** `14:32`, 24 hours. */
  readonly time: string;
  /** `monday`. */
  readonly day: string;
  /** `23 november 2026`. */
  readonly date: string;
  /** `week 48`. */
  readonly week: string;
  /** The local date and time as an attribute value: `2026-11-23T14:32`. */
  readonly iso: string;
}

export function readClock(date: Date): ClockReading {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return {
    time,
    day: DAYS[date.getDay()] as string,
    date: `${date.getDate()} ${MONTHS[date.getMonth()] as string} ${date.getFullYear()}`,
    week: `week ${isoWeek(date)}`,
    iso: `${day}T${time}`,
  };
}

/** Milliseconds from `date` to the start of the next minute, at least one second so a stuck clock cannot spin. */
export function untilNextMinute(date: Date): number {
  return Math.max(1000, 60_000 - date.getSeconds() * 1000 - date.getMilliseconds());
}

export class ClockPane {
  readonly element: HTMLElement;
  private readonly day: HTMLElement;
  private readonly week: HTMLElement;
  private readonly time: HTMLTimeElement;
  private readonly date: HTMLTimeElement;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly stops: (() => void)[] = [];

  constructor(
    doc: Document,
    private readonly now: () => Date,
  ) {
    this.element = make(doc, 'section', 'ob-pane ob-side-pane ob-clock');
    this.element.dataset['part'] = 'clock';
    const title = make(doc, 'h2', 'ob-pane-title');
    title.id = 'ob-clock-title';
    this.element.setAttribute('aria-labelledby', title.id);
    this.day = make(doc, 'span', 'ob-clock-day');
    this.week = make(doc, 'span', 'ob-count');
    this.week.dataset['part'] = 'clock-week';
    this.day.dataset['part'] = 'clock-day';
    title.append(this.day, this.week);
    this.time = make(doc, 'time', 'ob-clock-time');
    this.time.dataset['part'] = 'clock-time';
    this.date = make(doc, 'time', 'ob-clock-date');
    this.date.dataset['part'] = 'clock-date';
    this.element.append(title, this.time, this.date);

    const onVisible = (): void => {
      if (doc.visibilityState === 'hidden') this.cancel();
      else this.tick();
    };
    doc.addEventListener('visibilitychange', onVisible);
    this.stops.push(() => doc.removeEventListener('visibilitychange', onVisible));
    this.tick();
  }

  /** Draws the time now and arms the timer for the next minute. */
  private tick(): void {
    this.cancel();
    const now = this.now();
    this.draw(now);
    this.timer = setTimeout(() => this.tick(), untilNextMinute(now));
  }

  private cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private draw(now: Date): void {
    const reading = readClock(now);
    this.day.textContent = reading.day;
    this.week.textContent = reading.week;
    this.time.textContent = reading.time;
    this.time.dateTime = reading.iso;
    this.date.textContent = reading.date;
    this.date.dateTime = reading.iso.slice(0, 10);
  }

  stop(): void {
    this.cancel();
    for (const stop of this.stops.splice(0)) stop();
  }
}
