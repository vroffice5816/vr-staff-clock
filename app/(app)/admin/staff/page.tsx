import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, PageTitle, Section, td, th } from '@/components/ui';
import { getLocations } from '@/lib/data';
import { db } from '@/lib/supabase/admin';
import type { Staff } from '@/lib/types';
import { field } from '@/lib/ui';
import { StaffForm } from './staff-form';

export const metadata: Metadata = { title: 'Staff' };
export const dynamic = 'force-dynamic';

export default async function AdminStaff({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const [{ data: staff }, locations] = await Promise.all([
    db().from('staff').select('*').order('active', { ascending: false }).order('export_order').order('full_name'),
    getLocations(),
  ]);
  const people = (staff ?? []) as Staff[];
  const editing = edit ? people.find((p) => p.id === edit) : undefined;
  const loc = (id: string | null) => locations.find((l) => l.id === id)?.code ?? '—';

  return (
    <div>
      <PageTitle title="Staff" />
      <Section title={editing ? `Edit ${editing.full_name}` : 'Add a person'}
        aside={editing ? <Link href="/admin/staff" className="text-xs font-medium text-emerald-800 hover:underline">Add new instead</Link> : null}>
        <StaffForm key={editing?.id ?? 'new'} person={editing} locations={locations} />
      </Section>

      <Section title={`Everyone (${people.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="border-b border-slate-200">
              <tr><th className={th}>Order</th><th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Location</th><th className={th}>Options</th><th className={th} /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'opacity-50'}>
                  <td className={`${td} tabular-nums`}>{p.role === 'admin' ? '—' : p.export_order}</td>
                  <td className={`${td} font-medium`}>{p.full_name}</td>
                  <td className={td}>{p.email}</td>
                  <td className={td}>{p.role}</td>
                  <td className={td}>{p.role === 'admin' ? '—' : loc(p.home_location_id)}</td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      {p.role !== 'admin' && p.on_payroll && <Badge>payroll</Badge>}
                      {p.role !== 'admin' && p.remote_allowed && <Badge>remote</Badge>}
                      {!p.active && <Badge tone="bg-red-50 text-red-700 ring-red-200">inactive</Badge>}
                      {!p.auth_user_id && <Badge tone="bg-amber-50 text-amber-900 ring-amber-200">not signed in yet</Badge>}
                    </span>
                  </td>
                  <td className={td}><Link href={`/admin/staff?edit=${p.id}`} className={field.btnSmall}>Edit</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">“Order” sets the column order in the payroll export.</p>
      </Section>
    </div>
  );
}
