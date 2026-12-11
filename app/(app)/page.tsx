import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Notice, StatusBadge } from '@/components/ui';
import { dailyHours, getLocations, punchesFor, unreadNotifications } from '@/lib/data';
import { deviceState } from '@/lib/device';
import { requireRole } from '@/lib/session';
import { addDays, fmtDate, fmtTime, localParts, todayLocal } from '@/lib/time';
import { field, ui } from '@/lib/ui';
import { dismissNotifications, registerThisDevice } from './actions';

export default async function Home() {
  const staff = await requireRole('staff');
  const today = todayLocal();
  const [device, punches, recent, locations, notes] = await Promise.all([
    deviceState(staff.id),
    punchesFor([staff.id], today, today),
    dailyHours([staff.id], addDays(today, -14), addDays(today, -1)),
    getLocations(),
    unreadNotifications(staff.id),
  ]);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name;
  const last = punches.at(-1);
  const problems = recent.filter((d) => d.day_status === 'missing_out' || d.day_status === 'needs_review');

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="text-sm text-slate-500">{fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      <h1 className="-mt-2 text-2xl font-bold text-slate-900">Hi, {staff.full_name.split(' ')[0]}</h1>

      {device !== 'approved' && <DeviceCard state={device} />}

      {notes.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 shadow-sm">
          <div className="mb-2 text-sm font-semibold text-sky-900">What’s new</div>
          <ul className="space-y-2 text-sm text-sky-900">
            {notes.map((n) => (
              <li key={n.id}>
                <span className="text-xs text-sky-700">{fmtDate(localParts(n.created_at).date)} · </span>
                {n.link ? <Link className="hover:underline" href={n.link}>{n.message}</Link> : n.message}
              </li>
            ))}
          </ul>
          <ActionForm action={dismissNotifications} submit="Got it" buttonClass={field.btnSmall} className="mt-3" />
        </div>
      )}

      {problems.map((d) => (
        <Notice key={d.work_date} tone="error">
          <b>{fmtDate(d.work_date)}:</b> <StatusBadge status={d.day_status} /> That day pays 0 hours until it’s fixed.{' '}
          <Link className="font-semibold underline" href={`/requests?date=${d.work_date}`}>Fix a punch</Link>
        </Notice>
      ))}

      <div className={`${ui.card} p-5`}>
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Today</div>
        <div className="mt-1 text-lg font-semibold text-slate-900">
          {!last && 'Not clocked in yet'}
          {last?.kind === 'in' && <>Clocked in since {fmtTime(last.punched_at)}</>}
          {last?.kind === 'out' && <>Clocked out at {fmtTime(last.punched_at)}</>}
        </div>
        {last && (
          <div className="text-sm text-slate-600">
            {last.mode === 'remote' ? 'Remote' : locName(last.location_id) ?? ''}
          </div>
        )}

        <div className="mt-5 grid gap-3">
          <Link href="/scan" className={`${ui.btnPrimary} py-4 text-base`}>
            <CameraIcon /> Scan QR code to clock {last?.kind === 'in' ? 'out' : 'in'}
          </Link>
          {staff.remote_allowed && (
            <Link href="/punch?mode=remote" className={`${ui.btnSecondary} py-3`}>
              Clock {last?.kind === 'in' ? 'out' : 'in'} remotely
            </Link>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Tip: you can also scan the code with your phone’s camera. You must be on the school Wi-Fi.
        </p>
      </div>

      {punches.length > 0 && (
        <div className={`${ui.card} p-4`}>
          <div className="mb-2 text-sm font-semibold text-slate-900">Today’s punches</div>
          <ul className="divide-y divide-slate-100">
            {punches.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                <span className="font-medium">{p.kind === 'in' ? 'In' : 'Out'}</span>
                <span className="text-slate-600">
                  {fmtTime(p.punched_at)} · {p.mode === 'remote' ? 'Remote' : p.mode === 'manager' ? 'Added by admin' : locName(p.location_id)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DeviceCard({ state }: { state: string }) {
  if (state === 'pending')
    return <Notice tone="warn">This device is waiting for admin approval. You can’t clock in from it until then.</Notice>;
  if (state === 'other_staff')
    return <Notice tone="error">This device is registered to another staff member. Sign out and use your own device.</Notice>;
  return (
    <div className={`${ui.card} p-4`}>
      <div className="text-sm font-semibold text-slate-900">Set up this device</div>
      <p className="mb-3 mt-1 text-sm text-slate-600">
        {state === 'revoked'
          ? 'This device was removed from your account. Request it again to clock in from it.'
          : 'Clock-ins only work from your registered device.'}
      </p>
      <ActionForm action={registerThisDevice} submit="Register this device" />
    </div>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10" />
    </svg>
  );
}
