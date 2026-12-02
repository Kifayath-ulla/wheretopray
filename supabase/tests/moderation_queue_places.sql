begin;

insert into private.admin_secret (id, token_hash)
values (1, encode(extensions.digest('queue-test-token', 'sha256'), 'hex'))
on conflict (id) do update set token_hash = excluded.token_hash;

insert into public.places (id, slug, name, type, lat, lng, source, source_id, status)
values ('queue-test-place', 'queue-test-place', 'Queue Test Masjid', 'mosque', 12.97, 77.59, 'user', 'queue-test-place', 'pending');

insert into public.submissions (kind, place_id, payload, created_at)
values
  ('fix', 'queue-test-place', '{}', '2099-01-01T00:01:00Z'),
  ('fix', 'queue-test-missing', '{}', '2099-01-01T00:02:00Z');

set local role anon;

do $$
declare rows jsonb[];
begin
  if exists (select from public.places where id = 'queue-test-place') then
    raise exception 'Test place must not be publicly visible';
  end if;

  select array_agg(item) into rows
  from public.admin_list_submissions_with_places('queue-test-token') item;
  if rows[1] ->> 'place_id' is distinct from 'queue-test-missing'
     or rows[1] -> 'current_place' is distinct from 'null'::jsonb
     or rows[2] -> 'current_place' ->> 'id' is distinct from 'queue-test-place' then
    raise exception 'Moderation queue did not return sorted submissions with the expected current places';
  end if;

  begin
    perform public.admin_list_submissions_with_places('wrong-token');
    raise exception 'Unauthorized queue access was not rejected';
  exception when insufficient_privilege then
    null;
  end;
end $$;

rollback;
