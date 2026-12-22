-- Padvinker update 2.0: meerdere gezinnen in één Supabase-project.
--
-- Wat dit doet:
--   * Nieuwe tabel "households" (gezinnen). Elk lid, elke uitnodiging,
--     elk geheim wachtwoord en elke lijst hoort voortaan bij één gezin.
--   * De database zelf (Row Level Security) zorgt dat je alleen de gegevens
--     van je eigen gezin ziet. Ook foto's: die komen per gezin in een map.
--   * Alle bestaande gegevens worden één gezin ("Ons gezin"). Je lijst blijft
--     rij id = 1, zodat oudere app-versies tijdens de overgang blijven werken.
--   * Beheerfuncties (nieuw gezin, gezin verwijderen, gebruik) alleen voor
--     de beheerder van de Padvinker-opslag.
--
-- Gebruik:
--   * Padvinker-opslag (het gedeelde project): vul onderaan bij BEHEERDER het
--     e-mailadres en de naam van de beheerder in.
--   * Eigen opslag (één gezin, eigen project): laat BEHEERDER zoals het is.
--   Plak dan dit hele bestand in Supabase: SQL Editor -> New query -> Run.
--
-- Het script mag vaker worden uitgevoerd; het overschrijft geen gegevens.
-- Er staat geen projectadres en geen sleutel in.

-- ---------------------------------------------------------------- gezinnen

-- Eén rij per gezin. De naam kan het gezinshoofd in de app wijzigen.
create table if not exists public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default 'Ons gezin' check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

-- Beheerders van de Padvinker-opslag (in een eigen project: leeg).
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null
);

-- Eén rij met gegevens over deze opslag: gedeeld (Padvinker-opslag) of niet,
-- en de naam van de beheerder voor de uitleg "Wie kan dit zien?".
create table if not exists public.opslag (
  id        int primary key default 1 check (id = 1),
  gedeeld   boolean not null default false,
  beheerder text
);

-- Kolommen erbij (nog zonder verplichting; die komt na het vullen).
alter table public.members       add column if not exists household_id uuid references public.households (id) on delete cascade;
alter table public.invites       add column if not exists household_id uuid references public.households (id) on delete cascade;
alter table public.invites       add column if not exists role text not null default 'member';
alter table public.invites       add column if not exists code text;   -- geheime code voor de koppellink
alter table public.member_logins add column if not exists household_id uuid references public.households (id) on delete cascade;
alter table public.list          add column if not exists household_id uuid references public.households (id) on delete cascade;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'invites_role_check') then
    alter table public.invites add constraint invites_role_check check (role in ('owner', 'member'));
  end if;
end $$;

-- Bestaande gegevens -> één gezin.
do $$
declare
  hh uuid;
begin
  if exists (select 1 from public.list where household_id is null)
     or exists (select 1 from public.members where household_id is null)
     or exists (select 1 from public.invites where household_id is null)
     or exists (select 1 from public.member_logins where household_id is null) then
    select household_id into hh from public.list where id = 1 and household_id is not null;
    if hh is null then
      insert into public.households (name) values ('Ons gezin') returning id into hh;
    end if;
    -- De lijst heeft een bewaker (list_before_update): bij elke wijziging moet
    -- het versienummer precies 1 omhoog. Daarom hier ook version + 1; de
    -- apparaten halen de lijst daarna één keer opnieuw op.
    update public.list          set household_id = hh, version = version + 1 where household_id is null;
    update public.members       set household_id = hh where household_id is null;
    update public.invites       set household_id = hh where household_id is null;
    update public.member_logins set household_id = hh where household_id is null;
  end if;
end $$;

alter table public.members       alter column household_id set not null;
alter table public.invites       alter column household_id set not null;
alter table public.member_logins alter column household_id set not null;
alter table public.list          alter column household_id set not null;
create unique index if not exists list_household_uq on public.list (household_id);

-- De lijst mocht alleen id = 1 hebben; nu krijgt elk gezin een eigen rij.
-- Rij 1 blijft van het bestaande gezin (oudere app-versies vragen id = 1).
alter table public.list drop constraint if exists list_id_check;
do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'list'
                   and column_name = 'id' and is_identity = 'YES') then
    alter table public.list alter column id drop default;
    alter table public.list alter column id add generated by default as identity (start with 2);
  end if;
