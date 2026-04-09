# Phase 2 Research: Deployment & Claude Integration

**Phase:** 2 — Deployment & Claude Integration
**Researched:** 2026-04-09
**Confidence:** HIGH (Phase 1 deployed, all artifacts exist)

## Summary

Phase 2 is documentation-only. The MCP server is already deployed and verified on production Supabase. Work is creating a comprehensive README.md that enables replication from scratch, and verifying end-to-end Claude Console connectivity.

## What Already Exists

| Artifact | Status | Location |
|----------|--------|----------|
| MCP server function | ✓ Deployed | `supabase/functions/hello-mcp/index.ts` |
| Supabase config | ✓ verify_jwt=false | `supabase/config.toml` |
| Local env file | ✓ | `supabase/functions/.env` (gitignored) |
| Deployment info | ✓ Basic | `DEPLOYMENT.md` |
| README.md | ✗ Missing | Root (needs creation) |

## Production Details

- **Function URL:** `https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp`
- **Supabase Project:** `nuuypurumnjddlegljct`
- **Dashboard:** `https://supabase.com/dashboard/project/nuuypurumnjddlegljct`
- **Auth:** Bearer token via `MCP_API_KEY` secret
- **Protocol:** Hand-rolled JSON-RPC 2.0 (no SDK — Deno incompatibility)

## Requirements to Address

| ID | Requirement | Current State |
|----|-------------|---------------|
| DOC-01 | README step-by-step setup instructions | No README exists |
| DOC-02 | README Supabase deployment commands | DEPLOYMENT.md has basics, not in README |
| DOC-03 | README Claude Console connector config guide | DEPLOYMENT.md has basics, not in README |
| DOC-04 | All environment variables documented | MCP_API_KEY in DEPLOYMENT.md, not formally documented |

## README Structure Research

For a Supabase MCP server template, the README should cover:

1. **Header + Description** — What this is, what it does
2. **Prerequisites** — Supabase CLI, Deno, Claude account
3. **Quick Start** — Clone, install, configure, deploy (minimal steps)
4. **Local Development** — How to run locally with `supabase functions serve`
5. **Deployment** — `supabase deploy` commands, secrets setup
6. **Claude Console Setup** — Step-by-step connector configuration
7. **Environment Variables** — Table of all env vars with descriptions
8. **Project Structure** — File layout explanation
9. **Customization** — How to add more tools

## Claude Connector Configuration Details

Claude Console MCP connector supports:
- URL-based connection to MCP servers
- Bearer token authentication (custom auth headers)
- The connector performs: initialize → tools/list → tools/call lifecycle
- User configures: Name, URL, Auth type (Bearer), Token value

## Validation Architecture (Nyquist)

For documentation phase, validation means:
1. README exists and is non-empty
2. README contains all required sections (setup, deploy, connector, env vars)
3. Deployment URL is correct and reachable
4. Connector config steps match actual Claude Console UI

## Pitfalls

1. **Don't duplicate DEPLOYMENT.md** — README should be the primary doc; DEPLOYMENT.md can be removed or linked
2. **Template mindset** — User will clone this; docs must be generic enough for new Supabase projects
3. **Secret handling** — Never put actual key values in README; document the variable name only
4. **Supabase CLI commands** — Must include `supabase login`, `supabase link`, `supabase secrets set`

## Key Decisions

- README is the single source of truth for documentation (merge DEPLOYMENT.md content)
- Step-by-step format (numbered instructions) for setup/deploy sections
- Environment variables in a table format
- Include the production URL as an example, not a requirement

---

*Phase: 02-deployment-and-claude-integration*
*Researched: 2026-04-09*
