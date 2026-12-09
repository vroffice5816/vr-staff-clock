-- VRMA Staff Clock, migration 1: tables, punch logic, hours view, permissions.
-- Run once on a new Supabase project (SQL Editor, or `supabase db push`).
--
-- Security model
--   * The browser never talks to the database. Every read and write goes through the
--     Next.js server, which verifies the signed-in user and calls the database with the
--     service-role key.
--   * anon / authenticated get NO access to any table or function in this schema, so a
--     stolen anon key or session token cannot read hours or create a punch.
--   * All writes that matter (punches, approvals, voids, devices) go through the functions
--     below, which re-check permissions and write the audit log.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------
-- Settings (exactly one row)
-- ---------------------------------------------------------------------------------------
create table public.settings (
  id                    boolean primary key default true check (id),
  timezone              text    not null default 'America/Toronto',
  cutoff_time           time    not null default '18:00',  -- open shifts become Missing Out after this
  cooldown_seconds      int     not null default 120 check (cooldown_seconds between 0 and 3600),
  break_threshold_hours numeric not null default 5.5,      -- matches today's timesheet: break if Gross >= 5.5 h
  break_minutes         int     not null default 30 check (break_minutes between 0 and 120),
  request_window_days   int     not null default 7 check (request_window_days between 1 and 60),
  max_devices           int     not null default 1 check (max_devices between 1 and 5),
  max_devices_remote    int     not null default 2 check (max_devices_remote between 1 and 5)
);
insert into public.settings default values;

-- ---------------------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------------------
create table public.locations (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[A-Z0-9]{2,10}$'),
  name          text not null,
  allowed_cidrs cidr[] not null default '{}',   -- school public IPv4 (/32) AND IPv6 prefix (/56 or /64)
  qr_secret     text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  lat           double precision,
  lng           double precision,
  radius_m      int not null default 150,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.staff (
  id               uuid primary key default gen_random_uuid(),
  auth_user_id     uuid unique references auth.users (id) on delete set null,
  full_name        text not null check (length(trim(full_name)) > 0),
  email            text not null unique check (email = lower(trim(email)) and email like '%@%'),
  home_location_id uuid references public.locations (id),
  role             text not null default 'staff' check (role in ('staff', 'manager', 'admin')),
  on_payroll       boolean not null default true,
  remote_allowed   boolean not null default false,
  active           boolean not null default true,
  export_order     int not null default 100,
  created_at       timestamptz not null default now()
);

create table public.manager_locations (
  staff_id    uuid not null references public.staff (id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  primary key (staff_id, location_id)
);

create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  staff_id     uuid not null references public.staff (id) on delete cascade,
  device_hash  text not null unique,   -- sha256 of the httpOnly device cookie; one device = one person
  label        text,
  user_agent   text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'revoked')),
  approved_by  uuid references public.staff (id),
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);
create index devices_staff_idx on public.devices (staff_id);

create table public.payroll_periods (
  id         uuid primary key default gen_random_uuid(),
  label      text not null unique,
  start_date date not null,
  end_date   date not null,
  locked_at  timestamptz,
  locked_by  uuid references public.staff (id),
  check (end_date >= start_date)
);

create table public.holidays (
  id            uuid primary key default gen_random_uuid(),
  start_date    date not null,
  end_date      date not null,
  name          text not null,
  school_closed boolean not null default true,
  check (end_date >= start_date)
);

create table public.punches (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff (id),
  kind        text not null check (kind in ('in', 'out')),
  punched_at  timestamptz not null default now(),
  work_date   date not null,
  location_id uuid references public.locations (id),
  mode        text not null check (mode in ('onsite', 'remote', 'manager')),
  source      text not null check (source in ('qr', 'button', 'manager', 'correction')),
  ip          inet,
  lat         double precision,
  lng         double precision,
  accuracy_m  double precision,
  device_id   uuid references public.devices (id),
  note        text,
  flags       text[] not null default '{}',
  status      text not null default 'valid' check (status in ('valid', 'void')),
  void_reason text,
  voided_by   uuid references public.staff (id),
  voided_at   timestamptz,
  created_by  uuid references public.staff (id),
  request_id  uuid,
  created_at  timestamptz not null default now()
);
create index punches_staff_day_idx on public.punches (staff_id, work_date, punched_at) where status = 'valid';
create index punches_day_idx on public.punches (work_date);

