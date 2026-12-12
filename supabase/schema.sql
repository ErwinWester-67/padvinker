-- Padvinker: databaseschema voor één gezin (één Supabase-project = één gezin).
--
-- Gebruik:
--   1. Vervang hieronder bij "EIGENAAR" de tekst JOUW-EMAILADRES door het
--      e-mailadres waarmee de eigenaar (het hoofd van het gezin) inlogt.
--   2. Plak dit hele bestand in Supabase: SQL Editor -> New query -> Run.
--   3. Log daarna in Padvinker in met dat e-mailadres; je wordt eigenaar.
--
-- Het script mag vaker worden uitgevoerd; het overschrijft geen gegevens.
-- Er staat geen projectadres en geen sleutel in.

-- ---------------------------------------------------------------- tabellen

-- Wie bij het gezin hoort.
create table if not exists public.members (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  email     text not null,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now()
);

-- Uitgenodigde e-mailadressen (altijd in kleine letters).
create table if not exists public.invites (
  email      text primary key check (email = lower(email)),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- De hele lijst als één JSON-document, met een versienummer zodat twee
-- apparaten die tegelijk opslaan elkaars werk niet overschrijven.
create table if not exists public.list (
  id         int primary key default 1 check (id = 1),
  state      jsonb not null default '{}'::jsonb,
  version    bigint not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.list (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- hulpfuncties

create or replace function public.is_member() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid());
$$;

create or replace function public.is_owner() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role = 'owner');
$$;

-- Na het inloggen roept de app dit aan. Wie uitgenodigd is, wordt lid;
-- de eerste uitgenodigde in een leeg gezin wordt eigenaar.
-- Geeft terug: 'owner', 'member' of 'geen-toegang'.
create or replace function public.join_household() returns text
  language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  em   text := lower(auth.jwt() ->> 'email');
  r    text;
begin
  if uid is null then
    raise exception 'niet ingelogd';
  end if;
  select role into r from public.members where user_id = uid;
  if r is not null then
    return r;
  end if;
  if exists (select 1 from public.invites where email = em) then
    r := case when exists (select 1 from public.members) then 'member' else 'owner' end;
    insert into public.members (user_id, email, role) values (uid, em, r);
    delete from public.invites where email = em;
    return r;
  end if;
  return 'geen-toegang';
end;
$$;

-- Om het project wakker te houden (bijv. via cron-job.org): doet niets,
-- maar telt als activiteit. Mag zonder inloggen.
create or replace function public.ping() returns text
  language sql stable as $$ select 'ok'::text; $$;

-- Bij elke wijziging van de lijst: versie moet precies +1 zijn,
-- en tijd en wijziger worden door de database ingevuld.
create or replace function public.list_before_update() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.version <> old.version + 1 then
    raise exception 'versieconflict: verwacht %, kreeg %', old.version + 1, new.version
      using errcode = '40001';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists list_before_update on public.list;
create trigger list_before_update before update on public.list
  for each row execute function public.list_before_update();

-- ---------------------------------------------------------------- rechten

alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.list    enable row level security;

revoke all on public.members, public.invites, public.list from anon;

-- Nieuwe Supabase-projecten geven ingelogde gebruikers niet meer vanzelf
-- toegang tot nieuwe tabellen. Welke rijen iemand ziet, bepalen de regels
-- hieronder (Row Level Security).
grant select, update         on public.list    to authenticated;
grant select, delete         on public.members to authenticated;
grant select, insert, delete on public.invites to authenticated;

drop policy if exists "leden zien leden" on public.members;
create policy "leden zien leden" on public.members
  for select to authenticated using (public.is_member());

drop policy if exists "eigenaar verwijdert lid, lid vertrekt zelf" on public.members;
create policy "eigenaar verwijdert lid, lid vertrekt zelf" on public.members
  for delete to authenticated using (
    (public.is_owner() and user_id <> auth.uid())
    or (user_id = auth.uid() and role = 'member')
  );

drop policy if exists "eigenaar beheert uitnodigingen" on public.invites;
create policy "eigenaar beheert uitnodigingen" on public.invites
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "leden lezen de lijst" on public.list;
create policy "leden lezen de lijst" on public.list
  for select to authenticated using (public.is_member());

drop policy if exists "leden wijzigen de lijst" on public.list;
create policy "leden wijzigen de lijst" on public.list
  for update to authenticated using (public.is_member()) with check (public.is_member());

revoke execute on function public.is_member(), public.is_owner(), public.join_household() from public, anon;
grant  execute on function public.is_member(), public.is_owner(), public.join_household() to authenticated;
grant  execute on function public.ping() to anon, authenticated;

-- ---------------------------------------------------------------- live bijwerken

do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'list') then
    alter publication supabase_realtime add table public.list;
  end if;
end $$;

