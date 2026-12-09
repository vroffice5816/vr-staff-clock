'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/session';
import type { ActionState } from '@/lib/types';

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '');
const bool = (v: FormDataEntryValue | null) => v === 'on' || v === 'true';
const numOrNull = (v: FormDataEntryValue | null) => {
  const s = str(v);
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

async function audit(actor: string, action: string, table: string, id: string, after: unknown) {
  await db().from('audit_log').insert({ actor_id: actor, action, table_name: table, record_id: id, after });
}

function ok(msg: string, path = '/admin'): ActionState {
  revalidatePath(path, 'layout');
  return { ok: msg };
}

async function syncAuthUser(email: string, authUserId: string | null, password: string): Promise<string | null> {
  if (authUserId) {
    if (!password) return null;
    const { error } = await db().auth.admin.updateUserById(authUserId, { password });
    return error ? error.message : null;
  }

  const { error: createErr } = await db().auth.admin.createUser({
    email,
    email_confirm: true,
    ...(password ? { password } : {}),
  });
  if (!createErr || !password) return null;

  // Email may already exist in Auth (e.g. from the other school app). Update its password if requested.
  for (let page = 1; ; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 200 });
    if (error) return error.message;
    const existing = data.users.find((u) => u.email?.toLowerCase() === email);
    if (existing) {
      const { error: updErr } = await db().auth.admin.updateUserById(existing.id, { password });
      return updErr ? updErr.message : null;
    }
    if (data.users.length < 200) return createErr.message;
  }
}

// ---------- Staff ----------
export async function saveStaff(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const email = str(fd.get('email')).toLowerCase();
  const rawPassword = fd.get('password');
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  const row = {
    full_name: str(fd.get('full_name')),
    email,
    role: str(fd.get('role')) || 'staff',
    home_location_id: str(fd.get('home_location_id')) || null,
    on_payroll: bool(fd.get('on_payroll')),
    remote_allowed: bool(fd.get('remote_allowed')),
    active: id ? bool(fd.get('active')) : true,
    export_order: numOrNull(fd.get('export_order')) ?? 100,
  };
  if (!row.full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a name and a valid email.' };
  if (password && password.length < 6) return { error: 'Password must be at least 6 characters.' };
  if (id === me.id && (row.role !== 'admin' || !row.active)) return { error: 'You can’t remove your own admin access.' };

  let authUserId: string | null = null;
  if (id) {
    // A new email means a new sign-in: unlink the old login.
    const { data: old } = await db().from('staff').select('email, auth_user_id').eq('id', id).single();
    if (old && old.email !== email) {
      Object.assign(row, { auth_user_id: null });
    } else {
      authUserId = (old?.auth_user_id as string | null) ?? null;
    }
  }
  const res = id
    ? await db().from('staff').update(row).eq('id', id).select('id').single()
    : await db().from('staff').insert(row).select('id').single();
  if (res.error) return { error: res.error.code === '23505' ? 'That email is already used by another staff member.' : res.error.message };
  const staffId = res.data.id as string;

  // Managers: which locations they look after.
  const locs = fd.getAll('manages').map(String).filter(Boolean);
  await db().from('manager_locations').delete().eq('staff_id', staffId);
  if (row.role === 'manager' && locs.length) {
    await db().from('manager_locations').insert(locs.map((location_id) => ({ staff_id: staffId, location_id })));
  }

  const authError = await syncAuthUser(email, authUserId, password);
  if (authError) return { error: `Staff saved, but couldn’t update password: ${authError}` };

  await audit(me.id, id ? 'staff_updated' : 'staff_added', 'staff', staffId, { ...row, manages: locs });
  return ok(id ? 'Saved.' : `${row.full_name} added. They can sign in with ${email}.`);
}

// ---------- Locations ----------
export async function saveLocation(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const cidrs = str(fd.get('allowed_cidrs'))
    .split(/[\s,]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (c.includes('/') ? c : c.includes(':') ? `${c}/128` : `${c}/32`));
  const row = {
    code: str(fd.get('code')).toUpperCase(),
    name: str(fd.get('name')),
    allowed_cidrs: cidrs,
    lat: numOrNull(fd.get('lat')),
    lng: numOrNull(fd.get('lng')),
    radius_m: numOrNull(fd.get('radius_m')) ?? 150,
    active: id ? bool(fd.get('active')) : true,
  };
  if (!/^[A-Z0-9]{2,10}$/.test(row.code) || !row.name) return { error: 'Code must be 2–10 letters/numbers, and a name is required.' };
  const res = id ? await db().from('locations').update(row).eq('id', id) : await db().from('locations').insert(row);
  if (res.error) {
    return { error: /cidr|inet/i.test(res.error.message) ? 'One of the IP addresses isn’t valid.' : res.error.message };
  }
  await audit(me.id, id ? 'location_updated' : 'location_added', 'locations', id ?? row.code, row);
  return ok('Saved.');
}

export async function rotateQr(id: string, _prev: ActionState): Promise<ActionState> {
  const me = await requireRole('admin');
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const { error } = await db().from('locations').update({ qr_secret: secret }).eq('id', id);
  if (error) return { error: error.message };
  await audit(me.id, 'qr_rotated', 'locations', id, null);
  return ok('New QR code created. Print it and replace the old one: the old code no longer works.');
}

// ---------- Periods & holidays ----------
export async function addPeriod(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const row = { label: str(fd.get('label')), start_date: str(fd.get('start_date')), end_date: str(fd.get('end_date')) };
  if (!row.label || !row.start_date || !row.end_date) return { error: 'Fill in all three fields.' };
  if (row.end_date < row.start_date) return { error: 'The end date is before the start date.' };
  const { data: overlap } = await db().from('payroll_periods').select('label')
    .lte('start_date', row.end_date).gte('end_date', row.start_date).limit(1);
  if (overlap?.length) return { error: `Overlaps with ${overlap[0]!.label}.` };
  const { error } = await db().from('payroll_periods').insert(row);
  if (error) return { error: error.code === '23505' ? 'That label is already used.' : error.message };
  await audit(me.id, 'period_added', 'payroll_periods', row.label, row);
  return ok('Period added.');
}

export async function setLock(id: string, lock: boolean, _prev: ActionState): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().rpc('set_period_lock', { p_actor: me.id, p_period: id, p_lock: lock });
  return error ? { error: error.message } : ok(lock ? 'Locked.' : 'Unlocked.');
}

