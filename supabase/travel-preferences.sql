-- Apply before enabling TRAVEL_PREFERENCES_ENABLED. Test on staging first.
create table if not exists public.travel_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  field text not null,
  value text not null,
  expires_at timestamptz not null,
  primary key (user_id, field),
  check (
    (field = 'diet' and value in ('vegetarian', 'vegan')) or
    (field = 'transit' and value in ('metro', 'walking', 'rail', 'taxi')) or
    (field = 'pace' and value in ('relaxed', 'balanced', 'packed')) or
    (field = 'budget' and value in ('low', 'medium', 'high'))
  )
);

alter table public.travel_preferences enable row level security;
revoke all on public.travel_preferences from public, anon, authenticated;

create or replace function public.tourmate_travel_preferences(
  p_action text, p_field text default null, p_value text default null
) returns table (field text, value text)
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := statement_timestamp();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_field is not null and p_field not in ('diet', 'transit', 'pace', 'budget') then
    raise exception 'Invalid preference field' using errcode = '22023';
  end if;
  delete from public.travel_preferences as tp where tp.user_id = v_user_id and tp.expires_at <= v_now;
  case p_action
    when 'save' then
      insert into public.travel_preferences (user_id, field, value, expires_at)
      values (v_user_id, p_field, p_value, v_now + interval '30 days')
      on conflict on constraint travel_preferences_pkey do update
      set value = excluded.value, expires_at = excluded.expires_at;
    when 'delete' then
      delete from public.travel_preferences as tp
      where tp.user_id = v_user_id and (p_field is null or tp.field = p_field);
    when 'read' then
      return query select tp.field, tp.value from public.travel_preferences as tp
      where tp.user_id = v_user_id and tp.expires_at > v_now
        and (p_field is null or tp.field = p_field);
    else
      raise exception 'Invalid preference action' using errcode = '22023';
  end case;
end;
$$;
revoke all on function public.tourmate_travel_preferences(text, text, text) from public, anon, authenticated;
grant execute on function public.tourmate_travel_preferences(text, text, text) to authenticated;
