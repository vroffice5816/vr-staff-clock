import { Flags, StatusBadge, td, th } from '@/components/ui';
import { sum } from '@/lib/data';
import { fmtDate, fmtTime } from '@/lib/time';
import type { DailyHours } from '@/lib/types';

/** One row per day worked: In, Step out, Back in, Out, Gross, Break, Net. */
export function HoursTable({ days, linkFor }: { days: DailyHours[]; linkFor?: (d: DailyHours) => string }) {
  if (days.length === 0) return <p className="text-sm text-slate-500">No punches in this period.</p>;
  const h = (n: number | null) => (n === null ? '' : n.toFixed(2));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px]">
        <thead className="border-b border-slate-200">
          <tr>
            <th className={th}>Date</th>
            <th className={th}>In</th>
            <th className={th}>Step out</th>
            <th className={th}>Back in</th>
            <th className={th}>Out</th>
            <th className={`${th} text-right`}>Gross</th>
            <th className={`${th} text-right`}>Break</th>
            <th className={`${th} text-right`}>Net</th>
            <th className={th}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {days.map((d) => (
            <tr key={d.work_date}>
              <td className={`${td} whitespace-nowrap font-medium`}>
                {linkFor ? <a className="hover:underline" href={linkFor(d)}>{fmtDate(d.work_date)}</a> : fmtDate(d.work_date)}
              </td>
              <td className={td}>{fmtTime(d.first_in ?? d.any_first_in)}</td>
              <td className={td}>{fmtTime(d.step_out)}</td>
              <td className={td}>{fmtTime(d.back_in)}</td>
              <td className={td}>{fmtTime(d.last_out)}</td>
              <td className={`${td} text-right tabular-nums`}>{h(d.gross_hours)}</td>
              <td className={`${td} text-right tabular-nums`}>{d.break_hours ? h(d.break_hours) : ''}</td>
              <td className={`${td} text-right font-semibold tabular-nums`}>{h(d.net_hours)}</td>
              <td className={td}>
                <div className="flex flex-wrap gap-1">
                  <StatusBadge status={d.day_status} />
                  <Flags flags={d.flags} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-200">
          <tr>
            <td className={`${td} font-semibold`} colSpan={5}>{days.length} days</td>
            <td className={`${td} text-right font-semibold tabular-nums`}>{h(sum(days.map((d) => d.gross_hours ?? 0)))}</td>
            <td className={td} />
            <td className={`${td} text-right font-bold tabular-nums`}>{h(sum(days.map((d) => d.net_hours)))}</td>
            <td className={td} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
