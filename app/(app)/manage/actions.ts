'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase/admin';
import { leaveFields } from '@/lib/leave';
import { requireRole } from '@/lib/session';
import type { ActionState } from '@/lib/types';

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '');

function done(ok: string): ActionState {
  revalidatePath('/manage', 'layout');
  return { ok };
}

export async function decideRequest(id: string, approve: boolean, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('decide_request', {
    p_actor: me.id, p_request: id, p_approve: approve, p_note: str(formData.get('note')) || null,
  });
  return error ? { error: error.message } : done(approve ? 'Approved.' : 'Rejected.');
}

export async function decideDevice(id: string, approve: boolean, _prev: ActionState): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('decide_device', { p_actor: me.id, p_device: id, p_approve: approve });
  return error ? { error: error.message } : done(approve ? 'Device approved.' : 'Device removed.');
}

export async function voidPunch(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('void_punch', { p_actor: me.id, p_punch: id, p_reason: str(formData.get('reason')) });
  return error ? { error: error.message } : done('Punch voided.');
}

export async function addPunch(staffId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('manager_add_punch', {
    p_actor: me.id,
    p_staff: staffId,
    p_kind: str(formData.get('kind')),
    p_date: str(formData.get('date')) || null,
    p_time: str(formData.get('time')) || null,
    p_location: str(formData.get('location')) || null,
    p_reason: str(formData.get('reason')),
  });
  return error ? { error: error.message } : done('Punch added.');
}

// ---------- Leave ----------
export async function decideLeave(id: string, approve: boolean, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('decide_leave', {
    p_actor: me.id, p_leave: id, p_approve: approve, p_note: str(formData.get('note')) || null,
  });
  return error ? { error: error.message } : done(approve ? 'Leave approved.' : 'Leave rejected.');
}

export async function cancelLeaveAsAdmin(id: string, _prev: ActionState): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('cancel_leave', { p_actor: me.id, p_leave: id });
  return error ? { error: error.message } : done('Leave cancelled.');
}

export async function addLeave(staffId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('admin_add_leave', { p_actor: me.id, p_staff: staffId, ...leaveFields(formData) });
  return error ? { error: error.message } : done('Leave recorded.');
}
