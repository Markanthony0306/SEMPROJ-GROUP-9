-- Keep the linked profile in sync when Supabase commits a credential change.
create or replace function public.sync_fitpulse_auth_credentials()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
    set email = coalesce(nullif(lower(btrim(new.email)), ''), email),
        auth_version = auth_version + 1
    where auth_user_id = new.id;
  return new;
end;
$$;

revoke all on function public.sync_fitpulse_auth_credentials() from public, anon, authenticated;

create trigger fitpulse_sync_auth_credentials
after update of email, encrypted_password on auth.users
for each row
when (
  (new.email is not null and new.email is distinct from old.email)
  or new.encrypted_password is distinct from old.encrypted_password
)
execute function public.sync_fitpulse_auth_credentials();

-- Snapshot writes must retain the confirmed login email when saving other fields.
create or replace function public.keep_fitpulse_login_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_email text;
begin
  select lower(btrim(email)) into login_email from auth.users where id = old.auth_user_id;
  new.email := coalesce(nullif(login_email, ''), new.email);
  return new;
end;
$$;

revoke all on function public.keep_fitpulse_login_email() from public, anon, authenticated;

create trigger fitpulse_keep_login_email
before update of email on public.users
for each row
when (
  old.auth_user_id is not null
  and new.auth_user_id = old.auth_user_id
  and new.email is distinct from old.email
)
execute function public.keep_fitpulse_login_email();

-- Compare an exact address case-insensitively, including legacy mixed-case profiles.
create or replace function public.find_fitpulse_recovery_profile(p_email text)
returns table (email text, status text)
language sql
stable
set search_path = ''
as $$
  select u.email::text, u.status::text
  from public.users as u
  where lower(u.email) = lower(p_email);
$$;

revoke all on function public.find_fitpulse_recovery_profile(text) from public, anon, authenticated;
grant execute on function public.find_fitpulse_recovery_profile(text) to service_role;
