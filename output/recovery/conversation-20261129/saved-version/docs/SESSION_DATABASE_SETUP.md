# Fix the Supabase session lookup error

The error `Could not find the function public.read_fitpulse_session_account`
means the Supabase Data API cannot resolve the session lookup function. It can
mean the migration is missing, the function's parameter names differ, or the
Data API schema cache is stale. Also confirm that the API uses the intended
Supabase project. This error alone does not prove which condition applies.

`server/bootstrap/createDependencies.js` sends the named parameters `p_user_id`
and `p_session_id`. They match
[migration 033](../supabase/migrations/033_revoke_fitpulse_sessions.sql).
The order shown in the error does not require changing the JavaScript arguments.
A migration file in this repository does not automatically run in Supabase.

## Apply the existing repair

1. Open the Supabase project that matches the API's private `SUPABASE_URL`.
2. Open **SQL Editor** and run
   [the read-only setup check](../supabase/checks/session_revocation.sql).
   It inspects database metadata without returning member data or tokens.
3. If either function or the revocation table is missing, run the complete
   [033_revoke_fitpulse_sessions.sql](../supabase/migrations/033_revoke_fitpulse_sessions.sql)
   in SQL Editor. The existing FitPulse base schema from migration 001 is required.
   Migration 033 creates the revocation table and both session functions, enables
   Row Level Security (RLS: rules controlling row access), restricts them to the
   server's `service_role`, and requests a schema-cache refresh.
4. Run the setup check again. Expect two installed functions with
   `server_can_execute = true`, `security_definer = false`, and both client
   execution permissions `false`. The lookup arguments must be
   `p_user_id uuid, p_session_id uuid`; the revocation arguments must be
   `p_id uuid, p_expires_at timestamp with time zone`.
   Expect the table to be installed with RLS and all three server permissions
   `true`, and both client access values `false`.
5. If setup already matches but the same schema-cache error remains, run:

   ```sql
   NOTIFY pgrst, 'reload schema';
   ```

   Wait briefly and retry. If it persists, verify the API's `SUPABASE_URL` points
   to this project. For an access-denied error, verify the server uses its private
   `SUPABASE_SECRET_KEY` and the grants from migration 033.
6. Sign in again with your own account and confirm that the dashboard loads.
   Sign out, then confirm that requests using that signed-out session are denied.
   Sessions created before the API added individual session IDs require a new login.

Applying migration 033 does not delete member accounts, change passwords, or
revoke every session. Its cleanup statements run only when the API later calls
`revoke_fitpulse_session` during sign-out; they remove expired revocation entries
and record the session being signed out.

If SQL Editor reports incompatible existing parameter names or return types,
stop and compare that definition with migration 033 before changing it. Do not
drop functions or tables to work around an unexplained schema mismatch.

## Why this check must stay in authentication

Every protected request checks the account's current status, role, password-change
requirement, credential version, and session revocation. If the database cannot
perform that lookup, the API returns HTTP 503 (service unavailable). Letting the
request continue using only its signed token would allow signed-out sessions to
remain usable until their tokens expire. Keep the database check and server-only
permissions intact.

Deploy required database migrations before deploying the API code that calls
them. This avoids a working login followed by failing protected requests.

References: [PostgREST function lookup errors](https://docs.postgrest.org/en/v14/references/errors.html),
[schema-cache refresh](https://docs.postgrest.org/en/v14/references/schema_cache.html),
and [Supabase function permissions](https://supabase.com/docs/guides/database/functions).