create table public.punch_attempts (
  id            bigint generated always as identity primary key,
  staff_id      uuid references public.staff (id),
  at            timestamptz not null default now(),
  ip            inet,
  device_hash   text,
  location_code text,
  mode          text,
  reason        text not null
);
create index punch_attempts_at_idx on public.punch_attempts (at desc);

create table public.correction_requests (
  id              uuid primary key default gen_random_uuid(),
  staff_id        uuid not null references public.staff (id),
  work_date       date not null,
  type            text not null check (type in ('missing_in', 'missing_out', 'void', 'other')),
  requested_time  time,
  target_punch_id uuid references public.punches (id),
  reason          text not null check (length(trim(reason)) > 0),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at      timestamptz not null default now(),
  reviewed_by     uuid references public.staff (id),
  reviewed_at     timestamptz,
  review_note     text
);
create index correction_requests_status_idx on public.correction_requests (status, work_date);
alter table public.punches
  add constraint punches_request_fk foreign key (request_id) references public.correction_requests (id);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.staff (id),
  action     text not null,
  table_name text,
  record_id  text,
  before     jsonb,
  after      jsonb,
  at         timestamptz not null default now()
);
create index audit_log_at_idx on public.audit_log (at desc);

-- ---------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------
create function public.app_timezone() returns text
language sql stable set search_path = '' as $$
  select timezone from public.settings where id
$$;

create function public.local_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone public.app_timezone())::date
$$;

-- A school-local date + time -> an exact instant (handles daylight saving).
create function public.local_ts(d date, t time) returns timestamptz
language sql stable set search_path = '' as $$
  select (d + t) at time zone public.app_timezone()
$$;

create function public.is_locked(d date) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.payroll_periods p
    where d between p.start_date and p.end_date and p.locked_at is not null
  )
$$;

create function public.log_audit(p_actor uuid, p_action text, p_table text, p_id text, p_before jsonb, p_after jsonb)
returns void language sql set search_path = '' as $$
  insert into public.audit_log (actor_id, action, table_name, record_id, before, after)
  values (p_actor, p_action, p_table, p_id, p_before, p_after)
$$;

-- Can p_actor (manager/admin) act on p_staff? Admins: everyone. Managers: people with the
-- 'staff' role whose home location they manage (not themselves, other managers or admins;
-- the admin handles those).
create function public.can_manage(p_actor uuid, p_staff uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.staff a
    where a.id = p_actor and a.active
      and (
        a.role = 'admin'
        or (a.role = 'manager' and exists (
              select 1 from public.manager_locations ml
              join public.staff s on s.home_location_id = ml.location_id
              where ml.staff_id = a.id and s.id = p_staff and s.role = 'staff'))
      )
  )
$$;

create function public.require_admin(p_actor uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where id = p_actor and active and role = 'admin') then
    raise exception 'Only an admin can do this.' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------
-- Sign-in: link an Auth user to their staff row (by verified email)
-- ---------------------------------------------------------------------------------------
create function public.link_staff(p_user uuid, p_email text) returns public.staff
language plpgsql set search_path = '' as $$
declare
  st public.staff;
begin
  select * into st from public.staff where auth_user_id = p_user;
  if found then return st; end if;

  update public.staff set auth_user_id = p_user
  where email = lower(trim(p_email)) and auth_user_id is null
  returning * into st;
  return st;  -- null when the email isn't a staff member (or is linked to another login)
end $$;

