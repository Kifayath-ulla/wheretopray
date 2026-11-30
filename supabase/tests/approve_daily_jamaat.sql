begin;

insert into private.admin_secret (id, token_hash)
values (1, encode(extensions.digest('local-test-admin-token', 'sha256'), 'hex'))
on conflict (id) do update set token_hash = excluded.token_hash;

insert into public.places (id, slug, name, type, lat, lng, source, source_id, iqama_times, jumuah_time)
values ('jamaat-test-fixture', 'jamaat-test-fixture', 'Fixture Masjid', 'mosque', 12.97, 77.59,
        'osm', 'jamaat-test-fixture', '{"fajr":"05:30","dhuhr":"12:30","isha":"20:00"}', '13:00');

do $$
declare
  v_id uuid;
  v_times jsonb;
  v_jumuah text;
  v_token constant text := 'local-test-admin-token';
begin
  insert into public.submissions (kind, place_id, payload)
  values ('fix', 'jamaat-test-fixture', '{"issue":"Timings","jamaat_zuhr":"12:45","jamaat_asr":"16:30","jamaat_maghrib":"6:15","jamaat_fajr":"","jamaat_isha":"25:00","jumuah_time":"13:15"}')
  returning id into v_id;

  perform public.admin_set_submission_status(v_token, v_id, 'rejected');
  select iqama_times into v_times from public.places where id = 'jamaat-test-fixture';
  if v_times is distinct from '{"fajr":"05:30","dhuhr":"12:30","isha":"20:00"}'::jsonb then
    raise exception 'Rejecting a fix should leave iqama_times unchanged: %', v_times;
  end if;

  perform public.admin_set_submission_status(v_token, v_id, 'approved');
  select iqama_times, jumuah_time into v_times, v_jumuah from public.places where id = 'jamaat-test-fixture';
  if v_times is distinct from '{"fajr":"05:30","zuhr":"12:45","asr":"16:30","maghrib":"06:15","isha":"20:00"}'::jsonb then
    raise exception 'Approved fix did not merge daily jamaat times: %', v_times;
  end if;
  if v_jumuah is distinct from '13:15' then
    raise exception 'Approved fix did not update Jumuah: %', v_jumuah;
  end if;

  insert into public.submissions (kind, payload)
  values ('new_place', '{"name":"Jamaat test new place","lat":"12.97","lng":"77.59","jamaat_fajr":"05:45"}')
  returning id into v_id;
  perform public.admin_set_submission_status(v_token, v_id, 'approved');
  select iqama_times into v_times from public.places where id = 'user-' || v_id;
  if v_times is distinct from '{"fajr":"05:45"}'::jsonb then
    raise exception 'Approved new place did not save daily jamaat times: %', v_times;
  end if;
end $$;

rollback;
