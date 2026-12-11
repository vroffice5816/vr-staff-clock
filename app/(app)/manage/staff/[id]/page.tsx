import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/action-form';
import { HoursTable } from '@/components/hours-table';
import { PeriodPicker } from '@/components/period-picker';
import { Badge, Empty, Flags, PageTitle, Section, td, th } from '@/components/ui';
import { dailyHours, getLocations, leaveFor, pickPeriod, punchesFor } from '@/lib/data';
import { REQUEST_STATUS_TONE } from '@/lib/labels';
import { leaveDates, leaveLabel } from '@/lib/leave';
import { managedStaff, requireRole } from '@/lib/session';
import { db } from '@/lib/supabase/admin';
import { fmtDate, fmtTime, localParts, todayLocal } from '@/lib/time';
import { field, ui } from '@/lib/ui';
import { LeaveForm } from '@/components/leave-form';
import { addLeave, addPunch, cancelLeaveAsAdmin, decideDevice, voidPunch } from '../../actions';

export const metadata: Metadata = { title: 'Staff member' };
export const dynamic = 'force-dynamic';

export default async function StaffDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string; date?: string }>;
}) {
  const me = await requireRole('admin');
  const { id } = await params;
  const { period: pid, date } = await searchParams;
  const person = (await managedStaff(me)).find((s) => s.id === id);
  if (!person) notFound();

  const { period, periods } = await pickPeriod(pid);
  const [days, punches, locations, devices, leave] = await Promise.all([
    period ? dailyHours([id], period.start_date, period.end_date) : [],
    period ? punchesFor([id], period.start_date, period.end_date, true) : [],
    getLocations(),
    db().from('devices').select('*').eq('staff_id', id).order('created_at', { ascending: false }).then((r) => r.data ?? []),
    // This period's leave and anything booked after it.
    leaveFor([id], { start: period?.start_date ?? todayLocal(), statuses: ['pending', 'approved'] }),
  ]);
  const locName = (lid: string | null) => locations.find((l) => l.id === lid)?.name ?? '';
  const shown = date ? punches.filter((p) => p.work_date === date) : punches.slice().reverse();

  return (
    <div>
      <PageTitle title={person.full_name}>
        {period && <Suspense><PeriodPicker periods={periods} value={period.id} /></Suspense>}
      </PageTitle>
      <p className="-mt-3 mb-5 text-sm text-slate-600">
        {person.email} · {locName(person.home_location_id)} · {person.role}
        {person.remote_allowed && ' · remote allowed'}
      </p>

      <Section title={period ? `Hours · ${period.label}` : 'Hours'}>
        <HoursTable days={days} linkFor={(d) => `?${new URLSearchParams({ ...(pid ? { period: pid } : {}), date: d.work_date })}`} />
      </Section>

      <Section title={date ? `Punches on ${fmtDate(date)}` : 'All punches this period'}
        aside={date ? <a href={`?${pid ? `period=${pid}` : ''}`} className="text-xs font-medium text-emerald-800 hover:underline">Show all</a> : null}>
        {shown.length === 0 ? <Empty>No punches.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-slate-200"><tr><th className={th}>Day</th><th className={th}>Punch</th><th className={th}>How</th><th className={th}>Details</th><th className={th} /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((p) => (
                  <tr key={p.id} className={p.status === 'void' ? 'opacity-50' : ''}>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(p.work_date)}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      <b>{p.kind === 'in' ? 'In' : 'Out'}</b> {fmtTime(p.punched_at)}
                      {p.status === 'void' && <> <Badge tone="bg-red-50 text-red-700 ring-red-200">void</Badge></>}
                    </td>
                    <td className={td}>{p.mode === 'remote' ? 'Remote' : p.mode === 'manager' ? 'Admin' : locName(p.location_id)}</td>
                    <td className={td}>
                      <Flags flags={p.flags} />
                      {p.note && <div className="text-xs text-slate-500">{p.note}</div>}
                      {p.void_reason && <div className="text-xs text-red-700">Voided: {p.void_reason}</div>}
                      {p.ip && <div className="text-xs text-slate-400">IP {p.ip}</div>}
                    </td>
                    <td className={td}>
                      {p.status === 'valid' && (
                        <ActionForm action={voidPunch.bind(null, p.id)} submit="Void" buttonClass={field.btnSmallDanger}
                          className="flex items-center gap-2" confirm="Void this punch? It stays in the record, marked void.">
                          <input name="reason" required placeholder="Reason" className={`${ui.input} w-32 py-1`} />
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Add a punch for this person">
        <ActionForm action={addPunch.bind(null, id)} submit="Add punch">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className={field.label} htmlFor="kind">Type</label>
              <select id="kind" name="kind" className={field.select}><option value="in">In</option><option value="out">Out</option></select>
            </div>
            <div>
              <label className={field.label} htmlFor="date">Day</label>
              <input id="date" name="date" type="date" required defaultValue={date ?? todayLocal()} max={todayLocal()} className={ui.input} />
            </div>
            <div>
              <label className={field.label} htmlFor="time">Time</label>
              <input id="time" name="time" type="time" required className={ui.input} />
            </div>
            <div>
              <label className={field.label} htmlFor="location">Location</label>
              <select id="location" name="location" className={field.select} defaultValue={person.home_location_id ?? ''}>
                <option value="">—</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={field.label} htmlFor="reason">Reason</label>
            <input id="reason" name="reason" required maxLength={300} className={ui.input} placeholder="e.g. Phone battery dead, confirmed arrival at front desk" />
          </div>
        </ActionForm>
      </Section>

      <Section title="Leave">
        {leave.length === 0 ? <Empty>No leave in this period or booked after it.</Empty> : (
          <ul className="mb-4 divide-y divide-slate-100">
            {leave.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <b>{leaveDates(l)}</b> · {leaveLabel(l)} · <Badge tone={REQUEST_STATUS_TONE[l.status]}>{l.status}</Badge>
                  <span className="block text-xs text-slate-500">
                    {l.reason}
                    {l.created_by !== l.staff_id && ' · recorded by the office'}
                    {l.review_note && ` · Admin: ${l.review_note}`}
                  </span>
                </span>
                <ActionForm action={cancelLeaveAsAdmin.bind(null, l.id)} submit="Cancel leave" buttonClass={field.btnSmallDanger}
                  className="" confirm="Cancel this leave? They’ll get a notification." />
              </li>
            ))}
          </ul>
        )}
        <div className="mb-2 text-sm font-semibold text-slate-900">Record leave</div>
        <p className="mb-3 text-xs text-slate-500">For someone who phoned in sick or asked in person. It’s approved straight away and they’re notified.</p>
        <LeaveForm action={addLeave.bind(null, id)} submit="Record leave" defaultDate={date ?? todayLocal()} />
      </Section>

      <Section title="Devices">
        {devices.length === 0 ? <Empty>No devices yet. One is registered when they first sign in.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {d.label} · <Badge>{d.status}</Badge> · added {fmtDate(localParts(d.created_at).date)}
                  {d.last_seen_at && <> · last punch {fmtDate(localParts(d.last_seen_at).date)}</>}
                </span>
                <span className="flex gap-2">
                  {d.status !== 'approved' && <ActionForm action={decideDevice.bind(null, d.id, true)} submit="Approve" buttonClass={field.btnSmallPrimary} className="" />}
                  {d.status !== 'revoked' && <ActionForm action={decideDevice.bind(null, d.id, false)} submit="Remove" buttonClass={field.btnSmallDanger} className="" />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
