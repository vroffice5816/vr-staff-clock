import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { PageTitle, Section } from '@/components/ui';
import { getLocations } from '@/lib/data';
import { clientIp } from '@/lib/ip';
import type { Location } from '@/lib/types';
import { field, ui } from '@/lib/ui';
import { rotateQr, saveLocation } from '../actions';

export const metadata: Metadata = { title: 'Locations' };
export const dynamic = 'force-dynamic';

export default async function AdminLocations() {
  const [locations, ip] = await Promise.all([getLocations(), clientIp()]);
  return (
    <div>
      <PageTitle title="Locations" />
      <div className="mb-5 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        Your IP address right now: <b className="font-mono">{ip ?? 'unknown'}</b>. Open this page on a phone connected to a
        school’s Wi-Fi to see that school’s address, then add it below. Add both addresses if you see an IPv4 one
        (like 203.0.113.10) and an IPv6 one (like 2001:db8:…); for IPv6, add the network prefix (usually the first four
        groups followed by ::/64).
      </div>
      {locations.map((l) => (
        <Section key={l.id} title={`${l.name} (${l.code})`}
          aside={<a href={`/qr/${l.code}`} target="_blank" className={field.btnSmall}>Print QR code</a>}>
          <LocationForm loc={l} />
          <div className="mt-4 border-t border-slate-100 pt-4">
            <ActionForm action={rotateQr.bind(null, l.id)} submit="Make a new QR code" buttonClass={field.btnSmallDanger} className=""
              confirm="The printed code will stop working. Continue?" />
            <p className="mt-1 text-xs text-slate-500">Only if the code was shared or photographed outside the school.</p>
          </div>
        </Section>
      ))}
      <Section title="Add a location"><LocationForm /></Section>
    </div>
  );
}

function LocationForm({ loc }: { loc?: Location }) {
  return (
    <ActionForm action={saveLocation.bind(null, loc?.id ?? null)} submit={loc ? 'Save' : 'Add location'}>
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className={field.label}>Code</label>
          <input name="code" required defaultValue={loc?.code} maxLength={10} className={ui.input} placeholder="BVR" />
        </div>
        <div className="sm:col-span-3">
          <label className={field.label}>Name</label>
          <input name="name" required defaultValue={loc?.name} className={ui.input} placeholder="Brookside campus" />
        </div>
        <div className="sm:col-span-4">
          <label className={field.label}>School internet addresses (one per line)</label>
          <textarea name="allowed_cidrs" rows={3} defaultValue={loc?.allowed_cidrs.join('\n')} className={`${ui.input} font-mono`}
            placeholder={'203.0.113.10\n2001:db8:1234:5678::/64'} />
        </div>
        <div>
          <label className={field.label}>Latitude (optional)</label>
          <input name="lat" defaultValue={loc?.lat ?? ''} className={ui.input} />
        </div>
        <div>
          <label className={field.label}>Longitude (optional)</label>
          <input name="lng" defaultValue={loc?.lng ?? ''} className={ui.input} />
        </div>
        <div>
          <label className={field.label}>GPS radius (m)</label>
          <input name="radius_m" type="number" defaultValue={loc?.radius_m ?? 150} className={ui.input} />
        </div>
        {loc && (
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={loc.active} /> Active</label>
        )}
      </div>
      <p className="text-xs text-slate-500">With coordinates set, punches more than the radius away are flagged (never blocked).</p>
    </ActionForm>
  );
}
