'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase/admin';
import { leaveFields } from '@/lib/leave';
import { requireStaff } from '@/lib/session';
import type { ActionState } from '@/lib/types';

export async function submitLeave(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  if (staff.role !== 'staff') return { error: 'Admin accounts do not ask for leave.' };
  const { error } = await db().rpc('submit_leave', { p_staff: staff.id, ...leaveFields(fd) });
  if (error) return { error: error.message };
  revalidatePath('/leave');
  revalidatePath('/hours');
  return { ok: 'Sent to the admin. You’ll see the answer on your Home page.' };
}

export async function cancelLeave(id: string, _prev: ActionState): Promise<ActionState> {
  const staff = await requireStaff();
  const { error } = await db().rpc('cancel_leave', { p_actor: staff.id, p_leave: id });
  if (error) return { error: error.message };
  revalidatePath('/leave');
  revalidatePath('/hours');
  return { ok: 'Cancelled.' };
}
