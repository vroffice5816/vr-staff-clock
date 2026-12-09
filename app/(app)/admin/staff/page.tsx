import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Badge, PageTitle, Section, td, th } from '@/components/ui';
import { getLocations } from '@/lib/data';
import { db } from '@/lib/supabase/admin';
import type { Location, Staff } from '@/lib/types';
import { field, ui } from '@/lib/ui';
import { saveStaff } from '../actions';

export const metadata: Metadata = { title: 'Staff' };
export const dynamic = 'force-dynamic';

export default async function AdminStaff({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const [{ data: staff }, locations, { data: ml }] = await Promise.all([
    db().from('staff').select('*').order('active', { ascending: false }).order('export_order').order('full_name'),
    getLocations(),
    db().from('manager_locations').select('*'),
  ]);
  const people = (staff ?? []) as Staff[];
  const editing = edit ? people.find((p) => p.id === edit) : undefined;
  const loc = (id: string | null) => locations.find((l) => l.id === id)?.code ?? '—';

  return (
    <div>
      <PageTitle title="Staff" />
      <Section title={editing ? `Edit ${editing.full_name}` : 'Add a staff member'}
        aside={editing ? <Link href="/admin/staff" className="text-xs font-medium text-emerald-800 hover:underline">Add new instead</Link> : null}>
        <StaffForm key={editing?.id ?? 'new'} person={editing} locations={locations}
          manages={(ml ?? []).filter((m) => m.staff_id === editing?.id).map((m) => m.location_id as string)} />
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
                  <td className={`${td} tabular-nums`}>{p.export_order}</td>
                  <td className={`${td} font-medium`}>{p.full_name}</td>
                  <td className={td}>{p.email}</td>
                  <td className={td}>{p.role}</td>
                  <td className={td}>{loc(p.home_location_id)}</td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      {p.on_payroll && <Badge>payroll</Badge>}
                      {p.remote_allowed && <Badge>remote</Badge>}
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

function StaffForm({ person, locations, manages }: { person?: Staff; locations: Location[]; manages: string[] }) {
  return (
    <ActionForm action={saveStaff.bind(null, person?.id ?? null)} submit={person ? 'Save' : 'Add staff member'}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <label className={field.label} htmlFor="full_name">Full name</label>
          <input id="full_name" name="full_name" required defaultValue={person?.full_name} className={ui.input} />
        </div>
        <div className="sm:col-span-1">
          <label className={field.label} htmlFor="email">Email (used to sign in)</label>
          <input id="email" name="email" type="email" required defaultValue={person?.email} className={ui.input} />
        </div>
        <div className="sm:col-span-1">
          <label className={field.label} htmlFor="password">Password (optional)</label>
          <input id="password" name="password" type="password" minLength={6} autoComplete="new-password"
            placeholder={person ? 'Leave blank to keep existing' : 'If not registered in other app'} className={ui.input} />
        </div>
        <div>
          <label className={field.label} htmlFor="role">Role</label>
          <select id="role" name="role" defaultValue={person?.role ?? 'staff'} className={field.select}>
            <option value="staff">Staff</option><option value="manager">Manager</option><option value="admin">Admin</option>
          </select>
        </div>
        <div>
          <label className={field.label} htmlFor="home_location_id">Home location</label>
          <select id="home_location_id" name="home_location_id" defaultValue={person?.home_location_id ?? ''} className={field.select}>
            <option value="">—</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        <div>
          <label className={field.label} htmlFor="export_order">Export order</label>
          <input id="export_order" name="export_order" type="number" defaultValue={person?.export_order ?? 100} className={ui.input} />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="on_payroll" defaultChecked={person?.on_payroll ?? true} /> On payroll (in export)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="remote_allowed" defaultChecked={person?.remote_allowed} /> Remote work allowed</label>
        {person && <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={person.active} /> Active</label>}
      </div>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium text-slate-700">Manages (managers only)</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {locations.map((l) => (
            <label key={l.id} className="flex items-center gap-2">
              <input type="checkbox" name="manages" value={l.id} defaultChecked={manages.includes(l.id)} /> {l.name}
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
