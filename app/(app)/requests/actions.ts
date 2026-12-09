'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase/admin';
import { requireStaff } from '@/lib/session';
import type { ActionState } from '@/lib/types';

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '');

export async function submitRequest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  if (staff.role !== 'staff') return { error: 'Admin accounts do not submit requests.' };
  const type = str(formData.get('type'));
  if (!['missing_in', 'missing_out', 'void', 'other'].includes(type)) return { error: 'Choose what needs fixing.' };
  const { error } = await db().rpc('submit_request', {
    p_staff: staff.id,
    p_type: type,
    p_date: str(formData.get('date')) || null,
    p_time: str(formData.get('time')) || null,
    p_target: str(formData.get('target')) || null,
    p_reason: str(formData.get('reason')),
  });
  if (error) return { error: error.message };
  revalidatePath('/requests');
  revalidatePath('/');
  return { ok: 'Request sent to the admin.' };
}

export async function cancelRequest(id: string, _prev: ActionState): Promise<ActionState> {
  const staff = await requireStaff();
  if (staff.role !== 'staff') return { error: 'Admin accounts do not submit requests.' };
  const { error } = await db().rpc('cancel_request', { p_staff: staff.id, p_request: id });
  if (error) return { error: error.message };
  revalidatePath('/requests');
  return { ok: 'Cancelled.' };
}
