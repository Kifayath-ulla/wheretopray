-- Apply the daily timing fields from approved submissions alongside Jumu'ah.
create or replace function public.admin_set_submission_status(p_token text, p_id uuid, p_status text)
returns public.submissions language plpgsql security definer set search_path = '' as $$
declare s public.submissions; pl jsonb; v_slug text; v_type text; v_lat float8; v_lng float8; v_access text; v_jamaat jsonb;
begin
  perform private.check_admin(p_token);
  if p_status not in ('pending','approved','rejected') then raise exception 'bad status'; end if;
  update public.submissions set status = p_status, reviewed_at = now() where id = p_id returning * into s;
  if s.id is null then return null; end if;
  if p_status = 'approved' then
    pl := s.payload;
    select jsonb_object_agg(prayer, lpad(btrim(value), 5, '0')) into v_jamaat
    from (values ('fajr'), ('zuhr'), ('asr'), ('maghrib'), ('isha')) as prayers(prayer)
    cross join lateral (select pl->>('jamaat_' || prayer)) as times(value)
    where btrim(value) ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$';

    if s.kind = 'new_place' then
      v_lat := nullif(pl->>'lat','')::float8; v_lng := nullif(pl->>'lng','')::float8;
      if coalesce(pl->>'name','') = '' or v_lat is null or v_lng is null then raise exception 'name, lat, lng required'; end if;
      v_slug := left(trim(both '-' from regexp_replace(lower(pl->>'name'), '[^a-z0-9]+', '-', 'g')), 60);
      if v_slug = '' then v_slug := 'place'; end if;
      if exists (select 1 from public.places where slug = v_slug) then v_slug := v_slug || '-' || left(s.id::text, 6); end if;
      v_type := case when pl->>'type' in ('mosque','dargah','idgah','musalla','prayer_room') then pl->>'type' else 'mosque' end;
      v_access := case
        when pl->>'access' in ('public','customers') then pl->>'access'
        when pl->>'access' in ('ask','private') and pl->>'authorized' = 'yes' then pl->>'access'
        else null end;
      insert into public.places (id, slug, name, type, lat, lng, address, area, women_section, wudu, parking, jumuah_time, iqama_times,
        access, access_notes, opening_hours,
        source, source_id, sources, source_ids, last_verified, status)
      values ('user-' || s.id, v_slug, left(pl->>'name',300), v_type, v_lat, v_lng, nullif(pl->>'address',''), nullif(pl->>'area',''),
        case when pl->>'women_section' = 'yes' then true end, case when pl->>'wudu' = 'yes' then true end,
        case when pl->>'parking' = 'yes' then true end, nullif(pl->>'jumuah_time',''), v_jamaat,
        v_access, nullif(left(pl->>'access_notes',600),''), nullif(left(pl->>'opening_hours',200),''),
        'user', s.id::text, array['user'], jsonb_build_object('user', jsonb_build_array(s.id::text)), now(), 'verified')
      on conflict (id) do update set status = 'verified', updated_at = now();
    elsif s.kind = 'fix' and s.place_id is not null then
      if pl->>'issue' = 'Permanently closed' then
        update public.places set status = 'closed', updated_at = now() where id = s.place_id;
      else
        update public.places set
          name = coalesce(nullif(pl->>'name',''), name), address = coalesce(nullif(pl->>'address',''), address),
          jumuah_time = coalesce(nullif(pl->>'jumuah_time',''), jumuah_time), phone = coalesce(nullif(pl->>'phone',''), phone),
          iqama_times = case
            when v_jamaat is null then iqama_times
            when v_jamaat ? 'zuhr' then (coalesce(iqama_times, '{}'::jsonb) - array['dhuhr', 'Zuhr']) || v_jamaat
            else coalesce(iqama_times, '{}'::jsonb) || v_jamaat
          end,
          website = coalesce(nullif(pl->>'website',''), website),
          lat = coalesce(nullif(pl->>'lat','')::float8, lat), lng = coalesce(nullif(pl->>'lng','')::float8, lng),
          last_verified = now(), updated_at = now()
        where id = s.place_id;
      end if;
    end if;
  end if;
  return s;
end $$;
