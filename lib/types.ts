export type Role = 'staff' | 'admin';

export type Staff = {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  email: string;
  home_location_id: string | null;
  role: Role;
  on_payroll: boolean;
  remote_allowed: boolean;
  active: boolean;
  export_order: number;
};

export type Location = {
  id: string;
  code: string;
  name: string;
  allowed_cidrs: string[];
  qr_secret: string;
  lat: number | null;
  lng: number | null;
  radius_m: number;
  active: boolean;
};

export type Punch = {
  id: string;
  staff_id: string;
  kind: 'in' | 'out';
  punched_at: string;
  work_date: string;
  location_id: string | null;
  mode: 'onsite' | 'remote' | 'manager';
  source: string;
  ip: string | null;
  note: string | null;
  flags: string[];
  status: 'valid' | 'void';
  void_reason: string | null;
};

export type DayStatus = 'complete' | 'open' | 'missing_out' | 'needs_review' | 'pending_request';

export type DailyHours = {
  staff_id: string;
  work_date: string;
  location_id: string | null;
  pairs: number;
  first_in: string | null;
  last_out: string | null;
  any_first_in: string | null;
  step_out: string | null;
  back_in: string | null;
  has_remote: boolean;
  has_manager_entry: boolean;
  pending_request: boolean;
  flags: string[];
  day_status: DayStatus;
  gross_hours: number | null;
  break_hours: number;
  net_hours: number;
};

export type Period = {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  locked_at: string | null;
};

export type CorrectionRequest = {
  id: string;
  staff_id: string;
  work_date: string;
  type: 'missing_in' | 'missing_out' | 'void' | 'other';
  requested_time: string | null;
  target_punch_id: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
  review_note: string | null;
};

export type ActionState = { ok?: string; error?: string } | null;

export type LeaveType = 'sick' | 'vacation' | 'personal' | 'other';

export type LeaveRequest = {
  id: string;
  staff_id: string;
  type: LeaveType;
  start_date: string;
  end_date: string;
  part_day: boolean;
  from_time: string | null;
  to_time: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_by: string;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export type Notification = {
  id: string;
  staff_id: string;
  message: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
};
