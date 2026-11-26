-- VRMA Staff Clock: SAMPLE DATA for a test project. Do NOT run this on the real project.
-- Run after the migration. It creates two locations, 8 sample staff, payroll periods,
-- and punches from Oct 28 to yesterday, including the awkward cases:
--   * a Missing Out with a pending correction request (Priya)
--   * a remote day and a mixed on-site/remote day (Daniel, office staff)
--   * a clock-out after 6 PM (Marco)
--   * a day with a step-out, i.e. two In/Out pairs (Aisha)
--   * a manager entry (Sofia)
--   * a device waiting for approval (Ethan) and two rejected punch attempts
--
-- BEFORE RUNNING: change the admin email below to the email you will sign in with.

-- Locations. 127.0.0.1 and ::1 let you test on-site punches on your own computer
-- (npm run dev). Replace them with the schools' real public IPs on the real project.
insert into public.locations (code, name, allowed_cidrs, lat, lng) values
  ('BVR', 'BVR campus', '{127.0.0.1/32, ::1/128, 203.0.113.10/32}', null, null),
  ('CVR', 'CVR campus', '{198.51.100.20/32}', null, null);

insert into public.staff (full_name, email, role, home_location_id, remote_allowed, on_payroll, export_order)
select v.full_name, v.email, v.role, l.id, v.remote_allowed, v.on_payroll, v.export_order
from (values
  ('Office Admin',  'office@vedicroots.ca',     'admin',   'BVR', true,  true, 10),   -- << change to your email
  ('Meera Joshi',   'manager.bvr@example.com',  'manager', 'BVR', false, true, 20),
  ('Kavita Rao',    'manager.cvr@example.com',  'manager', 'CVR', false, true, 30),
  ('Priya Nair',    'priya@example.com',        'staff',   'BVR', false, true, 40),
  ('Daniel Moreau', 'daniel@example.com',       'staff',   'BVR', true,  true, 50),
  ('Aisha Khan',    'aisha@example.com',        'staff',   'CVR', false, true, 60),
  ('Marco Rossi',   'marco@example.com',        'staff',   'CVR', false, true, 70),
  ('Sofia Iyer',    'sofia@example.com',        'staff',   'BVR', false, true, 80),
  ('Ethan Wright',  'ethan@example.com',        'staff',   'CVR', false, false, 90)
) as v(full_name, email, role, loc, remote_allowed, on_payroll, export_order)
join public.locations l on l.code = v.loc;

insert into public.manager_locations (staff_id, location_id)
select s.id, s.home_location_id from public.staff s where s.role = 'manager';

-- Payroll periods (copied from the register) plus the next one.
insert into public.payroll_periods (label, start_date, end_date) values
  ('Aug29-Sep25', '2026-08-29', '2026-09-25'),
  ('Sep26-Oct27', '2026-09-26', '2026-10-27'),
  ('Oct28-Nov27', '2026-10-28', '2026-11-27'),
  ('Nov28-Dec27', '2026-11-28', '2026-12-27');

insert into public.holidays (start_date, end_date, name, school_closed) values
  ('2026-12-21', '2027-01-01', 'Winter Break (sample)', true);

-- Sample devices. These hashes don't match any real browser, so when you sign in for
-- real your device is registered fresh. Staff without a device row (the admin and both
-- managers) get their first device approved automatically.
insert into public.devices (staff_id, device_hash, label, status, approved_at, last_seen_at)
select id, 'seed-' || id, 'Sample phone', 'approved', now() - interval '30 days', now() - interval '1 day'
from public.staff where role = 'staff';
insert into public.devices (staff_id, device_hash, label, status)
select id, 'seed-new-' || id, 'New iPhone', 'pending' from public.staff where email = 'ethan@example.com';

-- Normal days: every weekday from Oct 28 to yesterday, a few absences.
do $$
declare
  st   record;
  d    date;
  v_in time;
  v_out time;
  h    int;
  dev  uuid;
begin
  for st in select s.id, s.email, s.home_location_id from public.staff s where s.role = 'staff' loop
    select id into dev from public.devices where staff_id = st.id and status = 'approved' limit 1;
    for d in select g::date from generate_series(date '2026-10-28', public.local_today() - 1, interval '1 day') g loop
      continue when extract(isodow from d) in (6, 7);
      h := abs(hashtext(st.email || d::text));
      continue when h % 17 = 0;                                   -- an absence now and then
      v_in  := time '07:30' + make_interval(mins => h % 85);
      v_out := time '15:45' + make_interval(mins => (h / 97) % 100);
      insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, device_id, ip, created_by)
      values (st.id, 'in',  public.local_ts(d, v_in),  d, st.home_location_id, 'onsite', 'qr', dev, '203.0.113.10', st.id),
             (st.id, 'out', public.local_ts(d, v_out), d, st.home_location_id, 'onsite', 'qr', dev, '203.0.113.10', st.id);
    end loop;
  end loop;
