'use server';

import { revalidatePath } from 'next/cache';
import { ensureDevice } from '@/lib/device';
import { requireStaff } from '@/lib/session';
import { db } from '@/lib/supabase/admin';
import type { ActionState } from '@/lib/types';

export async function registerThisDevice(_prev: ActionState): Promise<ActionState> {
  const staff = await requireStaff();
  if (staff.role !== 'staff') return { error: 'Admin accounts do not clock in or out.' };
  const status = await ensureDevice(staff.id);
  revalidatePath('/');
  if (status === 'approved') return { ok: 'This device is ready.' };
  if (status === 'pending') return { ok: 'Request sent. An admin needs to approve this device.' };
  if (status === 'other_staff') return { error: 'This device is registered to someone else.' };
  return { error: 'Couldn’t register this device.' };
}

/** Marks all of the signed-in person's notifications as read. */
export async function dismissNotifications(_prev: ActionState): Promise<ActionState> {
  const staff = await requireStaff();
  const { error } = await db()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('staff_id', staff.id)
    .is('read_at', null);
  if (error) return { error: error.message };
  revalidatePath('/');
  return { ok: 'Done.' };
}
