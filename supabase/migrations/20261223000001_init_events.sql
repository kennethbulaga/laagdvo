-- LaagDVO initial schema: events table, enums, constraints, indexes, RLS, and posters Storage bucket.
-- Follows Supabase Postgres best practices: identity PK, SECURITY INVOKER trigger, cached auth.jwt()
-- via app_metadata, explicit TO clauses, no direct anon INSERTs on events or storage.objects.

create type public.event_status as enum ('pending', 'published', 'rejected');

create type public.event_category as enum (
  'market',
  'food',
  'music',
  'sports',
  'festival',
  'community'
);

create type public.event_area as enum (
  'downtown-poblacion',
  'coastal-road',
  'matina-talomo',
  'bajada-lanang',
  'buhangin-cabantian',
  'toril-mintal',
  'samal'
);

create table public.events (
  id bigint generated always as identity primary key,
  slug text unique not null,
  title text not null,
  description text,
  category public.event_category not null,
  area public.event_area not null,
  venue_name text not null,
  lat double precision,
  lng double precision,
  start_at timestamptz not null,
  end_at timestamptz not null,
  is_recurring boolean not null default false,
  recurrence_days smallint[],
  entry_fee text not null default 'Free',
  poster_url text,
  source_url text not null,
  is_davao boolean not null default true,
  status public.event_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_date_range check (end_at >= start_at),
  constraint valid_source_url check (source_url ~ '^https://'),
  constraint valid_poster_url check (
    poster_url is null or poster_url ~ '^https://'
  ),
  constraint valid_davao_coords check (
    (lat is null and lng is null)
    or (lat between 6.95 and 7.40 and lng between 125.25 and 125.85)
  ),
  constraint valid_recurrence check (
    (not is_recurring and recurrence_days is null)
    or (
      is_recurring
      and recurrence_days is not null
      and cardinality(recurrence_days) > 0
      and recurrence_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    )
  )
);

-- Keep updated_at current on UPDATE (SECURITY INVOKER, pinned search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_events_updated_at
  before update on public.events
  for each row
  execute function public.set_updated_at();

-- Partial indexes matching actual public, admin, and Edge Function queries
create index idx_events_published_dates
  on public.events (end_at, start_at)
  where status = 'published';

create index idx_events_published_sort
  on public.events (is_recurring, start_at)
  where status = 'published';

create index idx_events_active_source_url
  on public.events (source_url)
  where status in ('pending', 'published');

-- Explicit Data API grants (revoke default public-schema privileges first for least privilege)
revoke all on public.events from anon, authenticated;
grant select on public.events to anon;
grant select, insert, update, delete on public.events to authenticated;

-- Row-Level Security (RLS)
alter table public.events enable row level security;

create policy "Public can read active published events"
  on public.events
  for select
  to anon
  using (
    status = 'published'
    and (end_at >= now() or is_recurring = true)
  );

-- Single SELECT policy for authenticated avoids multiple_permissive_policies advisor warning
create policy "Authenticated can read published or admin all events"
  on public.events
  for select
  to authenticated
  using (
    (status = 'published' and (end_at >= now() or is_recurring = true))
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can insert events"
  on public.events
  for insert
  to authenticated
  with check (
    ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can update events"
  on public.events
  for update
  to authenticated
  using (
    ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can delete events"
  on public.events
  for delete
  to authenticated
  using (
    ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

-- Storage: public-read posters bucket (2 MB max, WebP/JPEG/PNG only; writes via Edge Function or admin)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'posters',
  'posters',
  true,
  2097152,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public bucket serves direct /object/public/posters/* URLs without a SELECT policy.
-- Keep storage.objects SELECT admin-only so anon cannot list() pending event posters,
-- while still enabling admin upsert (INSERT + SELECT + UPDATE) and reject cleanup (DELETE).
create policy "Admin can view event posters"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'posters'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can upload event posters"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'posters'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can update event posters"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'posters'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    bucket_id = 'posters'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "Admin can delete event posters"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'posters'
    and ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );
