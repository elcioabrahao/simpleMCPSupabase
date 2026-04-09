---
phase: 01-core-mcp-server
plan: 01
subsystem: api
tags: [mcp, supabase, edge-functions, deno, json-rpc, bearer-auth, cors]

requires:
  - phase: none
    provides: none
provides:
  - Working MCP server as Supabase Edge Function
  - Bearer token authentication with environment variable key
  - CORS-compliant JSON-RPC 2.0 endpoint for Claude connector
  - Hand-rolled MCP protocol (no SDK dependency) for Deno compatibility
  - Production deployment on Supabase

affects: [phase-02-deployment-docs]

tech-stack:
  added: [Supabase Edge Functions, Deno runtime, JSON-RPC 2.0]
  patterns: [hand-rolled MCP protocol, Bearer auth extraction, stateless request handling, CORS on all responses]

key-files:
  created:
    - supabase/config.toml — Function config with verify_jwt = false
    - supabase/functions/hello-mcp/index.ts — MCP server (109 lines)
    - supabase/functions/.env — Local dev MCP_API_KEY
    - .gitignore — Excludes .env files
    - DEPLOYMENT.md — Deployment info and Claude connector setup

key-decisions:
  - "Hand-rolled MCP protocol instead of SDK — npm:@modelcontextprotocol/sdk has export path issues in Deno, so protocol parsing/response building was implemented manually"
  - "verify_jwt = false in config.toml — Supabase gateway JWT validation conflicts with MCP Bearer auth; function handles its own auth"
  - "Stateless mode — Each request creates fresh server context; no session tracking needed for Supabase Functions"
  - "Notifications return 202 with no body per MCP spec for fire-and-forget messages"

patterns-established:
  - "Hand-rolled JSON-RPC 2.0: Parse request, validate id (null if notification), route by method, build response envelope"
  - "Bearer auth: Extract from Authorization header, strip prefix, compare against env var — run BEFORE any request processing"
  - "CORS everywhere: Attach corsHeaders to every Response including 401s and OPTIONS preflight"

requirements-completed: [MCP-01, MCP-02, MCP-03, MCP-04, MCP-05, AUTH-01, AUTH-02, AUTH-03, AUTH-04, TRANS-01, TRANS-02, TRANS-03, TRANS-04]

duration: ~45min
completed: 2026-04-09
---

# Phase 1 Plan 1: Core MCP Server Summary

**Hand-rolled MCP protocol server on Supabase Edge Functions with Bearer auth, CORS, and JSON-RPC 2.0 — deployed to production**

## Performance

- **Duration:** ~45 min (across multiple sessions)
- **Started:** 2026-04-09
- **Completed:** 2026-04-09
- **Tasks:** 2 implemented + 1 human verification
- **Files modified:** 5

## Accomplishments
- Supabase project structure with Edge Function config (`verify_jwt = false`)
- MCP server implementing full protocol lifecycle: initialize, tools/list, tools/call, ping
- Bearer token authentication with 401 on invalid/missing tokens
- CORS headers on all responses including `mcp-session-id` and `mcp-protocol-version`
- Notifications handled correctly (202 with no body)
- Production deployment verified working on Supabase

## Task Commits

1. **Task 1: Create Supabase project structure** — `da04517` (chore)
   - Created config.toml, .env, .gitignore
2. **Task 2: Implement MCP server function** — `a283051` (feat)
   - Initial implementation using MCP SDK
3. **Task 2 fix: Hand-roll MCP protocol** — `a9c5cad` (fix)
   - Replaced SDK with hand-rolled JSON-RPC due to Deno export issues
4. **Deployment docs** — `eb621e8` (docs)
   - Added DEPLOYMENT.md with connector setup info

## Files Created/Modified
- `supabase/config.toml` — Function configuration with `verify_jwt = false`
- `supabase/functions/hello-mcp/index.ts` — MCP server: auth, JSON-RPC routing, tool registration, CORS (109 lines)
- `supabase/functions/.env` — Local dev secrets (MCP_API_KEY)
- `.gitignore` — Excludes `supabase/functions/.env`
- `DEPLOYMENT.md` — Deployment URL, secrets setup, Claude connector config

## Decisions Made
- **Hand-rolled protocol over SDK:** The MCP SDK (`npm:@modelcontextprotocol/sdk`) had export path resolution failures in Deno's npm: prefix system. Switched to manual JSON-RPC 2.0 parsing — simpler, no dependency issues, and only ~100 lines for a single-tool server.
- **verify_jwt = false:** Supabase's gateway JWT validation would block MCP Bearer tokens. The function handles its own auth validation in the request handler, making gateway JWT redundant.
- **Stateless design:** No `sessionIdGenerator` — each POST creates a fresh response. Appropriate for Supabase Functions which are ephemeral by nature.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] MCP SDK incompatible with Deno — hand-rolled protocol**
- **Found during:** Task 2 (initial implementation)
- **Issue:** `npm:@modelcontextprotocol/sdk` import paths (`dist/esm/server/mcp.js`) failed to resolve in Deno's npm: prefix system. The SDK's TypeScript ESM exports weren't compatible with Supabase's Deno runtime.
- **Fix:** Replaced entire SDK dependency with hand-rolled JSON-RPC 2.0 protocol handler. Parse incoming request manually, route by method, build responses as JSON-RPC envelopes.
- **Files modified:** `supabase/functions/hello-mcp/index.ts`
- **Verification:** All MCP endpoints verified working (initialize, tools/list, tools/call, ping) on production Supabase
- **Committed in:** `a9c5cad`

---

**Total deviations:** 1 auto-fixed (1 bug/blocking)
**Impact on plan:** SDK incompatibility was a blocking issue. Hand-rolling the protocol was simpler than debugging Deno import resolution. Result is cleaner — zero npm dependencies beyond Deno stdlib.

## Issues Encountered
- MCP SDK npm package export paths not resolving in Deno — switched to hand-rolled protocol
- Manual protocol implementation required careful attention to JSON-RPC 2.0 envelope format (id, jsonrpc, result fields)

## User Setup Required
None — MCP_API_KEY configured as Supabase secret during deployment.

## Next Phase Readiness
- MCP server deployed and verified on production Supabase
- Phase 2 (Documentation) can proceed — deployment URL and connector config are available
- DEPLOYMENT.md already contains connector setup instructions as a foundation for README

---

*Phase: 01-core-mcp-server*
*Completed: 2026-04-09*
