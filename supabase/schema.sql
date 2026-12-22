-- HAYAT AI — Postgres schema for Supabase
--
-- Status: written, NOT applied. There is no Supabase project yet (sign-in is
-- waiting on the account owner). Treat this as the migration to run, and do not
-- claim roles or shared state work until every policy has been exercised with a
-- second account that must fail to do something.
--
-- Design notes
--  * Organisations and crews are tables, not strings. A city, a contractor and a
--    volunteer group are the same shape.
--  * report_events is append-only and written by a trigger, so history cannot be
--    forged by a client. No INSERT policy is granted on it to anyone.
--  * priority_score is computed in the database by the same five factors the app
--    explains in the UI, and stored so the queue can be indexed and sorted.
--  * Indexes match the queries the dashboards actually run (queue by status +
--    priority, map by bounding box, search by trigram, per-district counts).

create extension if not exists "pgcrypto";
create extension if not exists pg_trgm;
do $$ begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron unavailable here; the nightly rescore is skipped (see below)';
end $$;

-- ---------- enums ----------
do $$ begin create type app_role as enum ('citizen','reviewer','field','org_admin','super_admin','analyst');
exception when duplicate_object then null; end $$;
do $$ begin create type report_status as enum ('submitted','under_review','assigned','in_progress','resolved','rejected');
exception when duplicate_object then null; end $$;
do $$ begin create type report_category as enum ('road_damage','waste','water_leakage','lighting','accessibility');
exception when duplicate_object then null; end $$;
do $$ begin create type priority_level as enum ('low','medium','high','critical');
exception when duplicate_object then null; end $$;

-- ---------- reference ----------
create table if not exists organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  kind       text not null default 'municipality',   -- municipality | contractor | ngo
  created_at timestamptz not null default now()
);

create table if not exists districts (
  id               text primary key,
  name_en          text not null,
  name_ar          text not null,
  lat              double precision not null,
  lng              double precision not null,
  population_proxy integer not null default 8000,
  org_id           uuid references organizations(id)
);

create table if not exists crews (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id) on delete cascade,
  name       text not null,
  categories report_category[] not null default '{}',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists crews_org_idx on crews (org_id) where active;

create table if not exists profiles (
  id         uuid primary key references auth.users on delete cascade,
  full_name  text,
  role       app_role not null default 'citizen',
  org_id     uuid references organizations(id),
  crew_id    uuid references crews(id),
  created_at timestamptz not null default now()
);
create index if not exists profiles_org_idx on profiles (org_id);
create index if not exists profiles_crew_idx on profiles (crew_id);

-- ---------- reports ----------
create sequence if not exists report_seq start 1000;

create table if not exists reports (
  id              text primary key default ('HAY-' || nextval('report_seq')),
  category        report_category not null,
  description_ar  text,
  description_en  text,
  address         text,
  lat             double precision not null,
  lng             double precision not null,
  district_id     text references districts(id),
  status          report_status not null default 'submitted',
  ai_engine       text,
  ai_confidence   numeric(4,3),
  ai_predicted    report_category,
  ai_corrected    boolean not null default false,
  assigned_crew   uuid references crews(id),
  priority_score  integer,
  priority_level  priority_level,
  anonymous       boolean not null default true,
  is_demo         boolean not null default false,   -- seeded sample data, labelled in the UI
  confirmations   integer not null default 0,
  merged_into     text references reports(id),
  created_by      uuid references auth.users on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  deleted_at      timestamptz
);

create index if not exists reports_queue_idx   on reports (status, priority_score desc) where deleted_at is null and merged_into is null;
create index if not exists reports_district_idx on reports (district_id, created_at desc) where deleted_at is null;
create index if not exists reports_created_idx on reports (created_at desc) where deleted_at is null;
create index if not exists reports_crew_idx    on reports (assigned_crew) where assigned_crew is not null;
create index if not exists reports_bbox_idx    on reports (lat, lng);
create index if not exists reports_demo_idx    on reports (is_demo) where is_demo;
create index if not exists reports_search_idx  on reports using gin ((coalesce(description_en,'') || ' ' || coalesce(description_ar,'')) gin_trgm_ops);
create index if not exists reports_open_idx    on reports (created_at) where status in ('submitted','under_review','assigned','in_progress');

