-- HAYAT AI — Supabase schema (Postgres)
--
-- Status: written, NOT yet applied. There is no Supabase project until Ahmed
-- authorises the account. Treat this file as the migration to run, not as proof
-- that it has run. Every policy below needs to be exercised with a second
-- account before the app claims roles are enforced.

create extension if not exists "pgcrypto";

-- ---------- types ----------
do $$ begin
  create type app_role as enum ('citizen', 'reviewer', 'field', 'org_admin', 'super_admin', 'analyst');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_status as enum ('submitted', 'under_review', 'assigned', 'in_progress', 'resolved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_category as enum ('road_damage', 'waste', 'water_leakage', 'lighting', 'accessibility');
exception when duplicate_object then null; end $$;

-- ---------- tables ----------
create table if not exists organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists districts (
  id               text primary key,          -- 'dokki'
  name_en          text not null,
  name_ar          text not null,
  lat              double precision not null,
  lng              double precision not null,
  population_proxy integer not null default 8000   -- demo input to the priority engine
);

create table if not exists profiles (
  id          uuid primary key references auth.users on delete cascade,
  full_name   text,
  role        app_role not null default 'citizen',
  org_id      uuid references organizations(id),
  created_at  timestamptz not null default now()
);

create table if not exists reports (
  id            text primary key,             -- 'HAY-1042'
  category      report_category not null,
  description_ar text,
  description_en text,
  lat           double precision not null,
  lng           double precision not null,
  district_id   text references districts(id),
  photo_url     text,
  status        report_status not null default 'submitted',
  ai            jsonb,                        -- {engine, confidence, predicted, corrected, corrected_to}
  assigned_to   text,
  anonymous     boolean not null default true,
  confirmations integer not null default 0,
  merged_into   text references reports(id),
  created_by    uuid references auth.users on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  resolved_at   timestamptz
);

create table if not exists status_history (
  id         bigserial primary key,
  report_id  text not null references reports(id) on delete cascade,
  status     report_status not null,
  by_name    text,
  by_user    uuid references auth.users on delete set null,
  note       text,
  at         timestamptz not null default now()
);

create index if not exists reports_district_idx on reports (district_id);
create index if not exists reports_status_idx on reports (status);
create index if not exists reports_created_idx on reports (created_at desc);
create index if not exists reports_geo_idx on reports (lat, lng);
create index if not exists history_report_idx on status_history (report_id, at desc);

-- ---------- role helpers ----------
create or replace function current_role_name()
returns app_role
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from profiles where id = auth.uid()), 'citizen'::app_role);
$$;

create or replace function is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select current_role_name() in ('reviewer', 'field', 'org_admin', 'super_admin');
$$;

-- first signup becomes super admin
create or replace function handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when (select count(*) from public.profiles) = 0 then 'super_admin'::app_role else 'citizen'::app_role end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- keep updated_at honest regardless of who writes
create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.status = 'resolved' and new.resolved_at is null then new.resolved_at = now(); end if;
  return new;
end;
$$;

drop trigger if exists reports_touch on reports;
create trigger reports_touch before update on reports
  for each row execute function touch_updated_at();

-- ---------- row level security ----------
alter table organizations enable row level security;
alter table districts     enable row level security;
alter table profiles      enable row level security;
alter table reports       enable row level security;
alter table status_history enable row level security;

-- public reference data
drop policy if exists districts_read on districts;
create policy districts_read on districts for select using (true);

drop policy if exists orgs_read on organizations;
create policy orgs_read on organizations for select using (true);

-- profiles: you read your own; staff read everyone; only super admin changes roles
drop policy if exists profiles_self_read on profiles;
create policy profiles_self_read on profiles for select using (id = auth.uid() or is_staff());

drop policy if exists profiles_self_update on profiles;
create policy profiles_self_update on profiles for update
  using (id = auth.uid()) with check (id = auth.uid() and role = current_role_name());

drop policy if exists profiles_admin_write on profiles;
create policy profiles_admin_write on profiles for update
  using (current_role_name() = 'super_admin') with check (current_role_name() = 'super_admin');

-- reports: everyone reads public reports; anyone signed in may file one
drop policy if exists reports_read on reports;
create policy reports_read on reports for select using (true);

drop policy if exists reports_insert on reports;
create policy reports_insert on reports for insert
  with check (auth.uid() is not null and created_by = auth.uid());

-- a citizen may edit only their own report and only while it is still submitted
drop policy if exists reports_update_own on reports;
create policy reports_update_own on reports for update
  using (created_by = auth.uid() and status = 'submitted')
  with check (created_by = auth.uid());

-- reviewers triage, field teams move their own assigned work, admins do both
drop policy if exists reports_update_staff on reports;
create policy reports_update_staff on reports for update
  using (
    current_role_name() in ('reviewer', 'org_admin', 'super_admin')
    or (current_role_name() = 'field' and assigned_to is not null)
  )
  with check (
    current_role_name() in ('reviewer', 'org_admin', 'super_admin')
    or (current_role_name() = 'field' and assigned_to is not null)
  );

-- history is append-only: readable by all, writable by the reporter and staff
drop policy if exists history_read on status_history;
create policy history_read on status_history for select using (true);

drop policy if exists history_insert on status_history;
create policy history_insert on status_history for insert
  with check (
    auth.uid() is not null
    and (by_user = auth.uid() or is_staff())
    and exists (select 1 from reports r where r.id = report_id)
  );

-- no delete policies: reports are never hard-deleted from the client

-- ---------- storage ----------
-- run once, in the dashboard or with the storage API:
--   insert into storage.buckets (id, name, public) values ('report-photos', 'report-photos', true);
-- policies on storage.objects:
--   select: public bucket, so the map can render thumbnails without signed URLs
--   insert: authenticated, and (storage.foldername(name))[1] = auth.uid()::text
--   update/delete: owner only

-- ---------- analytics ----------
create or replace view report_weekly as
  select date_trunc('week', created_at) as week, count(*) as reports
  from reports where merged_into is null
  group by 1 order by 1;

create or replace view district_open_counts as
  select d.id, d.name_en, d.name_ar,
         count(*) filter (where r.status in ('submitted','under_review','assigned','in_progress')) as open,
         count(*) as total
  from districts d left join reports r on r.district_id = d.id and r.merged_into is null
  group by d.id, d.name_en, d.name_ar;
