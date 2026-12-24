-- LaagDVO admin Google OAuth email allowlist & Postgres Auth Hooks.
-- Lives in unexposed `private` schema so PostgREST/anon/authenticated never see it.
-- Enable both hooks in Supabase Dashboard -> Authentication -> Hooks:
--   1. Before User Created -> private.hook_restrict_admin_signup
--   2. Custom Access Token -> private.hook_admin_access_token

create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;

create table if not exists private.allowed_admin_emails (
  email text primary key check (email = lower(trim(email))),
  created_at timestamptz not null default now()
);

alter table private.allowed_admin_emails enable row level security;

revoke all on table private.allowed_admin_emails from public, anon, authenticated;
grant select on table private.allowed_admin_emails to supabase_auth_admin;

drop policy if exists "Auth admin can read allowed admin emails"
  on private.allowed_admin_emails;

create policy "Auth admin can read allowed admin emails"
  on private.allowed_admin_emails
  for select
  to supabase_auth_admin
  using (true);

-- Blocks non-allowlisted Gmail accounts before an auth.users row is created.
create or replace function private.hook_restrict_admin_signup(event jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  candidate_email text;
begin
  candidate_email := lower(trim(coalesce(event -> 'user' ->> 'email', '')));

  if exists (
    select 1
    from private.allowed_admin_emails
    where email = candidate_email
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error',
    jsonb_build_object(
      'http_code', 403,
      'message', 'This Google account is not authorized for LaagDVO admin access.'
    )
  );
end;
$$;

-- Injects app_metadata.role = 'admin' into the JWT for allowlisted emails,
-- and strips it if a moderator's email is later removed from the allowlist.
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
begin
  claims := coalesce(event -> 'claims', '{}'::jsonb);
  user_email := lower(trim(coalesce(claims ->> 'email', '')));

  if exists (
    select 1
    from private.allowed_admin_emails
    where email = user_email
  ) then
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

revoke execute on function private.hook_restrict_admin_signup(jsonb)
  from public, anon, authenticated;
grant execute on function private.hook_restrict_admin_signup(jsonb)
  to supabase_auth_admin;

revoke execute on function private.hook_admin_access_token(jsonb)
  from public, anon, authenticated;
grant execute on function private.hook_admin_access_token(jsonb)
  to supabase_auth_admin;
