'use server';

import { revalidatePath } from 'next/cache';
import { callRecordPunch, type PunchResult } from '@/lib/punch';
import { requireStaff } from '@/lib/session';

const num = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? n : null;
};

export async function commitPunch(_prev: PunchResult | null, formData: FormData): Promise<PunchResult> {
  const staff = await requireStaff();
  if (staff.role !== 'staff') return { status: 'rejected', reason: 'admin_no_punch' };
  const mode = formData.get('mode') === 'remote' ? 'remote' : 'onsite';
  const result = await callRecordPunch({
    staffId: staff.id,
    mode,
    loc: String(formData.get('loc') ?? '') || null,
    key: String(formData.get('k') ?? '') || null,
    lat: num(formData.get('lat')),
    lng: num(formData.get('lng')),
    accuracy: num(formData.get('accuracy')),
    note: String(formData.get('note') ?? ''),
    expectedKind: String(formData.get('expected') ?? ''),
    forgotOutAt: /^\d{2}:\d{2}$/.test(String(formData.get('forgot_out') ?? '')) ? String(formData.get('forgot_out')) : null,
    commit: true,
  });
  if (result.status === 'ok') revalidatePath('/');
  return result;
}