export async function addHoliday(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const start = str(fd.get('start_date'));
  const row = { name: str(fd.get('name')), start_date: start, end_date: str(fd.get('end_date')) || start, school_closed: bool(fd.get('school_closed')) };
  if (!row.name || !row.start_date) return { error: 'A name and a date are required.' };
  const { error } = await db().from('holidays').insert(row);
  if (error) return { error: error.message };
  await audit(me.id, 'holiday_added', 'holidays', row.name, row);
  return ok('Added.');
}

export async function deleteHoliday(id: string, _prev: ActionState): Promise<ActionState> {
  const me = await requireRole('admin');
  const { error } = await db().from('holidays').delete().eq('id', id);
  if (error) return { error: error.message };
  await audit(me.id, 'holiday_deleted', 'holidays', id, null);
  return ok('Deleted.');
}

// ---------- Settings ----------
export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireRole('admin');
  const row = {
    cutoff_time: str(fd.get('cutoff_time')),
    cooldown_seconds: numOrNull(fd.get('cooldown_seconds')),
    break_threshold_hours: numOrNull(fd.get('break_threshold_hours')),
    break_minutes: numOrNull(fd.get('break_minutes')),
    request_window_days: numOrNull(fd.get('request_window_days')),
    max_devices: numOrNull(fd.get('max_devices')),
    max_devices_remote: numOrNull(fd.get('max_devices_remote')),
  };
  if (Object.values(row).some((v) => v === null || v === '')) return { error: 'Fill in every field.' };
  const { error } = await db().from('settings').update(row).eq('id', true);
  if (error) return { error: 'One of the values is out of range.' };
  await audit(me.id, 'settings_updated', 'settings', 'settings', row);
  return ok('Settings saved.');
}
