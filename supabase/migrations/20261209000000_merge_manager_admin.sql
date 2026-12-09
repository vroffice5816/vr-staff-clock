-- VRMA Staff Clock, migration 3: merge manager into admin; admins manage entries only.

-- Convert any existing managers to admin and ensure admins are not on payroll/remote.
update public.staff
set role = 'admin',
    on_payroll = false,
    remote_allowed = false
where role in ('manager', 'admin');

delete from public.manager_locations;

alter table public.staff drop constraint if exists staff_role_check;
alter table public.staff add constraint staff_role_check check (role in ('staff', 'admin'));

-- Admins can manage all staff members (staff role only; admins don't clock in/out).
create or replace function public.can_manage(p_actor uuid, p_staff uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.staff a
    join public.staff s on s.id = p_staff
    where a.id = p_actor
      and a.active
      and a.role = 'admin'
      and s.role = 'staff'
  )
$$;