create table if not exists report_media (
  id          uuid primary key default gen_random_uuid(),
  report_id   text not null references reports(id) on delete cascade,
  storage_path text not null,
  mime_type   text not null,
  bytes       integer,
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists media_report_idx on report_media (report_id);

-- append-only audit. written by trigger only.
create table if not exists report_events (
  id         bigserial primary key,
  report_id  text not null references reports(id) on delete cascade,
  kind       text not null,                -- created | status | assignment | merge | media
  from_status report_status,
  to_status   report_status,
  note       text,
  actor      uuid,
  actor_name text,
  at         timestamptz not null default now()
);
create index if not exists events_report_idx on report_events (report_id, at desc);
create index if not exists events_at_idx on report_events (at desc);

create table if not exists report_votes (
  report_id  text not null references reports(id) on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

-- ---------- priority engine, in SQL ----------
-- Mirrors assets/js/priority.js so the queue can be sorted and indexed.
create or replace function compute_priority(
  p_category report_category,
  p_text text,
  p_lat double precision,
  p_lng double precision,
  p_confidence numeric,
  p_created timestamptz,
  p_resolved timestamptz
) returns integer
language plpgsql stable as $$
declare
  v_base numeric;
  v_sev numeric;
  v_density integer;
  v_impact numeric;
  v_age numeric;
  v_conf numeric;
  v_repeat numeric;
  v_score numeric;
begin
  v_base := case p_category
    when 'water_leakage' then 0.92 when 'road_damage' then 0.78
    when 'lighting' then 0.64 when 'waste' then 0.55 else 0.50 end;

  v_sev := v_base;
  if coalesce(p_text,'') ~* '(hazard|exposed|dangerous|accident|flood|خطير|مكشوف|غرق|حادث)' then v_sev := v_sev + 0.12; end if;
  if coalesce(p_text,'') ~* '(school|hospital|children|wheelchair|مدرسة|مستشفى|أطفال|كرسي)' then v_sev := v_sev + 0.08; end if;
  v_sev := least(1.0, v_sev);

  select population_proxy into v_density
  from districts
  order by ((lat - p_lat)^2 + (lng - p_lng)^2)
  limit 1;
  v_density := coalesce(v_density, 8000);
  v_impact := least(1.0, greatest(0.0, (log(greatest(v_density,2000)) - log(3000)) / (log(35000) - log(3000))));

  v_age := least(1.0, greatest(0.0, extract(epoch from (coalesce(p_resolved, now()) - p_created)) / 86400.0 / 30.0));

  select least(1.0, count(*)::numeric / 3.0) into v_repeat
  from reports r
  where r.id <> coalesce(current_setting('hayat.current_report', true), '')
    and r.category = p_category
    and r.merged_into is null
    and r.deleted_at is null
    and abs(r.lat - p_lat) < 0.0015 and abs(r.lng - p_lng) < 0.0015;

  v_conf := coalesce(p_confidence, 0.6);

  v_score := 100 * (0.32 * v_sev + 0.20 * v_impact + 0.20 * v_age + 0.14 * coalesce(v_repeat,0) + 0.14 * v_conf);
  return round(v_score)::integer;
end $$;

create or replace function report_priority_level(p_score integer) returns priority_level
language sql immutable as $$
  select case when p_score >= 78 then 'critical'::priority_level
              when p_score >= 64 then 'high'::priority_level
              when p_score >= 46 then 'medium'::priority_level
              else 'low'::priority_level end;
$$;

-- ---------- triggers ----------
create or replace function reports_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'resolved' and new.resolved_at is null then new.resolved_at := now(); end if;
  if new.status <> 'resolved' then new.resolved_at := null; end if;

  -- a citizen may only move their own report forward from submitted
  if tg_op = 'UPDATE'
     and current_role_name() = 'citizen'
     and (new.status <> old.status or new.assigned_crew is distinct from old.assigned_crew) then
    raise exception 'citizens cannot change status or assignment';
  end if;

  new.priority_score := compute_priority(
    new.category,
    coalesce(new.description_en,'') || ' ' || coalesce(new.description_ar,''),
    new.lat, new.lng, new.ai_confidence, new.created_at, new.resolved_at);
  new.priority_level := report_priority_level(new.priority_score);
  return new;
end $$;

drop trigger if exists reports_before_write on reports;
create trigger reports_before_write before insert or update on reports
  for each row execute function reports_before_write();

create or replace function reports_log_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into report_events (report_id, kind, to_status, actor, actor_name, note)
    values (new.id, 'created', new.status, auth.uid(), coalesce((select full_name from profiles where id = auth.uid()), 'citizen'), 'Report submitted.');
  else
    if new.status is distinct from old.status then
      insert into report_events (report_id, kind, from_status, to_status, actor, actor_name, note)
      values (new.id, 'status', old.status, new.status, auth.uid(),
              coalesce((select full_name from profiles where id = auth.uid()), 'system'), 'Status changed.');
    end if;
    if new.assigned_crew is distinct from old.assigned_crew then
      insert into report_events (report_id, kind, actor, actor_name, note)
      values (new.id, 'assignment', auth.uid(),
              coalesce((select full_name from profiles where id = auth.uid()), 'system'),
              'Assigned to crew ' || coalesce(new.assigned_crew::text, 'none'));
    end if;
  end if;
  return new;
end $$;

drop trigger if exists reports_log_event on reports;
create trigger reports_log_event after insert or update on reports
  for each row execute function reports_log_event();

create or replace function votes_sync_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update reports set confirmations = confirmations + 1 where id = new.report_id;
    return new;
  else
    update reports set confirmations = greatest(0, confirmations - 1) where id = old.report_id;
    return old;
  end if;
end $$;

drop trigger if exists votes_sync_count on report_votes;
create trigger votes_sync_count after insert or delete on report_votes
  for each row execute function votes_sync_count();

-- ---------- roles ----------
create or replace function current_role_name() returns app_role
language sql stable security definer set search_path = public as $$
  select coalesce((select role from profiles where id = auth.uid()), 'citizen'::app_role);
$$;

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select current_role_name() in ('reviewer','field','org_admin','super_admin');
$$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          case when (select count(*) from public.profiles) = 0 then 'super_admin'::app_role else 'citizen'::app_role end);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- row level security ----------
alter table organizations  enable row level security;
alter table districts      enable row level security;
alter table crews          enable row level security;
alter table profiles       enable row level security;
alter table reports        enable row level security;
alter table report_media   enable row level security;
alter table report_events  enable row level security;
alter table report_votes   enable row level security;

drop policy if exists districts_read on districts;
create policy districts_read on districts for select using (true);
drop policy if exists orgs_read on organizations;
create policy orgs_read on organizations for select using (true);
drop policy if exists crews_read on crews;
create policy crews_read on crews for select using (true);

drop policy if exists profiles_self_read on profiles;
create policy profiles_self_read on profiles for select using (id = auth.uid() or is_staff());
drop policy if exists profiles_self_update on profiles;
create policy profiles_self_update on profiles for update
  using (id = auth.uid()) with check (id = auth.uid() and role = current_role_name());
drop policy if exists profiles_admin_write on profiles;
create policy profiles_admin_write on profiles for update
  using (current_role_name() = 'super_admin') with check (current_role_name() = 'super_admin');

-- reports: public read of live reports; authenticated insert as yourself
drop policy if exists reports_read on reports;
create policy reports_read on reports for select using (deleted_at is null);

drop policy if exists reports_insert on reports;
create policy reports_insert on reports for insert
  with check (auth.uid() is not null and created_by = auth.uid() and status = 'submitted');

-- citizens: edit their own while still submitted (status/assignment frozen by trigger)
drop policy if exists reports_update_own on reports;
create policy reports_update_own on reports for update
  using (created_by = auth.uid() and status = 'submitted')
  with check (created_by = auth.uid());

-- staff: reviewers and admins triage anything; field crew only its own assigned work
drop policy if exists reports_update_staff on reports;
create policy reports_update_staff on reports for update
  using (
    current_role_name() in ('reviewer','org_admin','super_admin')
    or (current_role_name() = 'field' and assigned_crew is not null
        and assigned_crew = (select crew_id from profiles where id = auth.uid()))
  )
  with check (
    current_role_name() in ('reviewer','org_admin','super_admin')
    or (current_role_name() = 'field' and assigned_crew = (select crew_id from profiles where id = auth.uid()))
  );

-- no delete policy: reports are soft-deleted by an admin (deleted_at), never dropped

drop policy if exists media_read on report_media;
create policy media_read on report_media for select using (true);
drop policy if exists media_insert on report_media;
create policy media_insert on report_media for insert
  with check (auth.uid() = created_by and exists (select 1 from reports r where r.id = report_id and r.created_by = auth.uid()));

-- history: readable by all, writable by nobody (the trigger runs as definer)
drop policy if exists events_read on report_events;
create policy events_read on report_events for select using (true);

drop policy if exists votes_read on report_votes;
create policy votes_read on report_votes for select using (true);
drop policy if exists votes_own_insert on report_votes;
create policy votes_own_insert on report_votes for insert with check (auth.uid() = user_id);
drop policy if exists votes_own_delete on report_votes;
create policy votes_own_delete on report_votes for delete using (auth.uid() = user_id);

-- ---------- table privileges ----------
-- RLS decides which rows; grants decide whether the role may touch the table at
-- all. Both are needed: a policy without a grant still answers 401.
grant usage on schema public to anon, authenticated;

grant select on organizations, districts, crews, reports, report_media, report_events, report_votes
  to anon, authenticated;

grant select, insert, update on reports        to authenticated;
grant select, insert            on report_media to authenticated;
grant select, insert, delete    on report_votes to authenticated;
grant select, update            on profiles     to authenticated;

grant usage, select on sequence report_seq to authenticated;

grant execute on function current_role_name() to anon, authenticated;
grant execute on function is_staff() to authenticated;
grant execute on function report_priority_level(integer) to anon, authenticated;
grant execute on function compute_priority(report_category, text, double precision, double precision, numeric, timestamptz, timestamptz)
  to anon, authenticated;

-- ---------- storage ----------
-- insert into storage.buckets (id, name, public) values ('report-photos','report-photos', true);
-- policies on storage.objects:
--   select: bucket_id = 'report-photos'
--   insert: bucket_id = 'report-photos' and auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text
--   update/delete: owner only

-- ---------- analytics ----------
create or replace view report_weekly as
  select date_trunc('week', created_at) as week, count(*) as reports
  from reports where merged_into is null and deleted_at is null
  group by 1 order by 1;

create or replace view district_open_counts as
  select d.id, d.name_en, d.name_ar,
         count(*) filter (where r.status in ('submitted','under_review','assigned','in_progress')) as open,
         count(*) as total
  from districts d
  left join reports r on r.district_id = d.id and r.merged_into is null and r.deleted_at is null
  group by d.id, d.name_en, d.name_ar;

create or replace view crew_workload as
  select c.id, c.name, count(r.id) as open_reports,
         percentile_cont(0.5) within group (order by extract(epoch from (r.resolved_at - r.created_at))/3600) as median_hours_to_resolve
  from crews c
  left join reports r on r.assigned_crew = c.id and r.deleted_at is null
  group by c.id, c.name;

-- priority ages with the report, so refresh it nightly
do $$ begin
  perform cron.schedule('refresh-priorities', '15 2 * * *', $cron$
    update reports set updated_at = updated_at
    where status in ('submitted','under_review','assigned','in_progress') and deleted_at is null;
  $cron$);
exception when others then
  raise notice 'nightly priority rescore not scheduled (pg_cron unavailable)';
end $$;
