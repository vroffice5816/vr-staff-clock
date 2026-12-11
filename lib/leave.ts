import { LEAVE_TYPES } from './labels';
import { fmtClock, fmtDate } from './time';
import type { LeaveRequest } from './types';

/** The pending or approved leave that covers this day, if any (approved wins). */
export function leaveOn(leave: LeaveRequest[], staffId: string, date: string): LeaveRequest | undefined {
  const hits = leave.filter(
    (l) => l.staff_id === staffId && (l.status === 'approved' || l.status === 'pending') && l.start_date <= date && date <= l.end_date,
  );
  return hits.find((l) => l.status === 'approved') ?? hits[0];
}

/** "Sick" or "Vacation, 1:00 PM – 3:00 PM". */
export function leaveLabel(l: LeaveRequest): string {
  const type = LEAVE_TYPES[l.type] ?? l.type;
  return l.part_day ? `${type}, ${fmtClock(l.from_time)} – ${fmtClock(l.to_time)}` : type;
}

/** "Mon, Dec 22 – Wed, Dec 24" or a single day. */
export function leaveDates(l: LeaveRequest): string {
  return l.end_date > l.start_date ? `${fmtDate(l.start_date)} – ${fmtDate(l.end_date)}` : fmtDate(l.start_date);
}

/** Hours of a part-day leave (from–to); null for full days, which the director decides. */
export function partDayHours(l: LeaveRequest): number | null {
  if (!l.part_day || !l.from_time || !l.to_time) return null;
  const mins = (t: string) => { const [h = 0, m = 0] = t.split(':').map(Number); return h * 60 + m; };
  return Math.round(((mins(l.to_time) - mins(l.from_time)) / 60) * 100) / 100;
}

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '');

/** The leave form's fields as arguments for submit_leave / admin_add_leave. */
export function leaveFields(fd: FormData) {
  const partDay = str(fd.get('length')) === 'part';
  const start = str(fd.get('start_date')) || null;
  return {
    p_type: str(fd.get('type')),
    p_start: start,
    p_end: partDay ? start : str(fd.get('end_date')) || start,
    p_part_day: partDay,
    p_from: partDay ? str(fd.get('from_time')) || null : null,
    p_to: partDay ? str(fd.get('to_time')) || null : null,
    p_reason: str(fd.get('reason')),
  };
}
