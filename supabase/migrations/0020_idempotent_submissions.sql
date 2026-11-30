create or replace function public.server_submit(p_token text, p_ip_hash text, p_kind text, p_place_id text, p_payload jsonb, p_max integer, p_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid := coalesce(p_id, gen_random_uuid()); n int;
begin
  perform private.check_admin(p_token);
  if p_kind not in ('new_place','fix','timetable') then raise exception 'bad kind'; end if;
  if p_ip_hash is null or length(p_ip_hash) < 16 then raise exception 'bad ip hash'; end if;
  if p_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
    if exists (select 1 from public.submissions where id = v_id) then
      return v_id;
    end if;
  end if;
  delete from private.rate_events where at < now() - interval '1 day';
  select count(*) into n from private.rate_events where ip_hash = p_ip_hash and action = 'submit' and at > now() - interval '1 hour';
  if n >= least(greatest(p_max,1),50) then raise exception 'rate_limited' using errcode = 'P0429'; end if;
  insert into private.rate_events(ip_hash, action) values (p_ip_hash, 'submit');
  insert into public.submissions (id, kind, place_id, payload) values (v_id, p_kind, left(p_place_id,100), p_payload);
  return v_id;
end $$;
revoke all on function public.server_submit(text,text,text,text,jsonb,integer,uuid) from public, authenticated;
grant execute on function public.server_submit(text,text,text,text,jsonb,integer,uuid) to anon, service_role;

create or replace function public.server_submit(p_token text, p_ip_hash text, p_kind text, p_place_id text, p_payload jsonb, p_max integer default 5)
returns uuid language sql security definer set search_path to '' as $$
  select public.server_submit(p_token, p_ip_hash, p_kind, p_place_id, p_payload, p_max, null::uuid);
$$;