-- ---------------------------------------------------------------------------------------
-- Devices
-- ---------------------------------------------------------------------------------------
-- Called by the server when it sees a device cookie it hasn't registered yet.
-- A person's very first device is approved automatically (so launch day doesn't need
-- 30 approvals); every device after that waits for a manager.
create function public.register_device(p_staff uuid, p_hash text, p_label text, p_user_agent text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  d public.devices;
  v_first boolean;
begin
  select * into d from public.devices where device_hash = p_hash;
  if found then
    if d.staff_id <> p_staff then
      return jsonb_build_object('status', 'other_staff');
    end if;
    return jsonb_build_object('status', d.status, 'device_id', d.id);
  end if;

  v_first := not exists (select 1 from public.devices where staff_id = p_staff);
  insert into public.devices (staff_id, device_hash, label, user_agent, status, approved_at)
  values (p_staff, p_hash, left(p_label, 80), left(p_user_agent, 300),
          case when v_first then 'approved' else 'pending' end,
          case when v_first then now() end)
  returning * into d;

  perform public.log_audit(p_staff, case when v_first then 'device_auto_approved' else 'device_requested' end,
                           'devices', d.id::text, null, to_jsonb(d) - 'device_hash');
  return jsonb_build_object('status', d.status, 'device_id', d.id);
end $$;

-- Approve (and revoke the oldest devices over the limit) or revoke a device.
create function public.decide_device(p_actor uuid, p_device uuid, p_approve boolean)
returns void language plpgsql set search_path = '' as $$
declare
  d public.devices;
  v_limit int;
begin
  select * into d from public.devices where id = p_device for update;
  if not found then raise exception 'Device not found.'; end if;
  if not public.can_manage(p_actor, d.staff_id) then
    raise exception 'You can''t manage this person''s devices.' using errcode = '42501';
  end if;

  if p_approve then
    select case when s.remote_allowed then st.max_devices_remote else st.max_devices end
      into v_limit
    from public.staff s, public.settings st where s.id = d.staff_id and st.id;

    update public.devices set status = 'revoked'
    where id in (
      select id from public.devices
      where staff_id = d.staff_id and status = 'approved' and id <> d.id
      order by coalesce(last_seen_at, approved_at, created_at) desc
      offset greatest(v_limit - 1, 0)
    );
    update public.devices set status = 'approved', approved_by = p_actor, approved_at = now()
    where id = d.id;
  else
    update public.devices set status = 'revoked' where id = d.id;
  end if;

  perform public.log_audit(p_actor, case when p_approve then 'device_approved' else 'device_revoked' end,
                           'devices', d.id::text, jsonb_build_object('status', d.status), null);
end $$;

-- ---------------------------------------------------------------------------------------
-- Punching
-- ---------------------------------------------------------------------------------------
create function public.punch_reject(p_staff uuid, p_ip inet, p_hash text, p_loc text, p_mode text, p_reason text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  insert into public.punch_attempts (staff_id, ip, device_hash, location_code, mode, reason)
  values (p_staff, p_ip, p_hash, p_loc, p_mode, p_reason);
  return jsonb_build_object('status', 'rejected', 'reason', p_reason);
end $$;

-- The only way a normal punch is created. With p_commit = false it only previews
-- (returns what WOULD happen) so the app can show the confirm screen.
--
-- Returns jsonb with status:
--   rejected      (reason: inactive | device_unknown | device_not_approved | bad_qr |
--                  not_on_school_network | remote_not_allowed | bad_mode | period_locked)
--   ignored       (reason: duplicate) a second scan inside the cooldown
--   preview       kind, punched_at, location_name, mode, warning, note_required
--   changed       the In/Out decision changed since the preview: show the confirm again
--   note_required remote clock-out without a note
--   ok            kind, punched_at, location_name, flags
create function public.record_punch(
  p_staff         uuid,
  p_device_hash   text,
  p_ip            inet,
  p_mode          text,       -- 'onsite' | 'remote'
  p_location_code text,
  p_qr_key        text,
  p_lat           double precision,
  p_lng           double precision,
  p_accuracy      double precision,
  p_note          text,
  p_expected_kind text,
  p_commit        boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  s        public.settings;
  st       public.staff;
  dev      public.devices;
  loc      public.locations;
  v_last   public.punches;
  v_now    timestamptz := now();
  v_date   date;
  v_time   time;
  v_kind   text;
  v_flags  text[] := '{}';
  v_warn   text;
  v_first  timestamptz;
  v_dist   double precision;
  v_id     uuid;
begin
  select * into s from public.settings where id;
  v_date := (v_now at time zone s.timezone)::date;
  v_time := (v_now at time zone s.timezone)::time;

  -- Lock the staff row: two taps at the same moment are handled one after the other.
  select * into st from public.staff where id = p_staff for update;
  if not found or not st.active then
    return public.punch_reject(p_staff, p_ip, p_device_hash, p_location_code, p_mode, 'inactive');
  end if;

  select * into dev from public.devices where device_hash = p_device_hash;
  if not found or dev.staff_id <> st.id then
    return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'device_unknown');
  end if;
  if dev.status <> 'approved' then
    return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'device_not_approved');
  end if;

  if p_mode = 'onsite' then
    select * into loc from public.locations where code = upper(p_location_code) and active;
    if not found or p_qr_key is distinct from loc.qr_secret then
      return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'bad_qr');
    end if;
    if p_ip is null or not exists (select 1 from unnest(loc.allowed_cidrs) c where p_ip <<= c) then
      return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'not_on_school_network');
    end if;
  elsif p_mode = 'remote' then
    if not st.remote_allowed then
      return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'remote_not_allowed');
    end if;
  else
    return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'bad_mode');
  end if;

  if public.is_locked(v_date) then
    return public.punch_reject(st.id, p_ip, p_device_hash, p_location_code, p_mode, 'period_locked');
  end if;

  select * into v_last from public.punches
  where staff_id = st.id and status = 'valid'
  order by punched_at desc limit 1;

  if found and v_now - v_last.punched_at < make_interval(secs => s.cooldown_seconds) then
    return jsonb_build_object('status', 'ignored', 'reason', 'duplicate',
                              'kind', v_last.kind, 'punched_at', v_last.punched_at);
  end if;

  -- First punch of the day is In; with a shift open today, it's Out. An In left open on
  -- an earlier day does not count: that day is already Missing Out.
  v_kind := case when found and v_last.work_date = v_date and v_last.kind = 'in' then 'out' else 'in' end;

  if p_mode = 'remote' then v_flags := array_append(v_flags, 'remote'); end if;
  if extract(isodow from v_date) in (6, 7)
     or exists (select 1 from public.holidays h where v_date between h.start_date and h.end_date) then
    v_flags := array_append(v_flags, 'holiday_or_weekend');
  end if;

  if v_kind = 'out' then
    if v_now - v_last.punched_at < interval '15 minutes' then v_warn := 'short_shift'; end if;
    select min(punched_at) into v_first from public.punches
    where staff_id = st.id and work_date = v_date and status = 'valid' and kind = 'in';
    if v_now - v_first > interval '12 hours' then v_flags := array_append(v_flags, 'over_12h'); end if;
    if v_time > s.cutoff_time then v_flags := array_append(v_flags, 'after_cutoff'); end if;
  elsif v_time >= time '21:00' then
    v_warn := 'late_in';
  end if;

  -- GPS is evidence only: it can flag a punch, never block it.
  if p_mode = 'onsite' and p_lat is not null and p_lng is not null and loc.lat is not null and loc.lng is not null then
    v_dist := 2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat - loc.lat) / 2), 2)
      + cos(radians(loc.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - loc.lng) / 2), 2)));
    if v_dist > loc.radius_m + coalesce(p_accuracy, 0) then v_flags := array_append(v_flags, 'gps_outside'); end if;
  end if;

  if not p_commit then
    return jsonb_build_object(
      'status', 'preview', 'kind', v_kind, 'punched_at', v_now, 'mode', p_mode,
      'location_name', loc.name, 'warning', v_warn,
      'note_required', (p_mode = 'remote' and v_kind = 'out'));
  end if;

  if p_expected_kind is distinct from v_kind then
    return jsonb_build_object('status', 'changed', 'kind', v_kind);
  end if;
  if p_mode = 'remote' and v_kind = 'out' and coalesce(trim(p_note), '') = '' then
    return jsonb_build_object('status', 'note_required', 'kind', v_kind);
  end if;

  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source,
                              ip, lat, lng, accuracy_m, device_id, note, flags, created_by)
  values (st.id, v_kind, v_now, v_date, loc.id, p_mode,
          case when p_mode = 'onsite' then 'qr' else 'button' end,
          p_ip, p_lat, p_lng, p_accuracy, dev.id, nullif(left(trim(p_note), 500), ''), v_flags, st.id)
  returning id into v_id;

  update public.devices set last_seen_at = v_now where id = dev.id;

  return jsonb_build_object('status', 'ok', 'id', v_id, 'kind', v_kind, 'punched_at', v_now,
                            'location_name', loc.name, 'mode', p_mode, 'flags', to_jsonb(v_flags));
