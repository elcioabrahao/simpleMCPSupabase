# HelloElcio MCP Server

A minimal, secure MCP (Model Context Protocol) server template using **Cloudflare Workers** with **OAuth 2.1** authentication. Connects to Claude Console via its Custom Connector feature.

> **Why Cloudflare Workers?** Claude's MCP client requires OAuth discovery endpoints (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`) to be served at the **root domain**. Supabase Functions serve routes under `/functions/v1/`, which Claude can't discover. Cloudflare Workers serve routes at the root, making full OAuth 2.1 possible.

## What This Server Does

- **One MCP tool**: `hello` — returns "Live long and prosper!"
- **OAuth 2.1 auth**: Full authorization server with DCR (Dynamic Client Registration)
- **Stateless tokens**: KV-backed auth codes and bearer tokens (auto-expiring)
- **Zero dependencies**: Pure Cloudflare Worker — no npm packages needed

## Architecture

```
Claude Console
    │
    ├── POST /mcp ──────────→ 401 + WWW-Authenticate
    │
    ├── GET /.well-known/oauth-protected-resource
    │   └── Returns: authorization server URL
    │
    ├── GET /.well-known/oauth-authorization-server
    │   └── Returns: /authorize, /token, /register endpoints
    │
    ├── POST /register (DCR) ─→ Client registered in KV
    │
    ├── GET /authorize ─────→ User enters API key
    │   └── POST /authorize/complete ─→ Auth code generated, stored in KV
    │       └── Redirect to Claude callback with code
    │
    ├── POST /token ─────────→ Exchanges code for Bearer token (stored in KV)
    │
    └── POST /mcp + Bearer ──→ 200: tools/list, tools/call, etc.
```

## Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up) (free)
- [Node.js](https://nodejs.org/) 16+
- [wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)

## Setup (Step by Step)

### 1. Install wrangler

```bash
npm install -g wrangler
```

### 2. Login to Cloudflare

```bash
wrangler login
```

### 3. Create KV namespace

```bash
wrangler kv namespace create MCP_DATA
```

This outputs a KV namespace ID. Copy it.

### 4. Configure wrangler.toml

Edit `cloudflare-worker/wrangler.toml` — replace the KV namespace ID:

```toml
name = "hello-mcp"
main = "src/worker.ts"
compatibility_date = "2024-12-01"

[[kv_namespaces]]
binding = "MCP_DATA"
id = "YOUR_KV_NAMESPACE_ID_HERE"
```

### 5. Set API key secret

```bash
# Generate a random key
openssl rand -hex 24

# Set it as a Worker secret
wrangler secret put API_KEY
# Paste the generated key when prompted
```

### 6. Deploy

```bash
cd cloudflare-worker
wrangler deploy
```

Your server is now live at `https://hello-mcp.YOUR-SUBDOMAIN.workers.dev`.

## Connecting to Claude Console

1. Open [Claude](https://claude.ai) → **Settings** → **Connectors**
2. Click **"Add custom connector"**
3. Enter URL: `https://hello-mcp.YOUR-SUBDOMAIN.workers.dev/mcp`
4. Click **Add**
5. Claude discovers OAuth automatically — a browser opens
6. Enter your API key when prompted
7. Done! The `hello` tool is now available in Claude

## Endpoints

| Path | Method | Auth | Purpose |
|------|--------|------|---------|
| `/mcp` | POST | Bearer token | MCP JSON-RPC endpoint |
| `/.well-known/oauth-protected-resource` | GET | None | Protected Resource Metadata (RFC 9728) |
| `/.well-known/oauth-authorization-server` | GET | None | OAuth Server Metadata (RFC 8414) |
| `/register` | POST | None | Dynamic Client Registration (DCR) |
| `/authorize` | GET | None | Login page (user enters API key) |
| `/authorize/complete` | POST | API key | Validates key, generates auth code |
| `/token` | POST | Auth code | Exchanges code for Bearer token |
| `/health` | GET | None | Health check |

## Security

- **API key**: Stored as a Cloudflare Worker secret (encrypted, not in code)
- **Auth codes**: Stored in KV with 5-minute TTL (auto-deleted after use)
- **Bearer tokens**: Stored in KV with 1-hour TTL
- **Refresh tokens**: Stored in KV with 30-day TTL
- **Client registrations**: Stored in KV with 1-year TTL

All state is in Cloudflare KV with automatic expiration — no manual cleanup needed.

## Project Structure

```
cloudflare-worker/
├── wrangler.toml          # Cloudflare Worker config + KV binding
└── src/
    └── worker.ts          # MCP server + OAuth 2.1 authorization server

supabase/                  # (Legacy) Supabase Functions version (authless)
├── config.toml
└── functions/
    └── hello-mcp/
        └── index.ts
```

## Extending This Template

To add more tools, edit the `handleMcp` function in `src/worker.ts`:

```typescript
case "tools/list":
  return json({
    jsonrpc: "2.0", id,
    result: {
      tools: [
        {
          name: "hello",
          description: "Returns a greeting",
          inputSchema: { type: "object", properties: {}, required: [] },
        },
        {
          name: "your_tool",
          description: "What your tool does",
          inputSchema: {
            type: "object",
            properties: { param1: { type: "string", description: "..." } },
            required: ["param1"],
          },
        },
      ],
    },
  });

case "tools/call":
  if (params?.name === "your_tool") {
    // Your logic here
    return json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "result" }] } });
  }
```

## Key Learnings

1. **Claude requires well-known endpoints at the root domain** — Supabase Functions can't serve these
2. **Cloudflare Workers are ideal for MCP servers** — routes at root, free tier, KV for state
3. **Claude supports the MCP OAuth 2.1 auth spec** (including DCR) — if discovery endpoints are correctly placed
4. **The MCP endpoint returns 401 + `WWW-Authenticate`** header with `resource_metadata` pointing to the PRM
5. **Claude's OAuth callback URL is `https://claude.ai/api/mcp/auth_callback`**

## License

MIT
