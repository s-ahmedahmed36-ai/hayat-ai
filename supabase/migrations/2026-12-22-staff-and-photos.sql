-- HAYAT AI - staff accounts and photo storage.
-- Run once against the project. Idempotent.

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880;

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select using (bucket_id = 'report-photos');

drop policy if exists photos_insert on storage.objects;
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists photos_update on storage.objects;
create policy photos_update on storage.objects for update to authenticated
  using (bucket_id = 'report-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- staff accounts ----------
alter table profiles add column if not exists email text;
create index if not exists profiles_email_idx on profiles (lower(email));
-- A signed-in admin creates a colleague's account from inside the app. The
-- function runs as the definer, so it can write the auth tables the browser can
-- never touch, and it refuses anyone who is not an admin first.
create or replace function create_staff(
  p_email text, p_password text, p_full_name text, p_role app_role, p_crew uuid default null
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if current_role_name() not in ('org_admin','super_admin') then
    raise exception 'only an organisation admin can create staff accounts';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'that is not a valid email address';
  end if;
  if length(coalesce(p_password,'')) < 8 then
    raise exception 'the password must be at least 8 characters';
  end if;
  if p_role not in ('reviewer','field','org_admin','analyst') then
    raise exception 'that role cannot be created here';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'an account with that email already exists';
  end if;

  insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                          email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          v_email, crypt(p_password, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('full_name', coalesce(p_full_name, split_part(v_email,'@',1))),
          now(), now());

  insert into auth.identities (id, user_id, provider_id, identity_data, provider,
                               last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  update profiles set role = p_role,
                      full_name = coalesce(p_full_name, full_name),
                      email = v_email,
                      crew_id = p_crew
  where id = v_id;
  return v_id;
end $$;

revoke all on function create_staff(text, text, text, app_role, uuid) from public, anon;
grant execute on function create_staff(text, text, text, app_role, uuid) to authenticated;

create or replace function set_staff_crew(p_user uuid, p_crew uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if current_role_name() not in ('org_admin','super_admin') then
    raise exception 'only an organisation admin can move staff between crews';
  end if;
  update profiles set crew_id = p_crew where id = p_user;
end $$;
revoke all on function set_staff_crew(uuid, uuid) from public, anon;
grant execute on function set_staff_crew(uuid, uuid) to authenticated;

-- admins need to read the whole staff list and every crew, not just their own row
drop policy if exists profiles_staff_read on profiles;
create policy profiles_staff_read on profiles for select
  using (current_role_name() in ('org_admin','super_admin','reviewer'));

grant select on crews to authenticated;

-- keep the email on the profile so the admin screen can show who is who
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role, email)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          case when (select count(*) from public.profiles) = 0 then 'super_admin'::app_role else 'citizen'::app_role end,
          lower(new.email));
  return new;
end $$;
