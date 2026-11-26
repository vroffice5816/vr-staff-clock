'use client';

import { ui } from '@/lib/ui';

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className={`${ui.btnPrimary} no-print mt-8`}>Print</button>
  );
}
