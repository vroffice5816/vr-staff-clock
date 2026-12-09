import 'server-only';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getStaff } from '@/lib/session';
import { ensureDevice } from '@/lib/device';

export { safeNext } from '@/lib/urls';

export async function siteOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/**
 * After Supabase has verified the person: make sure they are active staff (else sign
 * them out again) and register this browser as their device when they clock in/out.
 * Returns false when the email isn't a staff member.
 */
export async function finishSignIn(): Promise<boolean> {
  const staff = await getStaff();
  if (!staff) {
    const supabase = await createClient();
    await supabase.auth.signOut();
    return false;
  }
  if (staff.role !== 'admin') {
    await ensureDevice(staff.id);
  }
  return true;
}
