import ExcelJS from 'exceljs';
import { FLAG_LABELS, DAY_STATUS } from './labels';
import { dateRange, excelTime, fmtTime, monthTabName, weekdayName } from './time';
import type { DailyHours, Period, Punch, Staff } from './types';

const BLOCK = ['Time In', 'Step Out', 'Back In', 'Time Out', 'Gross', 'Break', 'Net'] as const;
const YELLOW: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };

/** Excel serial date for a YYYY-MM-DD date. */
const excelDate = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000 + 25569;

/**
 * Builds the payroll workbook. Sheet 1 matches the monthly timesheet tabs (e.g. "Nov26"):
 * row 1 period label + a name over each 7-column block, row 2 the block headers, row 3
 * counts and totals, then one row per calendar day. Sheet 2 lists exceptions.
 */
export async function buildPayrollWorkbook(args: {
  period: Period;
  staff: Staff[];
  days: DailyHours[];
  punches: Punch[];
}): Promise<Buffer> {
  const { period, staff, days, punches } = args;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VRMA Staff Clock';
  const ws = wb.addWorksheet(monthTabName(period.end_date), { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });

  const dates = dateRange(period.start_date, period.end_date);
  const firstRow = 4;
  const lastRow = firstRow + dates.length - 1;
  const byKey = new Map(days.map((d) => [`${d.staff_id}|${d.work_date}`, d]));

  ws.getCell(1, 1).value = period.label;
  ws.getCell(3, 1).value = 'Date';
  ws.getCell(3, 2).value = 'Weekday';
  ws.getColumn(1).width = 9;
  ws.getColumn(2).width = 11;

  dates.forEach((d, i) => {
    const r = firstRow + i;
    const a = ws.getCell(r, 1);
    a.value = excelDate(d);
    a.numFmt = 'mmmd';
    ws.getCell(r, 2).value = weekdayName(d);
  });

  staff.forEach((s, si) => {
    const c0 = 3 + si * BLOCK.length;
    ws.getCell(1, c0).value = s.full_name;
    ws.getCell(1, c0).font = { bold: true };
    BLOCK.forEach((h, j) => {
      ws.getCell(2, c0 + j).value = h;
      ws.getColumn(c0 + j).width = 8.5;
    });
    const col = (j: number) => ws.getColumn(c0 + j).letter;
    ws.getCell(3, c0).value = { formula: `COUNT(${col(0)}${firstRow}:${col(0)}${lastRow})` };
    ws.getCell(3, c0 + 3).value = { formula: `COUNT(${col(3)}${firstRow}:${col(3)}${lastRow})` };
    ws.getCell(3, c0 + 4).value = { formula: `SUM(${col(4)}${firstRow}:${col(4)}${lastRow})` };
    ws.getCell(3, c0 + 6).value = { formula: `SUM(${col(6)}${firstRow}:${col(6)}${lastRow})` };
    [0, 3].forEach((j) => (ws.getCell(3, c0 + j).numFmt = '#,##0'));
    [4, 6].forEach((j) => (ws.getCell(3, c0 + j).numFmt = '#,##0.00'));

    dates.forEach((d, i) => {
      const r = firstRow + i;
      const day = byKey.get(`${s.id}|${d}`);
      if (!day) return;
      if (day.day_status !== 'complete') {
        for (let j = 0; j < BLOCK.length; j++) ws.getCell(r, c0 + j).fill = YELLOW;
        ws.getCell(r, c0).note = `${DAY_STATUS[day.day_status].label}: not paid until fixed`;
        return;
      }
      const t = (j: number, iso: string | null) => {
        if (!iso) return;
        const cell = ws.getCell(r, c0 + j);
        cell.value = excelTime(iso);
        cell.numFmt = 'h:mm';
      };
      t(0, day.first_in);
      t(1, day.step_out);
      t(2, day.back_in);
      t(3, day.last_out);
      const n = (j: number, v: number | null) => {
        if (v === null || (j === 5 && !v)) return;
        const cell = ws.getCell(r, c0 + j);
        cell.value = v;
        cell.numFmt = '#,##0.00';
      };
      n(4, day.gross_hours);
      n(5, day.break_hours);
      n(6, day.net_hours);
    });
  });

  for (const r of [1, 2, 3]) ws.getRow(r).font = { bold: true };

  // ---- Exceptions ----
  const ex = wb.addWorksheet('Exceptions', { views: [{ state: 'frozen', ySplit: 1 }] });
  ex.columns = [
    { header: 'Date', key: 'date', width: 12 },
    { header: 'Staff', key: 'staff', width: 24 },
    { header: 'Type', key: 'type', width: 18 },
    { header: 'Detail', key: 'detail', width: 80 },
  ];
  ex.getRow(1).font = { bold: true };
  const nameOf = new Map(staff.map((s) => [s.id, s.full_name]));
  const punchesOf = (sid: string, d: string) => punches.filter((p) => p.staff_id === sid && p.work_date === d);
  const describe = (ps: Punch[]) =>
    ps.map((p) => `${p.kind === 'in' ? 'In' : 'Out'} ${fmtTime(p.punched_at)}${p.mode === 'remote' ? ' (remote)' : ''}${p.note ? ` – ${p.note}` : ''}`).join('; ');

  const rows: { date: string; staff: string; type: string; detail: string }[] = [];
  for (const d of days) {
    const who = nameOf.get(d.staff_id);
    if (!who) continue;
    const ps = punchesOf(d.staff_id, d.work_date);
    if (d.day_status !== 'complete') {
      rows.push({ date: d.work_date, staff: who, type: DAY_STATUS[d.day_status].label, detail: `Not paid until fixed. Punches: ${describe(ps) || 'none'}` });
    }
    if (d.pairs > 2) rows.push({ date: d.work_date, staff: who, type: 'Several breaks', detail: `Gross counts every In/Out pair: ${describe(ps)}` });
    for (const f of d.flags) {
      const rel = ps.filter((p) => p.flags.includes(f));
      rows.push({ date: d.work_date, staff: who, type: FLAG_LABELS[f] ?? f, detail: describe(rel.length ? rel : ps) });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.staff.localeCompare(b.staff));
  for (const r of rows) {
    const row = ex.addRow({ ...r, date: excelDate(r.date) });
    row.getCell('date').numFmt = 'mmm d';
  }
  if (rows.length === 0) ex.addRow({ detail: 'Nothing unusual in this period.' });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