end $$;

-- A manager or admin adds a punch for someone (phone dead, Wi-Fi down, ...).
create function public.manager_add_punch(
  p_actor uuid, p_staff uuid, p_kind text, p_date date, p_time time, p_location uuid, p_reason text
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_at timestamptz := public.local_ts(p_date, p_time);
begin
  if not public.can_manage(p_actor, p_staff) then
    raise exception 'You can''t add punches for this person.' using errcode = '42501';
  end if;
  if p_kind not in ('in', 'out') then raise exception 'Kind must be in or out.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required.'; end if;
  if v_at > now() then raise exception 'That time is in the future.'; end if;
  if public.is_locked(p_date) then raise exception 'That payroll period is locked.'; end if;

  insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source, note, flags, created_by)
  values (p_staff, p_kind, v_at, p_date, p_location, 'manager', 'manager', trim(p_reason), '{manager_entry}', p_actor)
  returning id into v_id;

  perform public.log_audit(p_actor, 'punch_added', 'punches', v_id::text, null,
    jsonb_build_object('staff_id', p_staff, 'kind', p_kind, 'at', v_at, 'reason', p_reason));
  return v_id;
end $$;

create function public.void_punch(p_actor uuid, p_punch uuid, p_reason text)
returns void language plpgsql set search_path = '' as $$
declare
  p public.punches;
