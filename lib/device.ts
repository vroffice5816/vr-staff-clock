import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { db } from '@/lib/supabase/admin';

const COOKIE = 'vr_device';
const MAX_AGE = 400 * 24 * 60 * 60; // the longest browsers allow

const hash = (v: string) => createHash('sha256').update(v).digest('hex');

/** sha256 of this browser's device cookie, or null if it has none. */
export async function currentDeviceHash(): Promise<string | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  return v && /^[a-f0-9]{64}$/.test(v) ? hash(v) : null;
}

export type DeviceState = 'none' | 'pending' | 'approved' | 'revoked' | 'other_staff';

export async function deviceState(staffId: string): Promise<DeviceState> {
  const h = await currentDeviceHash();
  if (!h) return 'none';
  const { data } = await db().from('devices').select('staff_id, status').eq('device_hash', h).maybeSingle();
  if (!data) return 'none';
  if (data.staff_id !== staffId) return 'other_staff';
  return data.status as DeviceState;
}

function labelFromUserAgent(ua: string): string {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return 'Browser';
}

/**
 * Give this browser a device cookie (if it has none, or its old one was revoked) and
 * register it. Only call from a Server Action or Route Handler (it sets a cookie).
 */
export async function ensureDevice(staffId: string): Promise<DeviceState> {
  const jar = await cookies();
  const ua = (await headers()).get('user-agent') ?? '';

  let h = await currentDeviceHash();
  if (h) {
    const { data } = await db().from('devices').select('staff_id, status').eq('device_hash', h).maybeSingle();
    if (data?.status === 'revoked' && data.staff_id === staffId) h = null; // start over with a new device id
  }
  if (!h) {
    const value = randomBytes(32).toString('hex');
    jar.set(COOKIE, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: MAX_AGE,
    });
    h = hash(value);
  }

  const { data, error } = await db().rpc('register_device', {
    p_staff: staffId,
    p_hash: h,
    p_label: labelFromUserAgent(ua),
    p_user_agent: ua,
  });
  if (error) throw new Error(error.message);
  return (data as { status: DeviceState }).status;
}
