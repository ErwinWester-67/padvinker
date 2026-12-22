-- Padvinker update 2.1: hooguit een aantal foto's per gezin (Padvinker-opslag).
--
-- Wat dit doet:
--   * Nieuwe instelling opslag.max_fotos (standaard 300): zoveel foto's mag elk
--     gezin in de Padvinker-opslag hebben. Bij eigen opslag geldt geen limiet.
--   * De database weigert een nieuwe foto als de fotomap van het gezin vol is.
--     Een foto vervangen (zelfde bestandsnaam) mag altijd.
--   * Nieuwe functie foto_telling(): de app toont "Foto's: 212 van 300" en
--     waarschuwt vóórdat iemand een foto toevoegt aan een volle map.
--   * Het overzicht van de beheerder (admin_households) telt de foto's per gezin.
--
-- Eerst moet update-2.0.sql gedraaid zijn. Dit script mag vaker worden
-- uitgevoerd; het overschrijft geen gegevens (een eerder gekozen limiet blijft).
-- Plak het hele bestand in Supabase: SQL Editor -> New query -> Run.
--
-- Limiet later wijzigen (bijv. naar 500), in de SQL Editor:
--   update public.opslag set max_fotos = 500 where id = 1;
-- Geen limiet:
--   update public.opslag set max_fotos = null where id = 1;

-- ---------------------------------------------------------------- instelling

-- max_fotos: hoeveel foto's één gezin mag hebben; null = geen limiet.
alter table public.opslag add column if not exists max_fotos int default 300;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opslag_max_fotos_check') then
    alter table public.opslag add constraint opslag_max_fotos_check check (max_fotos is null or max_fotos >= 0);
  end if;
end $$;

-- ---------------------------------------------------------------- tellen

-- Aantal foto's in de map van een gezin (fotos/<gezin>/…). Alleen voor gebruik
-- binnen de functies hieronder; niet rechtstreeks aan te roepen.
create or replace function public.fotos_in_map(hh uuid) returns int
  language sql stable security definer set search_path = '' as $$
  select count(*)::int from storage.objects o
   where o.bucket_id = 'fotos' and (storage.foldername(o.name))[1] = hh::text;
$$;

-- De limiet die nu geldt: max_fotos bij de Padvinker-opslag, anders null.
create or replace function public.foto_limiet() returns int
  language sql stable security definer set search_path = '' as $$
  select case when o.gedeeld then o.max_fotos end from public.opslag o where o.id = 1;
$$;

-- Mag deze foto erbij? Ja als er geen limiet is, als het een bestaande foto
-- vervangt, of als de map van het eigen gezin nog niet vol is.
create or replace function public.foto_past(pad text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.foto_limiet() is null
      or exists (select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = pad)
      or public.fotos_in_map(public.my_household()) < public.foto_limiet();
$$;

-- Voor de app: hoeveel foto's heeft mijn gezin, en hoeveel mogen het er zijn?
-- Bijv. {"fotos":212,"max":300}; max = null: geen limiet (eigen opslag).
create or replace function public.foto_telling() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('fotos', public.fotos_in_map(public.my_household()), 'max', public.foto_limiet());
$$;

-- ---------------------------------------------------------------- regel voor uploaden

drop policy if exists "padvinker fotos toevoegen" on storage.objects;
create policy "padvinker fotos toevoegen" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'fotos' and public.foto_van_mijn_gezin(name) and public.foto_past(name)
  );

-- ---------------------------------------------------------------- overzicht beheerder

-- Zoals in 2.0, met het aantal foto's per gezin erbij (eerst weghalen: andere kolommen).
drop function if exists public.admin_households();
create or replace function public.admin_households()
  returns table (id uuid, name text, created_at timestamptz, owner_email text,
                 invited_owner text, invite_code text, members int, fotos int,
                 updated_at timestamptz, eigen boolean)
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
           public.fotos_in_map(h.id),
           (select l.updated_at from public.list l where l.household_id = h.id),
           h.id = public.my_household()
      from public.households h
     order by h.created_at;
end;
$$;

-- ---------------------------------------------------------------- rechten

-- fotos_in_map(hh) zou het aantal foto's van elk gezin prijsgeven: niet voor de app.
revoke execute on function public.fotos_in_map(uuid) from public, anon, authenticated;
revoke execute on function public.foto_limiet(), public.foto_past(text), public.foto_telling(), public.admin_households() from public, anon;
grant  execute on function public.foto_limiet(), public.foto_past(text), public.foto_telling(), public.admin_households() to authenticated;