begin
  select * into p from public.punches where id = p_punch for update;
  if not found then raise exception 'Punch not found.'; end if;
  if not public.can_manage(p_actor, p.staff_id) then
    raise exception 'You can''t change this person''s punches.' using errcode = '42501';
  end if;
  if p.status = 'void' then return; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required.'; end if;
  if public.is_locked(p.work_date) then raise exception 'That payroll period is locked.'; end if;

  update public.punches set status = 'void', void_reason = trim(p_reason), voided_by = p_actor, voided_at = now()
  where id = p.id;
  perform public.log_audit(p_actor, 'punch_voided', 'punches', p.id::text,
    jsonb_build_object('status', 'valid'), jsonb_build_object('status', 'void', 'reason', p_reason));
end $$;

-- ---------------------------------------------------------------------------------------
-- Correction requests
-- ---------------------------------------------------------------------------------------
create function public.submit_request(
  p_staff uuid, p_type text, p_date date, p_time time, p_target uuid, p_reason text
) returns uuid language plpgsql set search_path = '' as $$
declare
  s    public.settings;
  v_id uuid;
begin
  select * into s from public.settings where id;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason.'; end if;
  if p_date > public.local_today() then raise exception 'That date is in the future.'; end if;
  if p_date < public.local_today() - s.request_window_days then
    raise exception 'Requests must be made within % days. Ask your manager.', s.request_window_days;
  end if;
  if public.is_locked(p_date) then raise exception 'That payroll period is already closed. Ask the admin.'; end if;
  if p_type in ('missing_in', 'missing_out') and p_time is null then raise exception 'Please give the time.'; end if;
  if p_type in ('missing_in', 'missing_out') and public.local_ts(p_date, p_time) > now() then
    raise exception 'That time is in the future.';
  end if;
  if p_type = 'void' and p_target is null then raise exception 'Choose the punch to remove.'; end if;
  if p_target is not null and not exists (
       select 1 from public.punches where id = p_target and staff_id = p_staff and work_date = p_date and status = 'valid') then
    raise exception 'That punch isn''t yours or isn''t on that day.';
  end if;
  if exists (select 1 from public.correction_requests
             where staff_id = p_staff and work_date = p_date and type = p_type and status = 'pending') then
    raise exception 'You already have a pending request like this for that day.';
  end if;

  insert into public.correction_requests (staff_id, work_date, type, requested_time, target_punch_id, reason)
  values (p_staff, p_date, p_type, p_time, p_target, trim(p_reason))
  returning id into v_id;
  return v_id;
end $$;

create function public.cancel_request(p_staff uuid, p_request uuid)
returns void language sql set search_path = '' as $$
  update public.correction_requests set status = 'cancelled'
  where id = p_request and staff_id = p_staff and status = 'pending'
$$;

create function public.decide_request(p_actor uuid, p_request uuid, p_approve boolean, p_note text)
returns void language plpgsql set search_path = '' as $$
declare
  r      public.correction_requests;
  t      public.punches;
  v_at   timestamptz;
  v_prev public.punches;
  v_loc  uuid;
  v_id   uuid;
