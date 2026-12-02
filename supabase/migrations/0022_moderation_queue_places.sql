create or replace function public.admin_list_submissions_with_places(p_token text)
returns setof jsonb
language sql security definer set search_path = ''
as $$
  select to_jsonb(s) || jsonb_build_object('current_place', to_jsonb(p))
  from public.admin_list_submissions(p_token) s
  left join public.places p on p.id = s.place_id
  order by s.created_at desc;
$$;

revoke all on function public.admin_list_submissions_with_places(text) from public, anon, authenticated;
grant execute on function public.admin_list_submissions_with_places(text) to anon;
