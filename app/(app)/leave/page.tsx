import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Badge, Empty, PageTitle, Section, td, th } from '@/components/ui';
import { getSettings, leaveFor } from '@/lib/data';
import { REQUEST_STATUS_TONE } from '@/lib/labels';
import { leaveDates, leaveLabel } from '@/lib/leave';
import { requireRole } from '@/lib/session';
import { addDays, todayLocal } from '@/lib/time';
import { field } from '@/lib/ui';
import { cancelLeave, submitLeave } from './actions';
import { LeaveForm } from '@/components/leave-form';

export const metadata: Metadata = { title: 'Leave' };

export default async function LeavePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const staff = await requireRole('staff');
  const { date } = await searchParams;
  const today = todayLocal();
  const settings = await getSettings();
  const minDate = addDays(today, -settings.request_window_days);
  const maxDate = addDays(today, 365);
  const leave = await leaveFor([staff.id]);
  const defaultDate = date && date >= minDate && date <= maxDate ? date : today;

  return (
    <div>
      <PageTitle title="Leave" />
      <Section title="Request leave">
        <p className="mb-4 text-sm text-slate-600">
          Vacation and personal leave must be asked for at least {settings.leave_notice_days} days ahead. Sick days can be
          reported any time, including afterwards (within {settings.request_window_days} days). You’ll see the admin’s answer
          on your Home page.
        </p>
        <LeaveForm action={submitLeave} submit="Send request" defaultDate={defaultDate} minDate={minDate} maxDate={maxDate}
          noticeFrom={addDays(today, settings.leave_notice_days)} noticeDays={settings.leave_notice_days} />
      </Section>

      <Section title="My leave">
        {leave.length === 0 ? <Empty>No leave yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-slate-200">
                <tr><th className={th}>Days</th><th className={th}>Type</th><th className={th}>Reason</th><th className={th}>Status</th><th className={th} /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leave.map((l) => (
                  <tr key={l.id}>
                    <td className={`${td} whitespace-nowrap`}>{leaveDates(l)}</td>
                    <td className={td}>{leaveLabel(l)}</td>
                    <td className={td}>
                      {l.reason}
                      {l.created_by !== l.staff_id && <div className="text-xs text-slate-500">Recorded by the office</div>}
                      {l.review_note && <div className="text-xs text-slate-500">Admin: {l.review_note}</div>}
                    </td>
                    <td className={td}><Badge tone={REQUEST_STATUS_TONE[l.status]}>{l.status}</Badge></td>
                    <td className={td}>
                      {l.status === 'pending' && (
                        <ActionForm action={cancelLeave.bind(null, l.id)} submit="Cancel" buttonClass={field.btnSmall} className="" />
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
