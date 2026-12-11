-- VRMA Staff Clock, migration 5: notice period for planned leave.
-- Vacation and personal leave must be asked for at least leave_notice_days ahead (default 14,
-- set in Admin → Settings). Sick and other leave can be reported any time, and an admin can
-- still record any leave directly (admin_add_leave is not limited).

alter table public.settings
  add column leave_notice_days int not null default 14 check (leave_notice_days between 0 and 90);

-- Same arguments as before, so the existing permissions carry over.
create or replace function public.submit_leave(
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
  if p_type in ('vacation', 'personal') and p_start < public.local_today() + s.leave_notice_days then
    raise exception 'Vacation and personal leave must be asked for at least % days ahead (from %). For anything sooner, talk to the admin.',
      s.leave_notice_days, to_char(public.local_today() + s.leave_notice_days, 'Mon FMDD');
  end if;

  insert into public.leave_requests (staff_id, type, start_date, end_date, part_day, from_time, to_time, reason, created_by)
  values (p_staff, p_type, p_start, p_end, coalesce(p_part_day, false),
          case when p_part_day then p_from end, case when p_part_day then p_to end, left(trim(p_reason), 500), p_staff)
  returning id into v_id;
  return v_id;
end $$;
