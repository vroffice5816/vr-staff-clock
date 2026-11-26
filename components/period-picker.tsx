'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Period } from '@/lib/types';
import { field } from '@/lib/ui';

export function PeriodPicker({ periods, value }: { periods: Period[]; value?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <select
      aria-label="Payroll period"
      className={`${field.select} w-auto`}
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(params.toString());
        p.set('period', e.target.value);
        router.push(`${path}?${p.toString()}`);
      }}
    >
      {periods.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label}
          {p.locked_at ? ' (locked)' : ''}
        </option>
      ))}
    </select>
  );
}
