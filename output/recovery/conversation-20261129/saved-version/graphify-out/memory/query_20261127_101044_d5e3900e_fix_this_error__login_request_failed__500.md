---
type: "query"
date: "2026-11-27T10:10:44.487939+00:00"
question: "fix this error: login Request failed (500)"
contributor: "graphify"
outcome: "useful"
source_nodes: ["serverReady", "createFitPulseApp()", "passwordLoginHandler()"]
---

# Q: fix this error: login Request failed (500)

## Answer

Expanded against graph vocabulary: login password auth authentication account session server database supabase rpc. Graph nodes serverReady (server.js L5), createFitPulseApp (bootstrap/createFitPulseApp.js L13), and passwordLoginHandler (routes/passwordLogin.js L70) guided source inspection. Current code server/server.js awaits checkSessionDatabase before app.listen. Read-only live probes confirmed no API listener on 127.0.0.1:3001, while Vite on localhost:5173 returned HTTP 500 text/plain with an empty body for POST /api/auth/login with an empty JSON body. Supabase session-account RPC returned PGRST202 and the revoked-session table query with limit=0 returned PGRST205. Existing migration supabase/migrations/033_revoke_fitpulse_sessions.sql defines both session RPCs, the revocation table, server-only grants, RLS, and schema-cache refresh. Do not bypass the startup check or protected-route session revocation. No application source changed. Applying the migration and restarting the API remain pending because no SQL connection is configured and Brave access was not approved. Supabase plugin was suggested but is not yet confirmed installed or connected.

## Outcome

- Signal: useful

## Source Nodes

- serverReady
- createFitPulseApp()
- passwordLoginHandler()