begin
  select * into r from public.correction_requests where id = p_request for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request was already handled.'; end if;
  if not public.can_manage(p_actor, r.staff_id) then
    raise exception 'You can''t handle requests for this person.' using errcode = '42501';
  end if;
  if p_actor = r.staff_id and not exists (select 1 from public.staff where id = p_actor and role = 'admin') then
    raise exception 'You can''t approve your own request. The admin will handle it.' using errcode = '42501';
  end if;
  if p_approve and public.is_locked(r.work_date) then
    raise exception 'That payroll period is locked. Unlock it first.';
  end if;

  if p_approve then
    if r.target_punch_id is not null then
      select * into t from public.punches where id = r.target_punch_id;
    end if;

    if r.type in ('missing_in', 'missing_out') then
      v_at := public.local_ts(r.work_date, r.requested_time);
      select home_location_id into v_loc from public.staff where id = r.staff_id;

      if r.type = 'missing_out' then
        select * into v_prev from public.punches
        where staff_id = r.staff_id and work_date = r.work_date and status = 'valid' and punched_at < v_at
        order by punched_at desc limit 1;
        if not found or v_prev.kind <> 'in' then
          raise exception 'There is no open clock-in before % that day. Check the times.', r.requested_time;
        end if;
        v_loc := coalesce(v_prev.location_id, v_loc);
      else
        if t.id is not null then
          if t.kind <> 'in' then raise exception 'The punch to replace must be a clock-in.'; end if;
          perform public.void_punch(p_actor, t.id, 'Replaced by approved request');
          v_loc := coalesce(t.location_id, v_loc);
        end if;
      end if;

      insert into public.punches (staff_id, kind, punched_at, work_date, location_id, mode, source,
                                  note, flags, created_by, request_id)
      values (r.staff_id, case when r.type = 'missing_in' then 'in' else 'out' end, v_at, r.work_date, v_loc,
              'manager', 'correction', r.reason, '{correction}', p_actor, r.id)
      returning id into v_id;
    elsif r.type = 'void' then
      perform public.void_punch(p_actor, r.target_punch_id, 'Approved request: ' || r.reason);
    end if;
    -- 'other': approval records the decision; the manager makes any change by hand.
  end if;

  update public.correction_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = p_actor, reviewed_at = now(), review_note = nullif(trim(p_note), '')
  where id = r.id;

  perform public.log_audit(p_actor, case when p_approve then 'request_approved' else 'request_rejected' end,
                           'correction_requests', r.id::text, to_jsonb(r), jsonb_build_object('note', p_note));
end $$;

-- ---------------------------------------------------------------------------------------
-- Payroll periods
-- ---------------------------------------------------------------------------------------
create function public.set_period_lock(p_actor uuid, p_period uuid, p_lock boolean)
returns void language plpgsql set search_path = '' as $$
begin
  perform public.require_admin(p_actor);
  update public.payroll_periods
  set locked_at = case when p_lock then now() end, locked_by = case when p_lock then p_actor end
  where id = p_period;
  perform public.log_audit(p_actor, case when p_lock then 'period_locked' else 'period_unlocked' end,
                           'payroll_periods', p_period::text, null, null);
end $$;