end $$;

-- Scenario days: replace the normal punches on a few recent weekdays.
do $$
declare
  d1 date;  -- most recent weekday before today
  d2 date;  -- the weekday before that
  d3 date;  -- the weekday before that
  bvr uuid := (select id from public.locations where code = 'BVR');
  cvr uuid := (select id from public.locations where code = 'CVR');
  mgr uuid := (select id from public.staff where email = 'manager.bvr@example.com');
  priya uuid := (select id from public.staff where email = 'priya@example.com');
  daniel uuid := (select id from public.staff where email = 'daniel@example.com');
  aisha uuid := (select id from public.staff where email = 'aisha@example.com');
  marco uuid := (select id from public.staff where email = 'marco@example.com');
  sofia uuid := (select id from public.staff where email = 'sofia@example.com');
begin
  select max(g::date) into d1 from generate_series(public.local_today() - 7, public.local_today() - 1, interval '1 day') g
  where extract(isodow from g) < 6;
  select max(g::date) into d2 from generate_series(d1 - 7, d1 - 1, interval '1 day') g where extract(isodow from g) < 6;
  select max(g::date) into d3 from generate_series(d2 - 7, d2 - 1, interval '1 day') g where extract(isodow from g) < 6;

  delete from public.punches p
  using (values (priya, d1), (daniel, d1), (daniel, d2), (aisha, d1), (marco, d3), (sofia, d2)) as x(staff_id, work_date)
  where p.staff_id = x.staff_id and p.work_date = x.work_date;

  -- Priya forgot to clock out on d1 and asked for a correction.
  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, created_by)
  values (priya, 'in', public.local_ts(d1, '08:12'), d1, bvr, 'onsite', 'qr', priya);
  insert into public.correction_requests (staff_id, work_date, type, requested_time, reason)
  values (priya, d1, 'missing_out', '16:20', 'Forgot to scan on the way out, left after pickup duty.');

  -- Daniel (office) worked from home on d2, and split d1 between school and home.
  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, note, flags, created_by) values
    (daniel, 'in',  public.local_ts(d2, '08:55'), d2, null, 'remote', 'button', null, '{remote}', daniel),
    (daniel, 'out', public.local_ts(d2, '16:40'), d2, null, 'remote', 'button', 'Payroll prep and enrolment emails', '{remote}', daniel),
    (daniel, 'in',  public.local_ts(d1, '08:30'), d1, bvr,  'onsite', 'qr',     null, '{}', daniel),
    (daniel, 'out', public.local_ts(d1, '12:00'), d1, bvr,  'onsite', 'qr',     null, '{}', daniel),
    (daniel, 'in',  public.local_ts(d1, '13:00'), d1, null, 'remote', 'button', null, '{remote}', daniel),
    (daniel, 'out', public.local_ts(d1, '17:05'), d1, null, 'remote', 'button', 'Website updates', '{remote}', daniel);

  -- Aisha stepped out for an appointment on d1.
  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, created_by) values
    (aisha, 'in',  public.local_ts(d1, '08:05'), d1, cvr, 'onsite', 'qr', aisha),
    (aisha, 'out', public.local_ts(d1, '11:30'), d1, cvr, 'onsite', 'qr', aisha),
    (aisha, 'in',  public.local_ts(d1, '12:45'), d1, cvr, 'onsite', 'qr', aisha),
    (aisha, 'out', public.local_ts(d1, '16:30'), d1, cvr, 'onsite', 'qr', aisha);

  -- Marco stayed late for a parent event on d3.
  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, flags, created_by) values
    (marco, 'in',  public.local_ts(d3, '09:10'), d3, cvr, 'onsite', 'qr', '{}', marco),
    (marco, 'out', public.local_ts(d3, '19:13'), d3, cvr, 'onsite', 'qr', '{after_cutoff}', marco);

  -- Sofia's phone died on d2; her manager added both punches.
  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, note, flags, created_by) values
    (sofia, 'in',  public.local_ts(d2, '08:00'), d2, bvr, 'manager', 'manager', 'Phone battery dead, confirmed arrival at front desk', '{manager_entry}', mgr),
    (sofia, 'out', public.local_ts(d2, '16:00'), d2, bvr, 'manager', 'manager', 'Phone battery dead', '{manager_entry}', mgr);

  -- Two rejected attempts (someone tried from outside the school).
  insert into public.punch_attempts (staff_id, at, ip, location_code, mode, reason) values
    (marco, public.local_ts(d1, '07:02'), '24.114.1.20', 'CVR', 'onsite', 'not_on_school_network'),
    (marco, public.local_ts(d1, '07:03'), '24.114.1.20', 'CVR', 'onsite', 'not_on_school_network');
end $$;
