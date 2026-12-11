import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildPayrollWorkbook } from '@/lib/export';
import { leaveDates, leaveFields, leaveLabel, leaveOn, partDayHours } from '@/lib/leave';
import { fmtClock } from '@/lib/time';
import type { LeaveRequest, Period, Staff } from '@/lib/types';

const leave = (o: Partial<LeaveRequest>): LeaveRequest => ({
  id: 'l', staff_id: 'a', type: 'sick', start_date: '2026-10-29', end_date: '2026-10-29', part_day: false,
  from_time: null, to_time: null, reason: 'Fever', status: 'approved', created_by: 'a', created_at: '2026-10-29T12:00:00Z',
  reviewed_by: null, reviewed_at: null, review_note: null, ...o,
});

describe('leave helpers', () => {
  it('formats times of day', () => {
    expect(fmtClock('13:05:00')).toBe('1:05 PM');
    expect(fmtClock('00:30:00')).toBe('12:30 AM');
    expect(fmtClock('12:00')).toBe('12:00 PM');
  });

  it('finds the leave covering a day, preferring approved', () => {
    const all = [
      leave({ id: 'p', status: 'pending', start_date: '2026-10-28', end_date: '2026-10-30' }),
      leave({ id: 'x', status: 'approved' }),
      leave({ id: 'r', status: 'rejected', start_date: '2026-11-02', end_date: '2026-11-02' }),
    ];
    expect(leaveOn(all, 'a', '2026-10-29')?.id).toBe('x');
    expect(leaveOn(all, 'a', '2026-10-28')?.id).toBe('p');
    expect(leaveOn(all, 'a', '2026-11-02')).toBeUndefined(); // rejected doesn't count
    expect(leaveOn(all, 'b', '2026-10-29')).toBeUndefined();
  });

  it('labels and measures part days', () => {
    const part = leave({ type: 'personal', part_day: true, from_time: '13:00:00', to_time: '15:30:00' });
    expect(leaveLabel(part)).toBe('Personal, 1:00 PM – 3:30 PM');
    expect(partDayHours(part)).toBe(2.5);
    expect(leaveLabel(leave({}))).toBe('Sick');
    expect(partDayHours(leave({}))).toBeNull();
    expect(leaveDates(leave({ start_date: '2026-12-22', end_date: '2026-12-24' }))).toBe('Tue, Dec 22 – Thu, Dec 24');
  });

  it('reads the form: full days keep the range, part days use one day and the times', () => {
    const fd = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.set(k, v)); return f; };
    expect(leaveFields(fd({ type: 'vacation', length: 'full', start_date: '2026-12-22', end_date: '2026-12-24', reason: ' Trip ', from_time: '09:00' })))
      .toEqual({ p_type: 'vacation', p_start: '2026-12-22', p_end: '2026-12-24', p_part_day: false, p_from: null, p_to: null, p_reason: 'Trip' });
    expect(leaveFields(fd({ type: 'sick', length: 'part', start_date: '2026-12-22', end_date: '2026-12-30', from_time: '13:00', to_time: '15:00', reason: 'Doctor' })))
      .toEqual({ p_type: 'sick', p_start: '2026-12-22', p_end: '2026-12-22', p_part_day: true, p_from: '13:00', p_to: '15:00', p_reason: 'Doctor' });
  });
});

describe('payroll export with leave', () => {
  const period: Period = { id: 'p', label: 'Oct28-Nov27', start_date: '2026-10-28', end_date: '2026-11-27', locked_at: null };
  const anna: Staff = {
    id: 'a', auth_user_id: null, full_name: 'Anna', email: 'a@x.ca', home_location_id: null, role: 'staff',
    on_payroll: true, remote_allowed: false, active: true, export_order: 1,
  };

  it('marks leave days on the timesheet and lists each weekday on the Leave sheet', async () => {
    const buf = await buildPayrollWorkbook({
      period, staff: [anna], days: [], punches: [],
      // Fri Oct 30 – Mon Nov 2: the weekend in between is left out.
      leave: [leave({ type: 'vacation', start_date: '2026-10-30', end_date: '2026-11-02', created_by: 'office' })],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.getCell('C6').value).toBe('Vacation'); // Oct 30 (row 4 is Oct 28)
    expect(ws.getCell('C7').value).toBeNull(); // Saturday
    expect(ws.getCell('C3').value).toMatchObject({ formula: 'COUNT(C4:C34)' }); // text doesn't count as a clock-in

    const lv = wb.getWorksheet('Leave')!;
    expect(lv.rowCount).toBe(3); // header + Fri + Mon
    expect(lv.getCell('C2').value).toBe('Vacation');
    expect(lv.getCell('D2').value).toBe('Full day');
    expect(lv.getCell('H2').value).toBe('Approved');
    expect(lv.getCell('I2').value).toBe('Office');
    expect(lv.getCell('J2').value).toBe('Fever');
  });
});
