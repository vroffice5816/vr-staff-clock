import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { BrandLogo } from '@/components/brand-logo';
import { APP_NAME, SCHOOL_NAME } from '@/lib/config';
import { requireRole } from '@/lib/session';
import { siteOrigin } from '@/lib/sign-in';
import { db } from '@/lib/supabase/admin';
import { PrintButton } from './print-button';

export const metadata: Metadata = { title: 'QR code' };
export const dynamic = 'force-dynamic';

/** Printable sign for the entrance. Admin only (it contains the location's secret). */
export default async function QrPage({ params }: { params: Promise<{ code: string }> }) {
  await requireRole('admin');
  const { code } = await params;
  const { data: loc } = await db().from('locations').select('*').eq('code', code.toUpperCase()).maybeSingle();
  if (!loc) notFound();

  const url = `${await siteOrigin()}/punch?loc=${loc.code}&k=${loc.qr_secret}`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center p-8 text-center">
      <BrandLogo className="mb-3 h-16 w-16" />
      <div className="text-sm font-semibold uppercase tracking-widest text-emerald-800">{SCHOOL_NAME}</div>
      <h1 className="mt-2 text-4xl font-extrabold text-slate-900">Staff clock in / out</h1>
      <p className="mt-1 text-lg text-slate-600">{loc.name}</p>
      <div className="my-6 w-80" dangerouslySetInnerHTML={{ __html: svg }} />
      <ol className="space-y-1 text-left text-base text-slate-700">
        <li>1. Connect to the school Wi-Fi.</li>
        <li>2. Open {APP_NAME} and tap <b>Scan</b>, or scan with your camera.</li>
        <li>3. Confirm. First scan of the day is IN, the next is OUT.</li>
      </ol>
      <PrintButton />
      <p className="no-print mt-4 break-all text-xs text-slate-400">
        Test link (same as the code; don’t share it): <a className="underline" href={url}>{url}</a>
      </p>
    </div>
  );
}
