import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Badge, Empty, PageTitle, Section, td, th } from '@/components/ui';
import { getPeriods } from '@/lib/data';
import { db } from '@/lib/supabase/admin';
import { fmtDate } from '@/lib/time';
import { field, ui } from '@/lib/ui';
import { addHoliday, addPeriod, deleteHoliday, setLock } from '../actions';

export const metadata: Metadata = { title: 'Periods & holidays' };
export const dynamic = 'force-dynamic';

export default async function AdminPeriods() {
  const [periods, { data: holidays }] = await Promise.all([
    getPeriods(),
    db().from('holidays').select('*').order('start_date', { ascending: false }),
  ]);
  return (
    <div>
      <PageTitle title="Payroll periods" />
      <Section title="Add a period">
        <ActionForm action={addPeriod} submit="Add period" className="flex flex-wrap items-end gap-3">
          <div><label className={field.label}>Label</label><input name="label" required placeholder="Nov28-Dec27" className={ui.input} /></div>
          <div><label className={field.label}>Start</label><input name="start_date" type="date" required className={ui.input} /></div>
          <div><label className={field.label}>End</label><input name="end_date" type="date" required className={ui.input} /></div>
        </ActionForm>
      </Section>
      <Section title="Periods">
        {periods.length === 0 ? <Empty>No periods yet.</Empty> : (
          <table className="w-full">
            <thead className="border-b border-slate-200"><tr><th className={th}>Label</th><th className={th}>Dates</th><th className={th}>Status</th><th className={th} /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {periods.map((p) => (
                <tr key={p.id}>
                  <td className={`${td} font-medium`}>{p.label}</td>
                  <td className={td}>{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</td>
                  <td className={td}>{p.locked_at ? <Badge tone="bg-slate-800 text-white ring-slate-800">Locked</Badge> : <Badge>Open</Badge>}</td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-2">
                      <a href={`/api/export?period=${p.id}`} className={field.btnSmall}>Export</a>
                      <ActionForm action={setLock.bind(null, p.id, !p.locked_at)} submit={p.locked_at ? 'Unlock' : 'Lock'}
                        buttonClass={p.locked_at ? field.btnSmallDanger : field.btnSmall} className=""
                        confirm={p.locked_at ? 'Unlock this period? Changes after export must be re-sent to payroll.' : 'Lock this period? No punches or corrections can be added to it.'} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-slate-500">Lock a period after you send its export, so nothing changes behind payroll’s back.</p>
      </Section>

      <PageTitle title="Holidays" />
      <Section title="Add a holiday or closure">
        <ActionForm action={addHoliday} submit="Add" className="flex flex-wrap items-end gap-3">
          <div><label className={field.label}>Name</label><input name="name" required placeholder="Winter Break" className={ui.input} /></div>
          <div><label className={field.label}>From</label><input name="start_date" type="date" required className={ui.input} /></div>
          <div><label className={field.label}>To (optional)</label><input name="end_date" type="date" className={ui.input} /></div>
          <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" name="school_closed" defaultChecked /> School closed</label>
        </ActionForm>
      </Section>
      <Section title="Holidays">
        {(holidays ?? []).length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {(holidays ?? []).map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  <b>{h.name}</b> · {fmtDate(h.start_date)}{h.end_date !== h.start_date && <> – {fmtDate(h.end_date)}</>}
                </span>
                <ActionForm action={deleteHoliday.bind(null, h.id)} submit="Delete" buttonClass={field.btnSmallDanger} className="" />
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Punches on these days and on weekends are flagged for review.</p>
      </Section>
    </div>
  );
}
