import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HoursTable } from '@/components/hours-table';
import { PeriodPicker } from '@/components/period-picker';
import { PageTitle, Section } from '@/components/ui';
import { dailyHours, getSettings, pickPeriod } from '@/lib/data';
import { requireStaff } from '@/lib/session';

export const metadata: Metadata = { title: 'My hours' };

export default async function HoursPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const staff = await requireStaff();
  const { period: pid } = await searchParams;
  const { period, periods } = await pickPeriod(pid);
  const [days, settings] = await Promise.all([
    period ? dailyHours([staff.id], period.start_date, period.end_date) : [],
    getSettings(),
  ]);

  return (
    <div>
      <PageTitle title="My hours">
        {period && <Suspense><PeriodPicker periods={periods} value={period.id} /></Suspense>}
      </PageTitle>
      <Section title={period ? `Payroll period ${period.label}` : 'No payroll periods yet'}>
        <HoursTable days={days} />
        <p className="mt-3 text-xs text-slate-500">
          Gross is time clocked in. A {settings.break_minutes}-minute break is taken off days of {settings.break_threshold_hours} hours or more. Days that aren’t complete pay 0 until fixed.
        </p>
      </Section>
    </div>
  );
}