-- ---------------------------------------------------------------------------------------
-- Daily hours (calculated from punches, never stored)
-- ---------------------------------------------------------------------------------------
-- Matches today's timesheet: Gross = time actually clocked in (gaps between pairs are not
-- paid), Break = 30 min when Gross >= 5.5 h, Net = Gross - Break. Days that aren't
-- complete pay 0 until they are fixed.
create view public.daily_hours as
with p as (
  select pu.*,
         lead(kind)       over w as next_kind,
         lead(punched_at) over w as next_at,
         lag(kind)        over w as prev_kind
  from public.punches pu
  where pu.status = 'valid'
  window w as (partition by staff_id, work_date order by punched_at)
),
d as (
  select staff_id, work_date,
    count(*) filter (where kind = 'in' and next_kind = 'out')                          as pairs,
    min(punched_at) filter (where kind = 'in' and next_kind = 'out')                   as first_in,
    max(next_at) filter (where kind = 'in' and next_kind = 'out')                      as last_out,
    coalesce(sum(next_at - punched_at) filter (where kind = 'in' and next_kind = 'out'), interval '0') as worked,
    (array_agg(next_at order by punched_at) filter (where kind = 'in' and next_kind = 'out'))[1]    as pair1_out,
    (array_agg(punched_at order by punched_at) filter (where kind = 'in' and next_kind = 'out'))[2] as pair2_in,
    min(punched_at) filter (where kind = 'in')                                         as any_first_in,
    bool_or(kind = 'in' and next_kind is null)                                         as trailing_in,
    bool_or((kind = 'in' and next_kind = 'in') or (kind = 'out' and (prev_kind is null or prev_kind = 'out'))) as unpaired,
    bool_or(mode = 'remote')                                                           as has_remote,
    bool_or(mode = 'manager')                                                          as has_manager_entry,
    (array_agg(location_id order by punched_at) filter (where location_id is not null))[1] as location_id
  from p
  group by staff_id, work_date
),
x as (
  select d.*,
    round((extract(epoch from d.worked) / 3600)::numeric, 2) as gross_hours,
    exists (select 1 from public.correction_requests r
            where r.staff_id = d.staff_id and r.work_date = d.work_date and r.status = 'pending') as pending_request,
    coalesce((select array_agg(distinct f order by f)
              from public.punches q, unnest(q.flags) f
              where q.staff_id = d.staff_id and q.work_date = d.work_date and q.status = 'valid'), '{}') as flags,
    case
      when d.unpaired then 'needs_review'
      when d.trailing_in and (d.work_date < public.local_today()
             or (now() at time zone s.timezone)::time > s.cutoff_time) then 'missing_out'
      when d.trailing_in then 'open'
      else 'complete'
    end as base_status,
    s.break_threshold_hours, s.break_minutes
  from d, public.settings s
  where s.id
)
select
  staff_id, work_date, location_id, pairs, first_in, last_out, any_first_in,
  case when pairs > 1 then pair1_out end as step_out,
  case when pairs > 1 then pair2_in end  as back_in,
  has_remote, has_manager_entry, pending_request, flags,
  case when base_status = 'complete' and pending_request then 'pending_request' else base_status end as day_status,
  case when base_status = 'complete' then gross_hours end as gross_hours,
  case when base_status = 'complete' and gross_hours >= break_threshold_hours
       then round(break_minutes / 60.0, 2) else 0 end as break_hours,
  case when base_status = 'complete' and not pending_request
       then gross_hours - case when gross_hours >= break_threshold_hours then round(break_minutes / 60.0, 2) else 0 end
       else 0 end as net_hours
from x;

-- ---------------------------------------------------------------------------------------
-- Permissions: only the server (service_role) may touch Staff Clock objects.
-- Scoped explicitly so sharing `public` with other school apps won't revoke their access.
-- ---------------------------------------------------------------------------------------
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['settings','locations','staff','manager_locations','devices','payroll_periods',
                           'holidays','punches','punch_attempts','correction_requests','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  foreach t in array array['settings','locations','staff','manager_locations','devices','payroll_periods',
                           'holidays','punches','punch_attempts','correction_requests','audit_log','daily_hours'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  foreach t in array array['punch_attempts_id_seq','audit_log_id_seq'] loop
    execute format('revoke all on sequence public.%I from public, anon, authenticated', t);
    execute format('grant all on sequence public.%I to service_role', t);
  end loop;

  foreach f in array array[
    'app_timezone()',
    'local_today()',
    'local_ts(date, time)',
    'is_locked(date)',
    'log_audit(uuid, text, text, text, jsonb, jsonb)',
    'can_manage(uuid, uuid)',
    'require_admin(uuid)',
    'link_staff(uuid, text)',
    'register_device(uuid, text, text, text)',
    'decide_device(uuid, uuid, boolean)',
    'punch_reject(uuid, inet, text, text, text, text)',
    'record_punch(uuid, text, inet, text, text, text, double precision, double precision, double precision, text, text, boolean)',
    'manager_add_punch(uuid, uuid, text, date, time, uuid, text)',
    'void_punch(uuid, uuid, text)',
    'submit_request(uuid, text, date, time, uuid, text)',
    'cancel_request(uuid, uuid)',
    'decide_request(uuid, uuid, boolean, text)',
    'set_period_lock(uuid, uuid, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