end $$;

-- ---------------------------------------------------------------- hulpfuncties

-- Het gezin van wie nu is ingelogd (of null).
create or replace function public.my_household() returns uuid
  language sql stable security definer set search_path = '' as $$
  select household_id from public.members where user_id = auth.uid();
$$;

-- Is wie nu is ingelogd beheerder van deze opslag?
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Het gezin dat rij 1 van de lijst heeft: alleen dat gezin kan de foto's
-- zien die nog van vóór deze update in de hoofdmap van de bucket staan.
create or replace function public.legacy_household() returns uuid
  language sql stable security definer set search_path = '' as $$
  select household_id from public.list where id = 1;
$$;

-- Een uitnodiging zonder gezin hoort bij het gezin van wie uitnodigt
-- (oudere app-versies sturen geen gezin mee).
alter table public.invites       alter column household_id set default public.my_household();
alter table public.member_logins alter column household_id set default public.my_household();

-- Na het inloggen roept de app dit aan. Wie uitgenodigd is, wordt lid van
-- het gezin van de uitnodiging, met de rol uit de uitnodiging.
-- Geeft terug: 'owner', 'member' of 'geen-toegang' (zoals vóór 2.0).
create or replace function public.join_household() returns text
  language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  em   text := lower(auth.jwt() ->> 'email');
  r    text;
  inv  record;
begin
  if uid is null then
    raise exception 'niet ingelogd';
  end if;
  select role into r from public.members where user_id = uid;
  if r is not null then
    return r;
  end if;
  select household_id, role into inv from public.invites where email = em;
  if found then
    -- Eerste lid van een leeg gezin wordt altijd eigenaar.
    r := case when inv.role = 'owner'
                or not exists (select 1 from public.members where household_id = inv.household_id)
              then 'owner' else 'member' end;
    insert into public.members (user_id, email, role, household_id) values (uid, em, r, inv.household_id);
    delete from public.invites where email = em;
    insert into public.list (household_id) values (inv.household_id) on conflict (household_id) do nothing;
    return r;
  end if;
  return 'geen-toegang';
end;
$$;

-- Alles wat de app na het inloggen moet weten, in één keer. Wordt nog geen
-- lid gemaakt, dan gebeurt dat hier (via join_household).
-- Geeft bijv. {"role":"owner","household":"…","name":"Ons gezin",
--              "admin":false,"shared":true,"beheerder":"…"}
create or replace function public.household_info() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  r   text := public.join_household();
  res jsonb;
begin
  if r = 'geen-toegang' then
    return jsonb_build_object('role', r);
  end if;
  select jsonb_build_object(
           'role', m.role, 'household', m.household_id, 'name', h.name,
           'admin', public.is_admin(),
           'shared', coalesce(o.gedeeld, false), 'beheerder', o.beheerder)
    into res
    from public.members m
    join public.households h on h.id = m.household_id
    left join public.opslag o on o.id = 1
   where m.user_id = auth.uid();
  return res;
end;
$$;

