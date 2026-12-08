import 'server-only';
import { db } from '@/lib/supabase/admin';
import { currentDeviceHash } from '@/lib/device';
import { clientIp } from '@/lib/ip';

export type PunchResult = {
  status: 'rejected' | 'ignored' | 'preview' | 'changed' | 'note_required' | 'bad_time' | 'ok';
  reason?: string;
  kind?: 'in' | 'out';
  punched_at?: string;
  location_name?: string | null;
  mode?: 'onsite' | 'remote';
  warning?: 'short_shift' | 'late_in' | null;
  note_required?: boolean;
  flags?: string[];
  open_since?: string | null;
};

export type PunchInput = {
  staffId: string;
  mode: 'onsite' | 'remote';
  loc?: string | null;
  key?: string | null;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  note?: string | null;
  expectedKind?: string | null;
  /** HH:MM they left, for "I'm coming back, I forgot to clock out". */
  forgotOutAt?: string | null;
  commit: boolean;
};

/** Calls record_punch with the IP and device taken from the request, never from the browser. */
export async function callRecordPunch(i: PunchInput): Promise<PunchResult> {
  const [hash, ip] = await Promise.all([currentDeviceHash(), clientIp()]);
  const { data, error } = await db().rpc('record_punch', {
    p_staff: i.staffId,
    p_device_hash: hash,
    p_ip: ip,
    p_mode: i.mode,
    p_location_code: i.loc ?? null,
    p_qr_key: i.key ?? null,
    p_lat: i.lat ?? null,
    p_lng: i.lng ?? null,
    p_accuracy: i.accuracy ?? null,
    p_note: i.note ?? null,
    p_expected_kind: i.expectedKind ?? null,
    p_commit: i.commit,
    p_forgot_out_at: i.forgotOutAt ?? null,
  });
  if (error) throw new Error(error.message);
  return data as PunchResult;
}
