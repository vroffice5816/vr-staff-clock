import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Badge, Empty, PageTitle, Section, td, th } from '@/components/ui';
import { getSettings, punchesFor, requestsFor } from '@/lib/data';
import { REQUEST_TYPES } from '@/lib/labels';
import { requireRole } from '@/lib/session';
import { addDays, fmtDate, fmtTime, todayLocal } from '@/lib/time';
import { field } from '@/lib/ui';
import { cancelRequest } from './actions';
import { RequestForm } from './request-form';

export const metadata: Metadata = { title: 'Fix a punch' };

const STATUS_TONE: Record<string, string> = {
  pending: 'bg-violet-50 text-violet-800 ring-violet-200',
  approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rejected: 'bg-red-50 text-red-800 ring-red-200',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const staff = await requireRole('staff');
  const { date } = await searchParams;
  const today = todayLocal();
  const settings = await getSettings();
  const minDate = addDays(today, -settings.request_window_days);
  const [punches, requests] = await Promise.all([punchesFor([staff.id], minDate, today), requestsFor([staff.id])]);
  const defaultDate = date && date >= minDate && date <= today ? date : today;

  return (
    <div>
      <PageTitle title="Fix a punch" />
      <Section title="Ask for a correction">
        <p className="mb-4 text-sm text-slate-600">
          Forgot to scan, scanned by mistake, or something missing on My punches? Tell the admin what happened. Off sick or on vacation? Use Leave instead. Requests must be made within{' '}
          {settings.request_window_days} days.
        </p>
        <RequestForm
          punches={punches.map((p) => ({ id: p.id, work_date: p.work_date, kind: p.kind, time: fmtTime(p.punched_at) }))}
          defaultDate={defaultDate}
          minDate={minDate}
          maxDate={today}
        />
      </Section>

      <Section title="My fix requests">
        {requests.length === 0 ? (
          <Empty>No requests yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-slate-200">
                <tr><th className={th}>Day</th><th className={th}>Type</th><th className={th}>Time</th><th className={th}>Reason</th><th className={th}>Status</th><th className={th} /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(r.work_date)}</td>
                    <td className={td}>{REQUEST_TYPES[r.type]}</td>
                    <td className={td}>{r.requested_time?.slice(0, 5) ?? ''}</td>
                    <td className={td}>
                      {r.reason}
                      {r.review_note && <div className="text-xs text-slate-500">Admin: {r.review_note}</div>}
                    </td>
                    <td className={td}><Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge></td>
                    <td className={td}>
                      {r.status === 'pending' && (
                        <ActionForm action={cancelRequest.bind(null, r.id)} submit="Cancel" buttonClass={field.btnSmall} className="" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
