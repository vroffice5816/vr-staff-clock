import { SCHOOL_TIMEZONE } from './config';

/** Parts of an instant in the school's time zone. */
export function localParts(iso: string | Date) {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: SCHOOL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** "8:31 AM" in the school's time zone. */
export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-US', {
    timeZone: SCHOOL_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** "Tue, Nov 24" for a YYYY-MM-DD date (no time zone shift). */
export function fmtDate(isoDate: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-CA', { ...opts, timeZone: 'UTC' });
}

export function weekdayName(isoDate: string): string {
  return fmtDate(isoDate, { weekday: 'long' });
}

/** Today's date (YYYY-MM-DD) at the school. */
export function todayLocal(): string {
  return localParts(new Date()).date;
}

export function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every date from start to end, inclusive. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Time of day as a fraction of 24 h (Excel's time format), in the school's time zone. */
export function excelTime(iso: string): number {
  const p = localParts(iso);
  return (p.hour * 3600 + p.minute * 60 + p.second) / 86400;
}

/** "Nov26" style sheet name for a period ending on isoDate. */
export function monthTabName(isoDate: string): string {
  return fmtDate(isoDate, { month: 'short' }) + isoDate.slice(2, 4);
}

/** "1:30 PM" for a Postgres time of day such as "13:30:00". */
export function fmtClock(t: string | null | undefined): string {
  if (!t) return '';
  const [h = 0, m = 0] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
