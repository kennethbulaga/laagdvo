-- Hardens admin JWT hook (checks server-authoritative auth.users.email_confirmed_at
-- and non-anonymous session, never user_metadata) and bounds public.events text columns.

create or replace function private.hook_admin_access_token(event jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  claims jsonb;
  user_email text;
  user_id uuid;
  is_anon boolean;
begin
  claims := coalesce(event -> 'claims', '{}'::jsonb);
  user_email := lower(trim(coalesce(claims ->> 'email', '')));
  is_anon := coalesce((claims ->> 'is_anonymous')::boolean, false);

  begin
    user_id := nullif(event ->> 'user_id', '')::uuid;
  exception when invalid_text_representation then
    user_id := null;
  end;

  if not is_anon
    and user_id is not null
    and user_email <> ''
    and exists (
      select 1
      from auth.users u
      where u.id = user_id
        and u.email_confirmed_at is not null
        and lower(trim(u.email)) = user_email
    )
    and exists (
      select 1
      from private.allowed_admin_emails a
      where a.email = user_email
    )
  then
    claims := jsonb_set(
      claims,
      '{app_metadata}',
      coalesce(claims -> 'app_metadata', '{}'::jsonb) || '{"role":"admin"}'::jsonb,
      true
    );
  elsif claims ? 'app_metadata' then
    claims := jsonb_set(
      claims,
      '{app_metadata}',
      (claims -> 'app_metadata') - 'role',
      false
    );
  end if;

  return jsonb_set(event, '{claims}', claims, true);
end;
$$;

revoke execute on function private.hook_admin_access_token(jsonb)
  from public, anon, authenticated;
grant execute on function private.hook_admin_access_token(jsonb)
  to supabase_auth_admin;

-- Bound text column lengths at the DB layer (NOT VALID avoids full-table rewrite lock
-- while enforcing bounds on all new INSERTs and UPDATEs).
alter table public.events
  add constraint valid_text_lengths check (
    char_length(slug) between 1 and 160
    and char_length(title) between 1 and 160
    and (description is null or char_length(description) <= 1000)
    and char_length(venue_name) between 1 and 160
    and char_length(entry_fee) between 1 and 100
    and char_length(source_url) between 8 and 1000
    and (poster_url is null or char_length(poster_url) <= 1000)
  ) not valid;