-- ---------------------------------------------------------------- foto's

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "padvinker fotos lezen" on storage.objects;
create policy "padvinker fotos lezen" on storage.objects
  for select to authenticated using (bucket_id = 'fotos' and public.is_member());

drop policy if exists "padvinker fotos toevoegen" on storage.objects;
create policy "padvinker fotos toevoegen" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.is_member());

drop policy if exists "padvinker fotos wijzigen" on storage.objects;
create policy "padvinker fotos wijzigen" on storage.objects
  for update to authenticated using (bucket_id = 'fotos' and public.is_member());

drop policy if exists "padvinker fotos verwijderen" on storage.objects;
create policy "padvinker fotos verwijderen" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.is_member());

-- ---------------------------------------------------------------- poortwachter

-- Alleen uitgenodigde e-mailadressen mogen een account aanmaken.
-- Aanzetten in het dashboard: Authentication -> Hooks -> Before User Created
-- -> Postgres -> public.hook_alleen_uitgenodigd.
create or replace function public.hook_alleen_uitgenodigd(event jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(event -> 'user' ->> 'email');
begin
  if exists (select 1 from public.invites where email = em)
     or exists (select 1 from public.members where email = em) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Dit e-mailadres is niet uitgenodigd voor deze Padvinker-lijst.'));
end;
$$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_alleen_uitgenodigd(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_alleen_uitgenodigd(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- gezinsleden zonder eigen wachtwoord (0.11)

-- Geheime wachtwoorden per gezinslid. Alleen de eigenaar ziet en beheert ze.
create table if not exists public.member_logins (
  email      text primary key check (email = lower(email)),
  secret     text not null,
  created_at timestamptz not null default now()
);
alter table public.member_logins enable row level security;
revoke all on public.member_logins from anon;
grant select, insert, update, delete on public.member_logins to authenticated;
drop policy if exists "eigenaar beheert logins" on public.member_logins;
create policy "eigenaar beheert logins" on public.member_logins
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Lid weghalen door de eigenaar: lidmaatschap, geheim wachtwoord en account.
-- Daarna kan diegene echt niet meer inloggen.
create or replace function public.remove_member(target uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  em text;
begin
  if not public.is_owner() then
    raise exception 'Alleen de eigenaar kan leden weghalen.';
  end if;
  if target = auth.uid() then
    raise exception 'De eigenaar kan zichzelf niet weghalen.';
  end if;
  select email into em from public.members where user_id = target;
  if em is null then
    raise exception 'Dit lid bestaat niet (meer).';
  end if;
  delete from public.member_logins where email = em;
  delete from public.members where user_id = target;
  delete from auth.users where id = target;
end;
$$;
revoke execute on function public.remove_member(uuid) from public, anon;
grant  execute on function public.remove_member(uuid) to authenticated;

-- ---------------------------------------------------------------- geheim wachtwoord per gezinslid (0.11.3)

-- Geeft het geheim voor dit e-mailadres (maakt er een als het er nog niet is,
-- of altijd een nieuw bij renew = true) en zet het als wachtwoord op het
-- account als dat al bestaat. Niet voor de eigenaar zelf.
create or replace function public.member_secret(em text, renew boolean default false) returns text
  language plpgsql security definer set search_path = '' as $$
declare
  e text := lower(trim(em));
  s text;
begin
  if not public.is_owner() then
    raise exception 'Alleen de eigenaar kan uitnodigingen sturen.';
  end if;
  if exists (select 1 from public.members where email = e and role = 'owner') then
    raise exception 'De eigenaar houdt een eigen wachtwoord.';
  end if;
  if not exists (select 1 from public.invites where email = e)
     and not exists (select 1 from public.members where email = e) then
    raise exception 'Dit e-mailadres is niet uitgenodigd.';
  end if;
  if not renew then
    select secret into s from public.member_logins where email = e;
  end if;
  if s is null then
    s := rtrim(translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'), '=');
    insert into public.member_logins (email, secret) values (e, s)
      on conflict (email) do update set secret = excluded.secret, created_at = now();
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(s, extensions.gen_salt('bf')), updated_at = now()
   where lower(email) = e;
  return s;
end;
$$;
revoke execute on function public.member_secret(text, boolean) from public, anon;
grant  execute on function public.member_secret(text, boolean) to authenticated;

-- ---------------------------------------------------------------- EIGENAAR

do $$
declare
  eigenaar text := lower('JOUW-EMAILADRES');   -- <-- hier je e-mailadres invullen
begin
  if eigenaar = lower('JOUW-EMAILADRES') or position('@' in eigenaar) = 0 then
    raise exception 'Vul bij EIGENAAR eerst je e-mailadres in (vervang JOUW-EMAILADRES).';
  end if;
  if not exists (select 1 from public.members) then
    insert into public.invites (email) values (eigenaar) on conflict (email) do nothing;
  end if;
end $$;
