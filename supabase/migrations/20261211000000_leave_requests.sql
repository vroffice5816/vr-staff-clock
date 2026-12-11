-- VRMA Staff Clock, migration 4: leave requests and in-app notifications.
--
-- Leave is recorded, not paid: the app keeps the type, the days (or the part of a day) and the
-- reason, and the payroll export lists it. Whether it's paid is decided outside the app.
--
--   * Staff ask for leave (future days, or recent past days such as a sick day) and an admin
--     approves or rejects it. Admins can also record leave directly (someone phoned in sick).
--   * Every decision sends the staff member an in-app notification.
--   * Same security model as migration 1: only the server (service_role) can use these.

-- ---------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------
create table public.leave_requests (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff (id),
  type        text not null check (type in ('sick', 'vacation', 'personal', 'other')),
  start_date  date not null,
  end_date    date not null,
  part_day    boolean not null default false,
  from_time   time,
  to_time     time,
  reason      text not null check (length(trim(reason)) > 0),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_by  uuid not null references public.staff (id),
  created_at  timestamptz not null default now(),
  reviewed_by uuid references public.staff (id),
  reviewed_at timestamptz,
  review_note text,
  check (end_date >= start_date),
  check (end_date - start_date <= 92),
  -- Part of a day: one day with a from/to time. Full days: no times.
  check (
    (part_day and start_date = end_date and from_time is not null and to_time is not null and to_time > from_time)
    or (not part_day and from_time is null and to_time is null)
  )
);
create index leave_requests_staff_dates on public.leave_requests (staff_id, start_date, end_date);
create index leave_requests_pending on public.leave_requests (status) where status = 'pending';

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references public.staff (id),
  message    text not null,
  link       text,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_unread on public.notifications (staff_id, created_at desc) where read_at is null;

-- ---------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------
create function public.notify(p_staff uuid, p_message text, p_link text)
returns void language sql set search_path = '' as $$
  insert into public.notifications (staff_id, message, link) values (p_staff, p_message, p_link)
$$;

-- "Sick leave on Dec 10", "Vacation on Dec 22 – Dec 24", "Personal leave on Dec 10, 1:00 PM – 3:00 PM"
create function public.leave_summary(r public.leave_requests)
returns text language sql stable set search_path = '' as $$
  select case r.type when 'sick' then 'Sick leave' when 'vacation' then 'Vacation'
                     when 'personal' then 'Personal leave' else 'Leave' end
    || ' on ' || to_char(r.start_date, 'Mon FMDD')
    || case when r.end_date > r.start_date then ' – ' || to_char(r.end_date, 'Mon FMDD') else '' end
    || case when r.part_day
            then ', ' || to_char(r.from_time, 'FMHH12:MI AM') || ' – ' || to_char(r.to_time, 'FMHH12:MI AM')
            else '' end
$$;

-- Checks shared by staff requests and admin entries. Raises a plain message on any problem.
create function public.check_leave(
  p_staff uuid, p_type text, p_start date, p_end date, p_part_day boolean, p_from time, p_to time, p_reason text
) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where id = p_staff and active and role = 'staff') then
    raise exception 'Leave can only be recorded for active staff.';
  end if;
  if p_type not in ('sick', 'vacation', 'personal', 'other') then raise exception 'Choose the type of leave.'; end if;
  if p_start is null or p_end is null then raise exception 'Choose the days.'; end if;
  if p_end < p_start then raise exception 'The last day is before the first day.'; end if;
  if p_end - p_start > 92 then raise exception 'Leave can cover at most 3 months at a time.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason.'; end if;
  if p_part_day then
    if p_start <> p_end then raise exception 'Part of a day must be a single day.'; end if;
    if p_from is null or p_to is null then raise exception 'Give the from and to times.'; end if;
    if p_to <= p_from then raise exception 'The "to" time must be after the "from" time.'; end if;
  end if;
  if exists (select 1 from generate_series(p_start, p_end, interval '1 day') d where public.is_locked(d::date)) then
    raise exception 'Those days are in a closed payroll period. Ask the admin.';
  end if;
  if exists (select 1 from public.leave_requests
             where staff_id = p_staff and status in ('pending', 'approved')
               and start_date <= p_end and end_date >= p_start) then
    raise exception 'There is already leave asked for or approved on those days.';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------
-- Staff: ask for leave, cancel a pending request
-- ---------------------------------------------------------------------------------------
create function public.submit_leave(
  p_staff uuid, p_type text, p_start date, p_end date, p_part_day boolean, p_from time, p_to time, p_reason text
) returns uuid language plpgsql set search_path = '' as $$
declare
  s    public.settings;
  v_id uuid;
begin
  select * into s from public.settings where id;
  perform public.check_leave(p_staff, p_type, p_start, p_end, p_part_day, p_from, p_to, p_reason);
  if p_start < public.local_today() - s.request_window_days then
    raise exception 'Past days must be reported within % days. Ask the admin.', s.request_window_days;
  end if;
  if p_end > public.local_today() + 365 then raise exception 'Leave can be asked for up to a year ahead.'; end if;

  insert into public.leave_requests (staff_id, type, start_date, end_date, part_day, from_time, to_time, reason, created_by)
  values (p_staff, p_type, p_start, p_end, coalesce(p_part_day, false),
          case when p_part_day then p_from end, case when p_part_day then p_to end, left(trim(p_reason), 500), p_staff)
  returning id into v_id;
  return v_id;
