import { NextResponse, type NextRequest } from 'next/server';
import { buildPayrollWorkbook } from '@/lib/export';
import { dailyHours, getPeriods, leaveFor, punchesFor } from '@/lib/data';
import { getStaff } from '@/lib/session';
import { db } from '@/lib/supabase/admin';
import type { Staff } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const me = await getStaff();
  if (!me || me.role !== 'admin') return new NextResponse('Forbidden', { status: 403 });

  const periodId = request.nextUrl.searchParams.get('period');
  const locationId = request.nextUrl.searchParams.get('location') || null;
  const period = (await getPeriods()).find((p) => p.id === periodId);
  if (!period) return new NextResponse('Unknown period', { status: 400 });

  let q = db().from('staff').select('*').eq('role', 'staff').eq('on_payroll', true).order('export_order').order('full_name');
  if (locationId) q = q.eq('home_location_id', locationId);
  const { data } = await q;
  const candidates = (data ?? []) as Staff[];
  const ids = candidates.map((s) => s.id);

  const [days, punches, leave] = await Promise.all([
    dailyHours(ids, period.start_date, period.end_date),
    punchesFor(ids, period.start_date, period.end_date),
    leaveFor(ids, { start: period.start_date, end: period.end_date, statuses: ['pending', 'approved'] }),
  ]);
  // Inactive people only appear if they worked or had leave in this period.
  const staff = candidates.filter(
    (s) => s.active || days.some((d) => d.staff_id === s.id) || leave.some((l) => l.staff_id === s.id),
  );

  const buf = await buildPayrollWorkbook({ period, staff, days, punches, leave });
  await db().from('audit_log').insert({
    actor_id: me.id, action: 'export', table_name: 'payroll_periods', record_id: period.id, after: { location: locationId },
  });

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Timesheet ${period.label}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
