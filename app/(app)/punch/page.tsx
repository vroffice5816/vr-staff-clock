import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/supabase/admin';
import { REJECT_MESSAGES } from '@/lib/labels';
import { callRecordPunch } from '@/lib/punch';
import { requireRole } from '@/lib/session';
import { fmtTime } from '@/lib/time';
import { ui } from '@/lib/ui';
import { ConfirmPunch } from './confirm';

export const metadata: Metadata = { title: 'Clock in / out' };
export const dynamic = 'force-dynamic';

export default async function PunchPage({ searchParams }: { searchParams: Promise<{ loc?: string; k?: string; mode?: string }> }) {
  const staff = await requireRole('staff');
  const { loc, k, mode: m } = await searchParams;
  const mode = loc ? 'onsite' : m === 'remote' ? 'remote' : null;
  if (!mode) return <Problem message="Scan the QR code at the school entrance to clock in or out." />;

  const preview = await callRecordPunch({ staffId: staff.id, mode, loc, key: k, commit: false });

  if (preview.status === 'rejected') {
    return <Problem message={REJECT_MESSAGES[preview.reason ?? ''] ?? 'This punch couldn’t be recorded.'} />;
  }
  if (preview.status === 'ignored') {
    return (
      <Problem tone="info"
        message={`Already recorded: clocked ${preview.kind?.toUpperCase()} at ${fmtTime(preview.punched_at)}. A second scan within 2 minutes is ignored.`} />
    );
  }

  let wantGps = false;
  if (mode === 'onsite' && loc) {
    const { data } = await db().from('locations').select('lat').eq('code', loc.toUpperCase()).maybeSingle();
    wantGps = data?.lat != null;
  }

  return (
    <ConfirmPunch
      kind={preview.kind!}
      mode={mode}
      locationName={preview.location_name ?? null}
      warning={preview.warning ?? null}
      noteRequired={Boolean(preview.note_required)}
      openSince={preview.open_since ?? null}
      loc={loc ?? ''}
      k={k ?? ''}
      wantGps={wantGps}
    />
  );
}

function Problem({ message, tone = 'error' }: { message: string; tone?: 'error' | 'info' }) {
  return (
    <div className="mx-auto max-w-md">
      <div className={`rounded-2xl border p-6 ${tone === 'error' ? 'border-red-200 bg-red-50 text-red-900' : 'border-sky-200 bg-sky-50 text-sky-900'}`}>
        <div className="text-lg font-semibold">{tone === 'error' ? 'Not recorded' : 'Nothing to do'}</div>
        <p className="mt-1 text-sm">{message}</p>
      </div>
      <Link href="/" className={`${ui.btnSecondary} mt-4 w-full`}>Back to Home</Link>
    </div>
  );
}