-- Een e-mailadres hoort bij hooguit één gezin. Geeft een duidelijke melding
-- als iemand al lid is van (of uitgenodigd is door) een ander gezin.
create or replace function public.invites_before_insert() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  -- Geheime code voor de koppellink: zonder deze code kan niemand zich voor
  -- dit e-mailadres aanmelden (zie hook_alleen_uitgenodigd).
  if new.code is null then
    new.code := rtrim(translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'), '=');
  end if;
  if exists (select 1 from public.members where email = new.email) then
    raise exception 'Dit e-mailadres hoort al bij een gezin.' using errcode = '23505';
  end if;
  if exists (select 1 from public.invites where email = new.email and household_id <> new.household_id) then
    raise exception 'Dit e-mailadres is al uitgenodigd door een ander gezin.' using errcode = '23505';
  end if;
  return new;
end;
$$;
drop trigger if exists invites_before_insert on public.invites;
create trigger invites_before_insert before insert on public.invites
  for each row execute function public.invites_before_insert();

-- ---------------------------------------------------------------- rechten op tabellen

alter table public.households enable row level security;
alter table public.admins     enable row level security;
alter table public.opslag     enable row level security;
revoke all on public.households, public.admins, public.opslag from anon, authenticated;

-- Gezinnen: je ziet je eigen gezin; de eigenaar mag de naam wijzigen.
grant select, update (name) on public.households to authenticated;
drop policy if exists "eigen gezin zien" on public.households;
create policy "eigen gezin zien" on public.households
  for select to authenticated using (id = public.my_household());
drop policy if exists "eigenaar wijzigt gezinsnaam" on public.households;
create policy "eigenaar wijzigt gezinsnaam" on public.households
  for update to authenticated
  using (id = public.my_household() and public.is_owner())
  with check (id = public.my_household());

-- Leden: alleen van je eigen gezin.
drop policy if exists "leden zien leden" on public.members;
create policy "leden zien leden" on public.members
  for select to authenticated using (household_id = public.my_household());

drop policy if exists "eigenaar verwijdert lid, lid vertrekt zelf" on public.members;
create policy "eigenaar verwijdert lid, lid vertrekt zelf" on public.members
  for delete to authenticated using (
    household_id = public.my_household() and (
      (public.is_owner() and user_id <> auth.uid())
      or (user_id = auth.uid() and role = 'member')
    )
  );

-- Uitnodigingen: de eigenaar beheert die van het eigen gezin, alleen als lid.
-- (Een gezinshoofd uitnodigen gaat via create_household, alleen beheerder.)
drop policy if exists "eigenaar beheert uitnodigingen" on public.invites;
create policy "eigenaar beheert uitnodigingen" on public.invites
  for all to authenticated
  using (public.is_owner() and household_id = public.my_household())
  with check (public.is_owner() and household_id = public.my_household() and role = 'member');

-- Geheime wachtwoorden: alleen de eigenaar, alleen van het eigen gezin.
drop policy if exists "eigenaar beheert logins" on public.member_logins;
create policy "eigenaar beheert logins" on public.member_logins
  for all to authenticated
  using (public.is_owner() and household_id = public.my_household())
  with check (public.is_owner() and household_id = public.my_household());

-- De lijst: alleen die van je eigen gezin. Een nieuwe lijst maakt alleen de
-- database zelf (create_household, join_household).
drop policy if exists "leden lezen de lijst" on public.list;
create policy "leden lezen de lijst" on public.list
  for select to authenticated using (household_id = public.my_household());

drop policy if exists "leden wijzigen de lijst" on public.list;
create policy "leden wijzigen de lijst" on public.list
  for update to authenticated
  using (household_id = public.my_household())
  with check (household_id = public.my_household());

-- ---------------------------------------------------------------- foto's per gezin

-- Nieuwe foto's: fotos/<gezin>/<product>.jpg. Oude foto's in de hoofdmap
-- blijven alleen voor het gezin van lijst-rij 1 bereikbaar.
create or replace function public.foto_van_mijn_gezin(pad text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select case
    when coalesce(array_length(storage.foldername(pad), 1), 0) = 0
      then public.my_household() is not null and public.my_household() = public.legacy_household()
    else (storage.foldername(pad))[1] = public.my_household()::text
  end;
$$;

-- Lezen: je eigen gezin. De beheerder ook (de Storage-API vraagt leesrecht om
-- foto's te kunnen wissen bij het opheffen van een gezin). De app toont de
-- beheerder nooit foto's van een ander gezin; technisch kan het wel, en dat
-- staat eerlijk in "Wie kan dit zien?".
drop policy if exists "padvinker fotos lezen" on storage.objects;
create policy "padvinker fotos lezen" on storage.objects
  for select to authenticated using (
    bucket_id = 'fotos' and (public.foto_van_mijn_gezin(name) or public.is_admin())
  );

drop policy if exists "padvinker fotos toevoegen" on storage.objects;
create policy "padvinker fotos toevoegen" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.foto_van_mijn_gezin(name));

drop policy if exists "padvinker fotos wijzigen" on storage.objects;
create policy "padvinker fotos wijzigen" on storage.objects
  for update to authenticated using (bucket_id = 'fotos' and public.foto_van_mijn_gezin(name));

-- Verwijderen: je eigen gezin; de beheerder ook bij het opheffen van een
-- ander gezin (de app wist eerst de foto's, daarna delete_household).
drop policy if exists "padvinker fotos verwijderen" on storage.objects;
create policy "padvinker fotos verwijderen" on storage.objects
  for delete to authenticated using (
    bucket_id = 'fotos' and (public.foto_van_mijn_gezin(name) or public.is_admin())
  );

-- ---------------------------------------------------------------- gezinsleden (aangepast voor 2.0)

-- Lid weghalen door de eigenaar: alleen binnen het eigen gezin.
create or replace function public.remove_member(target uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  em text;
begin
  if not public.is_owner() then
    raise exception 'Alleen het gezinshoofd kan leden weghalen.';
  end if;
  if target = auth.uid() then
    raise exception 'Het gezinshoofd kan zichzelf niet weghalen.';
  end if;
  select email into em from public.members
   where user_id = target and household_id = public.my_household();
  if em is null then
    raise exception 'Dit lid bestaat niet (meer).';
  end if;
  delete from public.member_logins where email = em;
  delete from public.members where user_id = target;
  delete from auth.users where id = target;
end;
$$;

-- Geheim wachtwoord voor een gezinslid: alleen binnen het eigen gezin.
create or replace function public.member_secret(em text, renew boolean default false) returns text
  language plpgsql security definer set search_path = '' as $$
declare
  e  text := lower(trim(em));
  hh uuid := public.my_household();
  s  text;
begin
  if not public.is_owner() then
    raise exception 'Alleen het gezinshoofd kan uitnodigingen sturen.';
  end if;
  if exists (select 1 from public.members where email = e and role = 'owner' and household_id = hh) then
    raise exception 'Het gezinshoofd houdt een eigen wachtwoord.';
  end if;
  if not exists (select 1 from public.invites where email = e and household_id = hh)
     and not exists (select 1 from public.members where email = e and household_id = hh) then
    raise exception 'Dit e-mailadres is niet uitgenodigd.';
  end if;
  if not renew then
    select secret into s from public.member_logins where email = e and household_id = hh;
  end if;
  if s is null then
    s := rtrim(translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'), '=');
    insert into public.member_logins (email, secret, household_id) values (e, s, hh)
      on conflict (email) do update set secret = excluded.secret, created_at = now();
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(s, extensions.gen_salt('bf')), updated_at = now()
   where lower(email) = e;
  return s;
end;
$$;

-- ---------------------------------------------------------------- beheer (alleen beheerder)

-- Nieuw gezin: maakt het gezin, een lege lijst en een uitnodiging voor het
-- gezinshoofd. Daarna stuurt de beheerder de koppellink; het gezinshoofd
-- kiest zelf een wachtwoord. Geeft het id van het nieuwe gezin terug.
create or replace function public.create_household(owner_email text, hh_name text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  e  text := lower(trim(owner_email));
  hh uuid;
begin
  if not public.is_admin() then
    raise exception 'Alleen de beheerder kan een nieuw gezin maken.';
  end if;
  if position('@' in e) = 0 then
    raise exception 'Vul een geldig e-mailadres in.';
  end if;
  if exists (select 1 from public.members where email = e)
     or exists (select 1 from public.invites where email = e) then
    raise exception 'Dit e-mailadres hoort al bij een gezin.';
  end if;
  insert into public.households (name) values (coalesce(nullif(trim(hh_name), ''), 'Ons gezin')) returning id into hh;
  insert into public.list (household_id) values (hh);
  insert into public.invites (email, household_id, role, invited_by) values (e, hh, 'owner', auth.uid());
  return hh;
end;
$$;

-- Overzicht van alle gezinnen voor de beheerder: alleen naam, gezinshoofd,
-- aantal leden en datums. Nooit de inhoud van een lijst.
-- (Andere kolommen dan in een eerdere versie: eerst weghalen.)
drop function if exists public.admin_households();
create or replace function public.admin_households()
  returns table (id uuid, name text, created_at timestamptz, owner_email text,
                 invited_owner text, invite_code text, members int, updated_at timestamptz, eigen boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Alleen de beheerder.';
  end if;
  return query
    select h.id, h.name, h.created_at,
           (select m.email from public.members m where m.household_id = h.id and m.role = 'owner' limit 1),
           (select i.email from public.invites i where i.household_id = h.id and i.role = 'owner' limit 1),
           (select i.code from public.invites i where i.household_id = h.id and i.role = 'owner' limit 1),
           (select count(*)::int from public.members m where m.household_id = h.id),
           (select l.updated_at from public.list l where l.household_id = h.id),
           h.id = public.my_household()
      from public.households h
     order by h.created_at;
end;
$$;

-- Tijdelijk wachtwoord voor een gezinshoofd dat het eigen wachtwoord kwijt is.
-- De beheerder geeft het door; het gezinshoofd wijzigt het daarna in de app.
create or replace function public.admin_owner_password(hh uuid) returns text
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  pw  text;
begin
  if not public.is_admin() then
    raise exception 'Alleen de beheerder.';
  end if;
  select user_id into uid from public.members where household_id = hh and role = 'owner';
  if uid is null then
    raise exception 'Dit gezin heeft nog geen aangemeld gezinshoofd.';
  end if;
  if uid = auth.uid() then
    raise exception 'Je eigen wachtwoord wijzig je via Account.';
  end if;
  pw := rtrim(translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_'), '=');
  update auth.users
     set encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf')), updated_at = now()
   where id = uid;
  return pw;
end;
$$;

-- Gebruik van de opslag t.o.v. het gratis plan (500 MB database, 1 GB bestanden).
create or replace function public.usage_info() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Alleen de beheerder.';
  end if;
  return jsonb_build_object(
    'db_bytes',     pg_database_size(current_database()),
    'foto_bytes',   (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'fotos'),
    'fotos',        (select count(*) from storage.objects where bucket_id = 'fotos'),
    'households',   (select count(*) from public.households),
    'members',      (select count(*) from public.members));
end;
$$;

-- Bestandsnamen van de foto's van een gezin, zodat de app ze eerst kan wissen
-- (Supabase staat wissen via SQL niet toe). Voor de eigenaar van dat gezin of
-- de beheerder.
create or replace function public.household_photo_names(hh uuid) returns setof text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or (public.is_owner() and hh = public.my_household())) then
    raise exception 'Geen toegang.';
  end if;
  return query
    select o.name from storage.objects o
     where o.bucket_id = 'fotos'
       and ((storage.foldername(o.name))[1] = hh::text
            or (coalesce(array_length(storage.foldername(o.name), 1), 0) = 0 and hh = public.legacy_household()));
end;
$$;

-- Gezin opheffen: lijst, uitnodigingen, geheime wachtwoorden, leden en hun
-- accounts. De app wist vooraf de foto's (household_photo_names).
-- Mag: de eigenaar van dat gezin, of de beheerder. Niet het gezin van een
-- beheerder (dan zou de Padvinker-opslag zonder beheerder komen).
create or replace function public.delete_household(hh uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or (public.is_owner() and hh = public.my_household())) then
    raise exception 'Alleen het gezinshoofd of de beheerder kan dit gezin opheffen.';
  end if;
  if exists (select 1 from public.admins a join public.members m on m.user_id = a.user_id
              where m.household_id = hh) then
    raise exception 'Het gezin van de beheerder kan niet worden opgeheven.';
  end if;
  delete from auth.users where id in (select user_id from public.members where household_id = hh);
  delete from public.households where id = hh;   -- de rest gaat mee (on delete cascade)
end;
$$;

-- Is dit de Padvinker-opslag, en wie is de beheerder? Mag ZONDER inloggen:
-- de welkomstwizard toont deze uitleg ("Wie kan dit zien?") vóórdat een nieuw
-- gezinshoofd een account aanmaakt. Geeft niets anders prijs dan wat in die
-- uitleg staat. Bijv. {"gedeeld":true,"beheerder":"…"}.
create or replace function public.opslag_info() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('gedeeld', o.gedeeld, 'beheerder', case when o.gedeeld then o.beheerder end)
       from public.opslag o where o.id = 1),
    jsonb_build_object('gedeeld', false, 'beheerder', null));
$$;
revoke execute on function public.opslag_info() from public;
grant  execute on function public.opslag_info() to anon, authenticated;

-- ---------------------------------------------------------------- poortwachter (2.0: met code)

-- Alleen uitgenodigde e-mailadressen mogen een account aanmaken, en vanaf 2.0
-- alleen met de geheime code uit de koppellink (de app stuurt die mee bij
-- Account aanmaken). Zo kan niemand zich vóór de echte persoon aanmelden.
-- In het dashboard hoeft niets te veranderen: de hook wijst naar deze functie.
create or replace function public.hook_alleen_uitgenodigd(event jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  em          text := lower(event -> 'user' ->> 'email');
  meegestuurd text := event -> 'user' -> 'user_metadata' ->> 'code';   -- code uit de koppellink
  inv         record;
begin
  -- Al lid (account bestaat eigenlijk al): niets tegen te houden.
  if exists (select 1 from public.members where email = em) then
    return '{}'::jsonb;
  end if;
  select i.code as c into inv from public.invites i where i.email = em;
  if not found then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Dit e-mailadres is niet uitgenodigd voor deze Padvinker-lijst.'));
  end if;
  -- Uitnodiging met code (vanaf 2.0): alleen met de juiste code uit de link.
  -- Oude uitnodiging zonder code: zoals vroeger.
  if inv.c is null or inv.c = meegestuurd then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Deze uitnodiging is niet geldig. Gebruik de link uit je uitnodiging.'));
end;
$$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_alleen_uitgenodigd(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_alleen_uitgenodigd(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- rechten op functies

revoke execute on function
  public.my_household(), public.is_admin(), public.legacy_household(),
  public.household_info(), public.invites_before_insert(), public.foto_van_mijn_gezin(text),
  public.create_household(text, text), public.admin_households(), public.admin_owner_password(uuid),
  public.usage_info(), public.household_photo_names(uuid), public.delete_household(uuid)
  from public, anon;
grant execute on function
  public.my_household(), public.is_admin(), public.legacy_household(),
  public.household_info(), public.foto_van_mijn_gezin(text),
  public.create_household(text, text), public.admin_households(), public.admin_owner_password(uuid),
  public.usage_info(), public.household_photo_names(uuid), public.delete_household(uuid)
  to authenticated;
revoke execute on function public.remove_member(uuid), public.member_secret(text, boolean) from public, anon;
grant  execute on function public.remove_member(uuid), public.member_secret(text, boolean) to authenticated;

-- ---------------------------------------------------------------- BEHEERDER

-- Alleen voor de Padvinker-opslag (het gedeelde project). Vul het e-mailadres
-- in waarmee de beheerder inlogt (die moet al lid zijn) en de naam die
-- gezinnen te zien krijgen in "Wie kan dit zien?".
-- Eigen opslag: laat beide teksten staan; dan gebeurt hier niets.
do $$
declare
  beheerder_email text := lower('BEHEERDER-EMAILADRES');   -- <-- e-mailadres
  beheerder_naam  text := 'BEHEERDER-NAAM';                -- <-- naam, bijv. "Jan Jansen"
  uid uuid;
begin
  if beheerder_email = lower('BEHEERDER-EMAILADRES') then
    raise notice 'Geen beheerder ingevuld: eigen opslag (één gezin).';
    return;
  end if;
  if beheerder_naam = 'BEHEERDER-NAAM' or length(trim(beheerder_naam)) = 0 then
    raise exception 'Vul bij BEHEERDER ook de naam in (vervang BEHEERDER-NAAM).';
  end if;
  select user_id into uid from public.members where email = beheerder_email;
  if uid is null then
    raise exception 'Dit e-mailadres is (nog) geen lid in deze opslag. Log eerst in Padvinker in.';
  end if;
  insert into public.admins (user_id, email) values (uid, beheerder_email)
    on conflict (user_id) do update set email = excluded.email;
  insert into public.opslag (id, gedeeld, beheerder) values (1, true, trim(beheerder_naam))
    on conflict (id) do update set gedeeld = true, beheerder = excluded.beheerder;
end $$;
