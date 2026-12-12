-- Padvinker 0.11.3: het geheime wachtwoord van een gezinslid wordt in de
-- database gemaakt en meteen op het account gezet (ook als dat al bestond,
-- bijvoorbeeld met een zelfgekozen wachtwoord). Alleen de eigenaar mag dit.
--
-- Gebruik (bestaand project): plak dit bestand in Supabase: SQL Editor -> New
-- query -> Run. Mag vaker worden uitgevoerd. (Nieuwe projecten: schema.sql
-- bevat dit al.) Vereist update-0.11.sql (tabel member_logins).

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
