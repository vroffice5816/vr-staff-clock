-- VRMA Staff Clock, migration 2: "I'm coming back, I forgot to clock out".
-- record_punch gets one optional argument, p_forgot_out_at. When set (and a shift is open
-- today), the scan is recorded as an In, flagged forgot_out, and a Missing Out correction
-- request for that time goes to the manager. The day pays 0 until it's approved.
-- The preview also returns open_since (when the open shift started).

drop function public.record_punch(uuid, text, inet, text, text, text, double precision, double precision,
                                  double precision, text, text, boolean);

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
  p_commit        boolean,
  p_forgot_out_at time default null  -- "I'm coming back, I forgot to clock out": the time they left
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
  v_left   timestamptz;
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

  -- Came back after forgetting to clock out: record an In now (proven by this scan) and
  -- ask the manager to approve an Out at the time they say they left.
  if p_forgot_out_at is not null then
    if v_kind <> 'out' then
      return jsonb_build_object('status', 'changed', 'kind', v_kind);
    end if;
    v_left := public.local_ts(v_date, p_forgot_out_at);
    if v_left <= v_last.punched_at or v_left >= v_now then
      return jsonb_build_object('status', 'bad_time', 'kind', v_kind, 'open_since', v_last.punched_at);
    end if;
    v_kind := 'in';
    v_flags := array_append(v_flags, 'forgot_out');
  end if;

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
      'note_required', (p_mode = 'remote' and v_kind = 'out'),
      'open_since', case when v_kind = 'out' then v_last.punched_at end);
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

  if p_forgot_out_at is not null and not exists (
       select 1 from public.correction_requests
       where staff_id = st.id and work_date = v_date and type = 'missing_out' and status = 'pending') then
    insert into public.correction_requests (staff_id, work_date, type, requested_time, reason)
    values (st.id, v_date, 'missing_out', p_forgot_out_at,
            'Forgot to clock out. Scanned back in at ' || to_char(v_now at time zone s.timezone, 'FMHH12:MI AM')
            || coalesce('. Note: ' || nullif(trim(p_note), ''), ''));
  end if;

  return jsonb_build_object('status', 'ok', 'id', v_id, 'kind', v_kind, 'punched_at', v_now,
                            'location_name', loc.name, 'mode', p_mode, 'flags', to_jsonb(v_flags));
end $$;

revoke all on function public.record_punch from public, anon, authenticated;
grant execute on function public.record_punch to service_role;
