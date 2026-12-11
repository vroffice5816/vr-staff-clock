import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { PageTitle, Section } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { field, ui } from '@/lib/ui';
import { saveSettings } from '../actions';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function AdminSettings() {
  const s = await getSettings();
  const f = (name: string, label: string, value: string | number, help: string, type = 'number', step?: string) => (
    <div>
      <label className={field.label} htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} step={step} required defaultValue={value} className={ui.input} />
      <p className="mt-1 text-xs text-slate-500">{help}</p>
    </div>
  );
  return (
    <div>
      <PageTitle title="Settings" />
      <Section title="Rules">
        <ActionForm action={saveSettings} submit="Save settings">
          <div className="grid gap-4 sm:grid-cols-2">
            {f('cutoff_time', 'Daily cutoff', s.cutoff_time.slice(0, 5), 'Open shifts become Missing Out after this time.', 'time')}
            {f('cooldown_seconds', 'Duplicate scan window (seconds)', s.cooldown_seconds, 'A second scan within this time is ignored.')}
            {f('break_threshold_hours', 'Break applies from (hours)', s.break_threshold_hours, 'Days with Gross at or above this get a break taken off.', 'number', '0.25')}
            {f('break_minutes', 'Break length (minutes)', s.break_minutes, 'Unpaid break taken off those days.')}
            {f('request_window_days', 'Correction window (days)', s.request_window_days, 'How far back staff can ask for a correction.')}
            {f('max_devices', 'Devices per person', s.max_devices, 'Approved devices allowed for on-site staff.')}
            {f('max_devices_remote', 'Devices per remote-allowed person', s.max_devices_remote, 'e.g. a phone and a laptop.')}
            {f('leave_notice_days', 'Leave notice (days)', s.leave_notice_days, 'Vacation and personal leave must be asked for this far ahead. Sick leave is not limited.')}
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
