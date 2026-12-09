'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import type { Location, Role, Staff } from '@/lib/types';
import { field, ui } from '@/lib/ui';
import { saveStaff } from '../actions';

export function StaffForm({ person, locations }: { person?: Staff; locations: Location[] }) {
  const [role, setRole] = useState<Role>(person?.role === 'admin' ? 'admin' : 'staff');
  const isStaff = role === 'staff';

  return (
    <ActionForm action={saveStaff.bind(null, person?.id ?? null)} submit={person ? 'Save' : 'Add person'}>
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
          <select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={field.select}>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        {isStaff && (
          <>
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
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {isStaff ? (
          <>
            <label className="flex items-center gap-2"><input type="checkbox" name="on_payroll" defaultChecked={person?.on_payroll ?? true} /> On payroll (in export)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="remote_allowed" defaultChecked={person?.remote_allowed} /> Remote work allowed</label>
          </>
        ) : (
          <span className="text-slate-500">Admins manage entries only—they don’t clock in/out or appear on payroll.</span>
        )}
        {person && <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={person.active} /> Active</label>}
      </div>
    </ActionForm>
  );
}
