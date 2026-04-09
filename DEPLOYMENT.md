# Deployment Info

**Deployed:** 2026-04-09
**Project:** nuuypurumnjddlegljct
**Function URL:** https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp

## Supabase Project

- **Project URL:** https://nuuypurumnjddlegljct.supabase.co
- **Dashboard:** https://supabase.com/dashboard/project/nuuypurumnjddlegljct

## Secrets (set via `supabase secrets set`)

| Secret | Purpose |
|--------|---------|
| `JWT_SECRET` | Signs OAuth tokens (auth codes, access tokens, refresh tokens) |
| `SUPABASE_ANON_KEY` | Used by login page to call Supabase Auth |
| `MCP_API_KEY` | Legacy — not used with OAuth flow |

## OAuth 2.1 Endpoints

The MCP function implements a full OAuth 2.1 authorization server:

| Endpoint | Path | Purpose |
|----------|------|---------|
| Protected Resource Metadata | `/.well-known/oauth-protected-resource` | Tells clients where to find auth info |
| OAuth Server Metadata | `/.well-known/oauth-authorization-server` | OAuth discovery — endpoints, capabilities |
| Dynamic Client Registration | `/oauth/register` | Claude registers itself as an OAuth client |
| Authorization | `/oauth/authorize` | Login page — magic link or OAuth providers |
| Callback | `/oauth/callback` | Handles Supabase Auth redirect, generates auth code |
| Token | `/oauth/token` | Exchanges auth code for access token |
| MCP Endpoint | `/` (default) | JSON-RPC MCP protocol (requires Bearer token) |

## Claude Console Configuration

1. Go to **Claude** → **Settings** → **Connectors**
2. Click **"Add custom connector"**
3. Enter URL: `https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp`
4. Click **Add**
5. Claude discovers OAuth automatically via the PRM endpoint
6. A browser opens — sign in with your email (magic link) or Google/GitHub
7. After auth, Claude connects and sees the `hello` tool

## Auth Flow (what happens behind the scenes)

1. Claude connects to MCP URL → gets `401` with `WWW-Authenticate` header
2. Claude fetches `/.well-known/oauth-protected-resource` → learns about auth server
3. Claude fetches `/.well-known/oauth-authorization-server` → discovers endpoints
4. Claude registers via `/oauth/register` (DCR)
5. Claude opens `/oauth/authorize` in browser → user sees Supabase Auth login
6. User authenticates (magic link or OAuth provider)
7. Callback generates auth code, redirects to Claude
8. Claude exchanges code at `/oauth/token` → gets access token
9. Claude uses access token with MCP endpoint
