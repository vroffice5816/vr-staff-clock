import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PeriodPicker } from '@/components/period-picker';
import { Badge, Flags, Notice, PageTitle, StatusBadge } from '@/components/ui';
import { dailyHours, getHolidays, getLocations, getSettings, pickPeriod, punchesFor, sum } from '@/lib/data';
import { requireRole } from '@/lib/session';
import { dateRange, fmtDate, fmtTime, todayLocal } from '@/lib/time';
import { field, ui } from '@/lib/ui';

export const metadata: Metadata = { title: 'My punches' };

/**
 * Every school day of the pay period, newest first, with each punch and where it was made,
 * so staff can check their own record and report anything wrong.
 */
export default async function MyPunches({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const staff = await requireRole('staff');
  const { period: pid } = await searchParams;
  const { period, periods } = await pickPeriod(pid);
  if (!period) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageTitle title="My punches" />
        <Notice>
          Your punches are being saved, but no pay period has been set up yet, so there’s nothing to show here. Please let
          the office know.
        </Notice>
      </div>
    );
  }

  const today = todayLocal();
  const last = period.end_date < today ? period.end_date : today;
  const [days, punches, holidays, locations, settings] = await Promise.all([
    dailyHours([staff.id], period.start_date, period.end_date),
    punchesFor([staff.id], period.start_date, period.end_date),
    getHolidays(period.start_date, period.end_date),
    getLocations(),
    getSettings(),
  ]);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? '';
  const holidayOn = (d: string) => holidays.find((h) => h.school_closed && h.start_date <= d && d <= h.end_date);
  const isWeekend = (d: string) => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());

  const rows = period.start_date > last ? [] : dateRange(period.start_date, last)
    .reverse()
    .map((date) => ({ date, day: days.find((d) => d.work_date === date), punches: punches.filter((p) => p.work_date === date) }))
    // Weekends and closures only appear if something was recorded.
    .filter((r) => r.punches.length > 0 || (!isWeekend(r.date) && !holidayOn(r.date)));

  const problems = rows.filter((r) => !r.day ? r.date < today : !['complete', 'open'].includes(r.day.day_status)).length;

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="My punches">
        <Suspense><PeriodPicker periods={periods} value={period.id} /></Suspense>
      </PageTitle>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Paid hours" value={sum(days.map((d) => d.net_hours)).toFixed(2)} />
        <Stat label="Days worked" value={String(days.filter((d) => d.day_status === 'complete').length)} />
        <Stat label="Need attention" value={String(problems)} warn={problems > 0} />
      </div>
      <p className="mb-4 text-xs text-slate-500">
        A {settings.break_minutes}-minute unpaid lunch is taken off days of {settings.break_threshold_hours} hours or more, so
        don’t clock out for lunch. Time between clocking out and back in (including travel between schools) is unpaid. Days that
        need attention pay 0 until fixed.
      </p>

      <ul className="space-y-3">
        {rows.map(({ date, day, punches: ps }) => {
          const noPunches = ps.length === 0;
          const isPast = date < today;
          return (
            <li key={date} className={`${ui.card} p-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  {fmtDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}
                  {date === today && <span className="ml-2 text-xs font-medium text-slate-500">today</span>}
                </div>
                <div className="flex items-center gap-2">
                  {day ? <StatusBadge status={day.day_status} /> : noPunches && isPast && <Badge tone="bg-red-50 text-red-800 ring-red-200">No punches</Badge>}
                  {day && day.net_hours > 0 && <span className="text-sm font-semibold tabular-nums">{day.net_hours.toFixed(2)} h</span>}
                </div>
              </div>

              {noPunches ? (
                <p className="mt-1 text-sm text-slate-500">{isPast ? 'Nothing recorded. If you worked this day, report it.' : 'Not clocked in yet.'}</p>
              ) : (
                <ol className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {ps.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-2">
                      {i > 0 && <span className="text-slate-300">→</span>}
                      <span className={`rounded-md px-2 py-0.5 ${p.kind === 'in' ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-100 text-slate-800'}`}>
                        <b>{p.kind === 'in' ? 'In' : 'Out'}</b> {fmtTime(p.punched_at)}
                        <span className="text-slate-500"> · {p.mode === 'remote' ? 'Remote' : p.mode === 'manager' ? 'Added by admin' : locName(p.location_id)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {day && day.flags.length > 0 && <div className="mt-2"><Flags flags={day.flags} /></div>}

              {(isPast || date === today) && (
                <div className="mt-3">
                  <Link href={`/requests?date=${date}`} className={field.btnSmall}>Report a problem</Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && <p className="text-sm text-slate-500">No school days in this period yet.</p>}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${warn ? 'text-red-800' : 'text-slate-900'}`}>{value}</div>
    </div>
  );
}
