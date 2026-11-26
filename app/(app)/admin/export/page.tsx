import type { Metadata } from 'next';
import { PageTitle, Section } from '@/components/ui';
import { getLocations, pickPeriod } from '@/lib/data';
import { field, ui } from '@/lib/ui';

export const metadata: Metadata = { title: 'Export' };

export default async function AdminExport() {
  const [{ period, periods }, locations] = await Promise.all([pickPeriod(), getLocations()]);
  return (
    <div>
      <PageTitle title="Payroll export" />
      <Section title="Download timesheet">
        <form action="/api/export" method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label className={field.label} htmlFor="period">Period</label>
            <select id="period" name="period" defaultValue={period?.id} className={field.select}>
              {periods.map((p) => <option key={p.id} value={p.id}>{p.label}{p.locked_at ? ' (locked)' : ''}</option>)}
            </select>
          </div>
          <div>
            <label className={field.label} htmlFor="location">Location</label>
            <select id="location" name="location" defaultValue="" className={field.select}>
              <option value="">All locations</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <button className={ui.btnPrimary}>Download .xlsx</button>
        </form>
        <p className="mt-4 text-sm text-slate-600">
          Sheet 1 has the same layout as the monthly timesheet tabs (Time In, Step Out, Back In, Time Out, Gross, Break, Net per
          person). Sheet 2 lists everything payroll should know about: remote days, manager entries, corrections, and days that
          aren’t complete (highlighted in yellow on sheet 1, paid 0).
        </p>
      </Section>
    </div>
  );
}
