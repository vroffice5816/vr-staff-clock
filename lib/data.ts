import 'server-only';
import { db } from '@/lib/supabase/admin';
import { todayLocal } from '@/lib/time';
import type { CorrectionRequest, DailyHours, Location, Period, Punch } from '@/lib/types';

export async function getPeriods(): Promise<Period[]> {
  const { data } = await db().from('payroll_periods').select('*').order('start_date', { ascending: false });
  return (data ?? []) as Period[];
}

/** The period with this id, else the one containing today, else the latest. */
export async function pickPeriod(id?: string): Promise<{ period: Period | null; periods: Period[] }> {
  const periods = await getPeriods();
  const today = todayLocal();
  const period =
    (id && periods.find((p) => p.id === id)) ||
    periods.find((p) => p.start_date <= today && today <= p.end_date) ||
    periods[0] ||
    null;
  return { period, periods };
}

export async function getLocations(): Promise<Location[]> {
  const { data } = await db().from('locations').select('*').order('code');
  return (data ?? []) as Location[];
}

export async function dailyHours(staffIds: string[], start: string, end: string): Promise<DailyHours[]> {
  if (staffIds.length === 0) return [];
  const { data, error } = await db()
    .from('daily_hours')
    .select('*')
    .in('staff_id', staffIds)
    .gte('work_date', start)
    .lte('work_date', end)
    .order('work_date');
  if (error) throw new Error(error.message);
  return (data ?? []).map((d) => ({
    ...d,
    gross_hours: d.gross_hours === null ? null : Number(d.gross_hours),
    break_hours: Number(d.break_hours),
    net_hours: Number(d.net_hours),
  })) as DailyHours[];
}

export async function punchesFor(staffIds: string[], start: string, end: string, includeVoid = false): Promise<Punch[]> {
  if (staffIds.length === 0) return [];
  let q = db()
    .from('punches')
    .select('*')
    .in('staff_id', staffIds)
    .gte('work_date', start)
    .lte('work_date', end)
    .order('punched_at');
  if (!includeVoid) q = q.eq('status', 'valid');
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Punch[];
}

export async function requestsFor(staffIds: string[], status?: CorrectionRequest['status']): Promise<CorrectionRequest[]> {
  if (staffIds.length === 0) return [];
  let q = db().from('correction_requests').select('*').in('staff_id', staffIds).order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data } = await q.limit(200);
  return (data ?? []) as CorrectionRequest[];
}

export const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

export type Settings = {
  timezone: string;
  cutoff_time: string;
  cooldown_seconds: number;
  break_threshold_hours: number;
  break_minutes: number;
  request_window_days: number;
  max_devices: number;
  max_devices_remote: number;
};

export async function getSettings(): Promise<Settings> {
  const { data, error } = await db().from('settings').select('*').single();
  if (error) throw new Error(error.message);
  return { ...data, break_threshold_hours: Number(data.break_threshold_hours) } as Settings;
}

export type Holiday = { id: string; start_date: string; end_date: string; name: string; school_closed: boolean };

export async function getHolidays(start: string, end: string): Promise<Holiday[]> {
  const { data } = await db().from('holidays').select('*').lte('start_date', end).gte('end_date', start);
  return (data ?? []) as Holiday[];
}
