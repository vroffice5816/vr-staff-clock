import type { Metadata } from 'next';
import { requireRole } from '@/lib/session';
import { Scanner } from './scanner';

export const metadata: Metadata = { title: 'Scan' };
export const dynamic = 'force-dynamic';

export default async function ScanPage() {
  await requireRole('staff');
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-1 text-xl font-bold text-slate-900">Scan the school QR code</h1>
      <p className="mb-4 text-sm text-slate-600">Point your camera at the code by the entrance.</p>
      <Scanner />
    </div>
  );
}
