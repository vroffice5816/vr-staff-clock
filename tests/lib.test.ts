import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildPayrollWorkbook } from '@/lib/export';
import { addDays, dateRange, excelTime, fmtTime, monthTabName, weekdayName } from '@/lib/time';
import { safeNext } from '@/lib/urls';
import type { DailyHours, Period, Punch, Staff } from '@/lib/types';

describe('time helpers (America/Toronto)', () => {
  it('formats times in the school time zone', () => {
    expect(fmtTime('2026-11-24T13:12:00Z')).toBe('8:12 AM'); // EST, UTC-5
    expect(fmtTime('2026-07-02T12:30:00Z')).toBe('8:30 AM'); // EDT, UTC-4
  });
  it('converts to Excel time fractions', () => {
    expect(excelTime('2026-11-24T18:00:00Z')).toBeCloseTo(13 / 24);
  });
  it('handles date ranges across month ends', () => {
    expect(dateRange('2026-10-30', '2026-11-02')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('names tabs and weekdays like the register', () => {
    expect(monthTabName('2026-11-27')).toBe('Nov26');
    expect(weekdayName('2026-11-24')).toBe('Tuesday');
  });
});

describe('safeNext', () => {
  it('only allows same-site paths', () => {
    expect(safeNext('/punch?loc=BVR')).toBe('/punch?loc=BVR');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext('/\\evil.com')).toBe('/');
    expect(safeNext(undefined)).toBe('/');
  });
});

describe('payroll export', () => {
  const period: Period = { id: 'p', label: 'Oct28-Nov27', start_date: '2026-10-28', end_date: '2026-11-27', locked_at: null };
  const person = (id: string, name: string): Staff => ({
    id, auth_user_id: null, full_name: name, email: `${id}@x.ca`, home_location_id: null, role: 'staff',
    on_payroll: true, remote_allowed: false, active: true, export_order: 1,
  });
  const day = (o: Partial<DailyHours>): DailyHours => ({
    staff_id: 'a', work_date: '2026-10-28', location_id: null, pairs: 1, first_in: null, last_out: null, any_first_in: null,
    step_out: null, back_in: null, has_remote: false, has_manager_entry: false, pending_request: false, flags: [],
    day_status: 'complete', gross_hours: null, break_hours: 0, net_hours: 0, ...o,
  });

  it('matches the monthly timesheet layout', async () => {
    const buf = await buildPayrollWorkbook({
      period,
      staff: [person('a', 'Anna'), person('b', 'Ben')],
      days: [
        day({ staff_id: 'a', first_in: '2026-10-28T12:30:00Z', last_out: '2026-10-28T21:00:00Z' /* 5:00 PM */, gross_hours: 8.5, break_hours: 0.5, net_hours: 8 }),
        day({ staff_id: 'b', work_date: '2026-10-29', day_status: 'missing_out', any_first_in: '2026-10-29T12:00:00Z' }),
      ],
      punches: [] as Punch[],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.name).toBe('Nov26');
    expect(ws.getCell('A1').value).toBe('Oct28-Nov27');
    expect(ws.getCell('C1').value).toBe('Anna');
    expect(ws.getCell('J1').value).toBe('Ben');
    expect([3, 4, 5, 6, 7, 8, 9].map((c) => ws.getCell(2, c).value)).toEqual(['Time In', 'Step Out', 'Back In', 'Time Out', 'Gross', 'Break', 'Net']);
    expect(ws.getCell('B4').value).toBe('Wednesday');
    // ExcelJS reads h:mm cells back as times on 1899-12-30. Oct 28 is EDT (UTC-4).
    expect((ws.getCell('C4').value as Date).toISOString()).toBe('1899-12-30T08:30:00.000Z');
    expect((ws.getCell('F4').value as Date).toISOString()).toBe('1899-12-30T17:00:00.000Z');
    expect(ws.getCell('I4').value).toBe(8);
    expect(ws.getCell('J5').value).toBeNull(); // Missing Out: blank, highlighted
    expect(wb.getWorksheet('Exceptions')!.getCell('C2').value).toBe('Missing Out');
  });
});
