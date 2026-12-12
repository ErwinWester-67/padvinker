-- Padvinker 0.11: gezinsleden loggen in zonder een wachtwoord te kiezen.
-- Elk gezinslid (e-mailadres) heeft een eigen geheim wachtwoord dat de app maakt
-- en in de uitnodigingslink verstopt. Alleen de eigenaar kan het lezen, om de
-- link later opnieuw te delen (bijv. voor een nieuw apparaat).
--
-- Gebruik (bestaand project): plak dit bestand in Supabase: SQL Editor -> New
-- query -> Run. Mag vaker worden uitgevoerd; je lijst en leden blijven bewaard.
-- (Nieuwe projecten: schema.sql bevat dit al.)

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
