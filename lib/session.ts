import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { db } from '@/lib/supabase/admin';
import type { Role, Staff } from '@/lib/types';

/** The signed-in Auth user, re-validated with Supabase. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * The staff record for the signed-in user. The first sign-in links the Auth user to the
 * staff row with the same (verified) email.
 */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const user = await getUser();
  if (!user?.email) return null;
  const { data, error } = await db().rpc('link_staff', { p_user: user.id, p_email: user.email });
  if (error) throw new Error(error.message);
  const staff = data as Staff | null;
  return staff?.id && staff.active ? staff : null;
});

export async function requireStaff(): Promise<Staff> {
  const user = await getUser();
  if (!user) redirect('/login');
  const staff = await getStaff();
  if (!staff) redirect('/no-access');
  return staff;
}

export async function requireRole(...roles: Role[]): Promise<Staff> {
  const staff = await requireStaff();
  if (!roles.includes(staff.role)) redirect(staff.role === 'admin' ? '/manage' : '/');
  return staff;
}

/** Staff members that admins manage (admins themselves don't clock in/out). */
export async function managedStaff(staff: Staff): Promise<Staff[]> {
  if (staff.role !== 'admin') return [];
  const { data } = await db()
    .from('staff')
    .select('*')
    .eq('role', 'staff')
    .order('export_order')
    .order('full_name');
  return (data ?? []) as Staff[];
}
