import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Badge, Empty, Flags, PageTitle, Section, StatusBadge, td, th } from '@/components/ui';
import { dailyHours, getLocations, leaveFor, pickPeriod, punchesFor, requestsFor } from '@/lib/data';
import { LEAVE_DAY_TONE, REJECT_MESSAGES, REQUEST_TYPES } from '@/lib/labels';
import { leaveDates, leaveLabel, leaveOn } from '@/lib/leave';
import { managedStaff, requireRole } from '@/lib/session';
import { db } from '@/lib/supabase/admin';
import { addDays, fmtDate, fmtTime, localParts, todayLocal } from '@/lib/time';
import { field, ui } from '@/lib/ui';
import { decideDevice, decideLeave, decideRequest } from './actions';

export const metadata: Metadata = { title: 'Manage' };
export const dynamic = 'force-dynamic';

const REVIEW_FLAGS = ['remote', 'manager_entry', 'correction', 'after_cutoff', 'over_12h', 'gps_outside', 'holiday_or_weekend'];

export default async function ManagePage() {
  const me = await requireRole('admin');
  const people = (await managedStaff(me)).filter((s) => s.active);
  const ids = people.map((p) => p.id);
  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? '—';
  const today = todayLocal();
  const { period } = await pickPeriod();

  const [locations, todays, requests, devices, days, attempts, pendingLeave, todaysLeave] = await Promise.all([
    getLocations(),
    punchesFor(ids, today, today),
    requestsFor(ids, 'pending'),
    ids.length ? db().from('devices').select('*').in('staff_id', ids).eq('status', 'pending').then((r) => r.data ?? []) : [],
    period ? dailyHours(ids, period.start_date, period.end_date) : [],
    ids.length
      ? db().from('punch_attempts').select('*').in('staff_id', ids).gte('at', `${addDays(today, -7)}T00:00:00Z`).order('at', { ascending: false }).limit(30).then((r) => r.data ?? [])
      : [],
    leaveFor(ids, { statuses: ['pending'] }),
    leaveFor(ids, { start: today, end: today, statuses: ['approved'] }),
  ]);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? '';
  const toReview = days.filter((d) => d.day_status !== 'complete' && d.day_status !== 'open' || d.flags.some((f) => REVIEW_FLAGS.includes(f)));

  return (
    <div>
      <PageTitle title="Manage" />

      <Section title={`Today · ${fmtDate(today)}`}>
        {people.length === 0 ? <Empty>No active staff yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px]">
              <thead className="border-b border-slate-200"><tr><th className={th}>Name</th><th className={th}>Status</th><th className={th}>Where</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {people.map((p) => {
                  const mine = todays.filter((x) => x.staff_id === p.id);
                  const last = mine.at(-1);
                  const off = leaveOn(todaysLeave, p.id, today);
                  return (
                    <tr key={p.id}>
                      <td className={td}><Link className="font-medium hover:underline" href={`/manage/staff/${p.id}`}>{p.full_name}</Link></td>
                      <td className={td}>
                        {!last && (off
                          ? <Badge tone={LEAVE_DAY_TONE.approved}>On leave · {leaveLabel(off)}</Badge>
                          : <span className="text-slate-400">Not in</span>)}
                        {last?.kind === 'in' && <Badge tone="bg-emerald-50 text-emerald-800 ring-emerald-200">In since {fmtTime(last.punched_at)}</Badge>}
                        {last?.kind === 'out' && <span>Left at {fmtTime(last.punched_at)}</span>}
                      </td>
                      <td className={td}>{last ? (last.mode === 'remote' ? 'Remote' : locName(last.location_id)) : locName(p.home_location_id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={`Correction requests (${requests.length})`}>
        {requests.length === 0 ? <Empty>Nothing waiting.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {requests.map((r) => (
              <li key={r.id} className="py-3">
                <div className="text-sm">
                  <b>{name(r.staff_id)}</b> · {fmtDate(r.work_date)} · {REQUEST_TYPES[r.type]}
                  {r.requested_time && <> at <b>{r.requested_time.slice(0, 5)}</b></>}
                </div>
                <div className="text-sm text-slate-600">“{r.reason}”</div>
                <div className="mt-2 flex flex-wrap items-start gap-2">
                  <ActionForm action={decideRequest.bind(null, r.id, true)} submit="Approve" buttonClass={field.btnSmallPrimary} className="flex flex-wrap items-center gap-2">
                    <input name="note" placeholder="Note (optional)" className={`${ui.input} w-48 py-1`} />
                  </ActionForm>
                  <ActionForm action={decideRequest.bind(null, r.id, false)} submit="Reject" buttonClass={field.btnSmallDanger} className="" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Leave requests (${pendingLeave.length})`}>
        {pendingLeave.length === 0 ? <Empty>Nothing waiting.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {pendingLeave.slice().reverse().map((l) => (
              <li key={l.id} className="py-3">
                <div className="text-sm">
                  <b>{name(l.staff_id)}</b> · {leaveDates(l)} · {leaveLabel(l)}
                </div>
                <div className="text-sm text-slate-600">“{l.reason}”</div>
                <div className="mt-2 flex flex-wrap items-start gap-2">
                  <ActionForm action={decideLeave.bind(null, l.id, true)} submit="Approve" buttonClass={field.btnSmallPrimary} className="flex flex-wrap items-center gap-2">
                    <input name="note" placeholder="Note (optional)" className={`${ui.input} w-48 py-1`} />
                  </ActionForm>
                  <ActionForm action={decideLeave.bind(null, l.id, false)} submit="Reject" buttonClass={field.btnSmallDanger} className="flex flex-wrap items-center gap-2">
                    <input name="note" placeholder="Why? (optional)" className={`${ui.input} w-48 py-1`} />
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Devices waiting for approval (${devices.length})`}>
        {devices.length === 0 ? <Empty>Nothing waiting.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><b>{name(d.staff_id)}</b> · {d.label} · requested {fmtDate(localParts(d.created_at).date)}</span>
                <span className="flex gap-2">
                  <ActionForm action={decideDevice.bind(null, d.id, true)} submit="Approve" buttonClass={field.btnSmallPrimary} className="" />
                  <ActionForm action={decideDevice.bind(null, d.id, false)} submit="Reject" buttonClass={field.btnSmallDanger} className="" />
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Approving a new device removes the person’s older device if they’re over their limit.</p>
      </Section>

      <Section title={period ? `Days to check · ${period.label}` : 'Days to check'}>
        {toReview.length === 0 ? <Empty>Nothing to check.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-slate-200"><tr><th className={th}>Day</th><th className={th}>Name</th><th className={th}>Status</th><th className={th}>Flags</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {toReview.slice().reverse().map((d) => (
                  <tr key={d.staff_id + d.work_date}>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(d.work_date)}</td>
                    <td className={td}><Link className="hover:underline" href={`/manage/staff/${d.staff_id}?date=${d.work_date}`}>{name(d.staff_id)}</Link></td>
                    <td className={td}><StatusBadge status={d.day_status} /></td>
                    <td className={td}><Flags flags={d.flags} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Rejected punch attempts (last 7 days)">
        {attempts.length === 0 ? <Empty>None.</Empty> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {attempts.map((a) => (
              <li key={a.id} className="py-2">
                <b>{name(a.staff_id)}</b> · {fmtDate(localParts(a.at).date)} {fmtTime(a.at)} · {REJECT_MESSAGES[a.reason] ?? a.reason}
                {a.ip && <span className="text-slate-500"> · IP {a.ip}</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
