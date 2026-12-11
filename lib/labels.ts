import type { DayStatus } from './types';

export const DAY_STATUS: Record<DayStatus, { label: string; tone: string }> = {
  complete: { label: 'Complete', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  open: { label: 'Clocked in', tone: 'bg-sky-50 text-sky-800 ring-sky-200' },
  missing_out: { label: 'Missing Out', tone: 'bg-red-50 text-red-800 ring-red-200' },
  needs_review: { label: 'Needs review', tone: 'bg-amber-50 text-amber-900 ring-amber-200' },
  pending_request: { label: 'Request pending', tone: 'bg-violet-50 text-violet-800 ring-violet-200' },
};

export const FLAG_LABELS: Record<string, string> = {
  remote: 'Remote',
  manager_entry: 'Admin entry',
  correction: 'Correction',
  after_cutoff: 'After cutoff',
  over_12h: 'Over 12 h',
  gps_outside: 'GPS outside',
  holiday_or_weekend: 'Holiday/weekend',
  forgot_out: 'Forgot to clock out',
};

export const REQUEST_TYPES: Record<string, string> = {
  missing_in: 'Missing clock-in',
  missing_out: 'Missing clock-out',
  void: 'Remove a punch',
  other: 'Other',
};

/** Plain messages for rejected punches. */
export const REJECT_MESSAGES: Record<string, string> = {
  inactive: 'Your account is not active. Please contact the office.',
  device_unknown: 'This device isn’t registered to you. Go to Home and set up this device.',
  device_not_approved: 'This device is waiting for admin approval.',
  admin_no_punch: 'Admin accounts do not clock in or out.',
  bad_qr: 'This QR code isn’t valid. Scan the code posted at the school entrance.',
  not_on_school_network: 'You’re not on the school Wi-Fi. Connect to it and scan again.',
  remote_not_allowed: 'Remote clock-in isn’t turned on for your account.',
  bad_mode: 'Something went wrong. Please scan again.',
  period_locked: 'This payroll period is closed. Please contact the office.',
};

export const LEAVE_TYPES: Record<string, string> = {
  sick: 'Sick',
  vacation: 'Vacation',
  personal: 'Personal',
  other: 'Other leave',
};

export const REQUEST_STATUS_TONE: Record<string, string> = {
  pending: 'bg-violet-50 text-violet-800 ring-violet-200',
  approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rejected: 'bg-red-50 text-red-800 ring-red-200',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-200',
};

/** Grey for approved leave on My punches; violet while it's waiting for the admin. */
export const LEAVE_DAY_TONE = {
  approved: 'bg-slate-100 text-slate-700 ring-slate-300',
  pending: 'bg-violet-50 text-violet-800 ring-violet-200',
} as const;

/** Planned leave that must be asked for ahead of time (Settings → leave notice). */
export const NOTICE_LEAVE_TYPES = ['vacation', 'personal'];