end $$;

-- The staff member can cancel their own pending request. An admin can cancel a pending or
-- approved one (plans changed), unless its payroll period is closed.
create function public.cancel_leave(p_actor uuid, p_leave uuid)
returns void language plpgsql set search_path = '' as $$
declare
  r public.leave_requests;
begin
  select * into r from public.leave_requests where id = p_leave for update;
  if not found then raise exception 'Leave not found.'; end if;

  if r.staff_id = p_actor then
    if r.status <> 'pending' then raise exception 'Only a pending request can be cancelled. Ask the admin.'; end if;
  elsif public.can_manage(p_actor, r.staff_id) then
    if r.status not in ('pending', 'approved') then raise exception 'This leave was already handled.'; end if;
    if r.status = 'approved'
       and exists (select 1 from generate_series(r.start_date, r.end_date, interval '1 day') d where public.is_locked(d::date)) then
      raise exception 'That payroll period is locked. Unlock it first.';
    end if;
  else
    raise exception 'You can''t change this leave.' using errcode = '42501';
  end if;

  update public.leave_requests set status = 'cancelled' where id = r.id;
  perform public.log_audit(p_actor, 'leave_cancelled', 'leave_requests', r.id::text,
                           jsonb_build_object('status', r.status), jsonb_build_object('status', 'cancelled'));
  if r.staff_id <> p_actor then
    perform public.notify(r.staff_id, public.leave_summary(r) || ' was cancelled by the office.', '/leave');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------
-- Admin: approve / reject, or record leave directly
-- ---------------------------------------------------------------------------------------
create function public.decide_leave(p_actor uuid, p_leave uuid, p_approve boolean, p_note text)
returns void language plpgsql set search_path = '' as $$
declare
  r      public.leave_requests;
  v_note text := nullif(trim(p_note), '');
begin
  select * into r from public.leave_requests where id = p_leave for update;
  if not found then raise exception 'Leave not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request was already handled.'; end if;
  if not public.can_manage(p_actor, r.staff_id) then
    raise exception 'You can''t handle leave for this person.' using errcode = '42501';
  end if;
  if p_approve
     and exists (select 1 from generate_series(r.start_date, r.end_date, interval '1 day') d where public.is_locked(d::date)) then
    raise exception 'That payroll period is locked. Unlock it first.';
  end if;

  update public.leave_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = p_actor, reviewed_at = now(), review_note = left(v_note, 500)
  where id = r.id;

  perform public.log_audit(p_actor, case when p_approve then 'leave_approved' else 'leave_rejected' end,
                           'leave_requests', r.id::text, to_jsonb(r), jsonb_build_object('note', v_note));
  perform public.notify(r.staff_id,
    public.leave_summary(r) || case when p_approve then ' was approved.' else ' was not approved.' end
      || coalesce(' Note: ' || v_note, ''),
    '/leave');
end $$;

create function public.admin_add_leave(
  p_actor uuid, p_staff uuid, p_type text, p_start date, p_end date, p_part_day boolean, p_from time, p_to time, p_reason text
) returns uuid language plpgsql set search_path = '' as $$
declare
  r public.leave_requests;
begin
  if not public.can_manage(p_actor, p_staff) then
    raise exception 'You can''t record leave for this person.' using errcode = '42501';
  end if;
  perform public.check_leave(p_staff, p_type, p_start, p_end, p_part_day, p_from, p_to, p_reason);

  insert into public.leave_requests (staff_id, type, start_date, end_date, part_day, from_time, to_time, reason,
                                     status, created_by, reviewed_by, reviewed_at)
  values (p_staff, p_type, p_start, p_end, coalesce(p_part_day, false),
          case when p_part_day then p_from end, case when p_part_day then p_to end, left(trim(p_reason), 500),
          'approved', p_actor, p_actor, now())
  returning * into r;

  perform public.log_audit(p_actor, 'leave_added', 'leave_requests', r.id::text, null, to_jsonb(r));
  perform public.notify(p_staff, 'The office recorded ' || lower(left(public.leave_summary(r), 1))
                                 || substr(public.leave_summary(r), 2) || '.', '/leave');
  return r.id;
end $$;

-- ---------------------------------------------------------------------------------------
-- Permissions: only the server (service_role) may touch these.
-- ---------------------------------------------------------------------------------------
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['leave_requests', 'notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  foreach f in array array[
    'notify(uuid, text, text)',
    'leave_summary(public.leave_requests)',
    'check_leave(uuid, text, date, date, boolean, time, time, text)',
    'submit_leave(uuid, text, date, date, boolean, time, time, text)',
    'cancel_leave(uuid, uuid)',
    'decide_leave(uuid, uuid, boolean, text)',
    'admin_add_leave(uuid, uuid, text, date, date, boolean, time, time, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
