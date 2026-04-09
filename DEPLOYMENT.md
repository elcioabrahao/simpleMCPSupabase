# Deployment Info

**Deployed:** 2026-04-09
**Project:** nuuypurumnjddlegljct
**Function URL:** https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp

## Supabase Project

- **Project URL:** https://nuuypurumnjddlegljct.supabase.co
- **Dashboard:** https://supabase.com/dashboard/project/nuuypurumnjddlegljct

## Secrets (set via `supabase secrets set`)

- `MCP_API_KEY` — Bearer token for MCP authentication

## Claude Console Configuration

To connect this MCP server to Claude:

1. Go to Claude Console → Settings → Connectors → MCP Servers
2. Add a new MCP server:
   - **Name:** HelloElcio
   - **URL:** `https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp`
   - **Authorization:** Bearer Token
   - **Token:** `<your MCP_API_KEY value>`
3. Save and test — Claude should see the `hello` tool
