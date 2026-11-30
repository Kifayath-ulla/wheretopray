\set ON_ERROR_STOP on
begin;

create table public.places (
  id text primary key,
  city text not null default 'Bengaluru',
  state text not null default 'Karnataka',
  country text not null default 'IN',
  type text not null default 'dargah',
  source text not null default 'wikidata',
  sources text[] not null default array['wikidata'],
  source_id text not null,
  status text not null default 'verified',
  updated_at timestamptz
);

insert into public.places (id, source_id) values
  ('wd-Q65403049', 'Q65403049'),
  ('wd-Q131320072', 'Q131320072'),
  ('wd-Q12345', 'Q12345');
insert into public.places (id, source_id, source, sources) values
  ('osm-example-dargah', 'Q99337445', 'osm', array['osm']),
  ('wd-Q65403104', 'Q65403104', 'wikidata', array['wikidata','osm']);
insert into public.places (id, source_id, city) values ('wd-Q99412631', 'Q99412631', 'Mysuru');

\ir ../supabase/migrations/0021_unpublish_wikidata_inscriptions.sql

do $$
begin
  if (select array_agg(id order by id) from public.places where status = 'pending')
       is distinct from array['wd-Q131320072', 'wd-Q65403049'] then
    raise exception 'Expected only the two reviewed, Wikidata-only Bengaluru inscriptions to be unpublished';
  end if;
  if (select count(*) from public.places where status = 'verified') <> 4 then
    raise exception 'Expected legitimate or out-of-scope dargahs to remain published';
  end if;
end;
$$;

\echo PASS reviewed inscriptions unpublished; legitimate, corroborated and out-of-scope dargahs retained
rollback;
