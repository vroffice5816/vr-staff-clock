'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SCHOOL_TIMEZONE } from '@/lib/config';
import { REJECT_MESSAGES } from '@/lib/labels';
import type { PunchResult } from '@/lib/punch';
import { ui } from '@/lib/ui';
import { commitPunch } from './actions';

type Props = {
  kind: 'in' | 'out';
  mode: 'onsite' | 'remote';
  locationName: string | null;
  warning: 'short_shift' | 'late_in' | null;
  noteRequired: boolean;
  loc: string;
  k: string;
  wantGps: boolean;
  openSince: string | null;
};

const WARNINGS = {
  short_shift: 'You clocked in less than 15 minutes ago. Are you sure you want to clock OUT?',
  late_in: 'It’s after 9 PM. Are you sure you want to clock IN?',
};

/** HH:MM (24 h) of an instant at the school. */
const hhmm = (d: Date) =>
  d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: SCHOOL_TIMEZONE });
const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: SCHOOL_TIMEZONE });

export function ConfirmPunch({ kind, mode, locationName, warning, noteRequired, loc, k, wantGps, openSince }: Props) {
  const [result, action, pending] = useActionState<PunchResult | null, FormData>(commitPunch, null);
  const [now, setNow] = useState(() => new Date());
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [sure, setSure] = useState(!warning);
  const [forgot, setForgot] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!wantGps || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => undefined,
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }, [wantGps]);

  if (result?.status === 'ok') {
    return (
      <div className="mx-auto max-w-md text-center">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-8">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700 text-3xl text-white">✓</div>
          <div className="text-2xl font-bold text-emerald-900">{result.flags?.includes('forgot_out') ? 'Welcome back: clocked IN' : `Clocked ${result.kind?.toUpperCase()}`}</div>
          <div className="mt-1 text-lg text-emerald-900">
            {new Date(result.punched_at!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: SCHOOL_TIMEZONE })}
            {result.mode === 'remote' ? ' · Remote' : result.location_name ? ` · ${result.location_name}` : ''}
          </div>
          {result.flags?.includes('forgot_out') && (
            <p className="mt-3 text-sm text-emerald-900">Your manager will confirm the time you left. Until then, today shows “Needs review”.</p>
          )}
        </div>
        <Link href="/" className={`${ui.btnSecondary} mt-4 w-full`}>Done</Link>
      </div>
    );
  }

  const message =
    result?.status === 'rejected' ? REJECT_MESSAGES[result.reason ?? ''] ?? 'This punch couldn’t be recorded.'
    : result?.status === 'note_required' ? 'Please add a short note on what you worked on.'
    : result?.status === 'ignored' ? 'Already recorded a moment ago.'
    : result?.status === 'bad_time' ? 'The time you left must be after you clocked in and before now.'
    : null;

  const isIn = kind === 'in';

  return (
    <div className="mx-auto max-w-md">
      {result?.status === 'changed' && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Your status changed since this screen opened.{' '}
          <button className="font-semibold underline" onClick={() => router.refresh()}>Reload</button>
        </div>
      )}
      <form action={action} className={`${ui.card} p-6 text-center`}>
        <div className="text-sm font-medium text-slate-500">{mode === 'remote' ? 'Remote' : locationName}</div>
        <div className={`mt-2 text-4xl font-extrabold ${isIn ? 'text-emerald-800' : 'text-slate-900'}`}>Clock {isIn ? 'IN' : 'OUT'}</div>
        <div className="mt-1 text-2xl tabular-nums text-slate-700">
          {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: SCHOOL_TIMEZONE })}
        </div>

        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="loc" value={loc} />
        <input type="hidden" name="k" value={k} />
        <input type="hidden" name="expected" value={kind} />
        <input type="hidden" name="lat" value={gps?.lat ?? ''} />
        <input type="hidden" name="lng" value={gps?.lng ?? ''} />
        <input type="hidden" name="accuracy" value={gps?.accuracy ?? ''} />

        {noteRequired && (
          <div className="mt-5 text-left">
            <label htmlFor="note" className="mb-1 block text-sm font-medium text-slate-700">What did you work on?</label>
            <input id="note" name="note" required maxLength={500} className={ui.input} placeholder="One line is enough" />
          </div>
        )}

        {warning && (
          <label className="mt-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-left text-sm text-amber-900">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5" />
            {WARNINGS[warning]}
          </label>
        )}

        {message && <div role="alert" className="mt-4 text-sm font-medium text-red-700">{message}</div>}

        <button type="submit" disabled={pending || !sure} className={`${ui.btnPrimary} mt-6 w-full py-4 text-lg`}>
          {pending ? 'Saving…' : `Confirm clock ${isIn ? 'in' : 'out'}`}
        </button>
        <Link href="/" className={`${ui.btnGhost} mt-2 w-full`}>Cancel</Link>
        {!isIn && <p className="mt-3 text-xs text-slate-500">Don’t clock out for lunch: 30 minutes is taken off automatically.</p>}
      </form>

      {!isIn && openSince && (
        <div className={`${ui.card} mt-4 p-5`}>
          {!forgot ? (
            <button type="button" onClick={() => setForgot(true)} className="w-full text-left text-sm font-semibold text-emerald-800">
              Coming back? I forgot to clock out when I left →
            </button>
          ) : (
            <form action={action} className="space-y-3">
              <div className="text-sm font-semibold text-slate-900">I forgot to clock out</div>
              <p className="text-sm text-slate-600">
                You clocked in at {clock(new Date(openSince))}. Enter when you left: you’ll be clocked back IN now, and your
                manager will confirm the time you left.
              </p>
              <input type="hidden" name="mode" value={mode} />
              <input type="hidden" name="loc" value={loc} />
              <input type="hidden" name="k" value={k} />
              <input type="hidden" name="expected" value="in" />
              <div>
                <label htmlFor="forgot_out" className="mb-1 block text-sm font-medium text-slate-700">I left at</label>
                <input id="forgot_out" name="forgot_out" type="time" required min={hhmm(new Date(openSince))} max={hhmm(now)} className={ui.input} />
              </div>
              <div>
                <label htmlFor="fnote" className="mb-1 block text-sm font-medium text-slate-700">Note (optional)</label>
                <input id="fnote" name="note" maxLength={300} className={ui.input} placeholder="e.g. went to Brookside for a meeting" />
              </div>
              <button type="submit" disabled={pending} className={`${ui.btnPrimary} w-full py-3`}>
                {pending ? 'Saving…' : 'Clock IN now'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
