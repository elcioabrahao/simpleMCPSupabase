# HelloElcio MCP Server

A minimal MCP (Model Context Protocol) server template using Supabase Functions, designed to connect with Claude Console. This project serves as a starting point for building MCP-compatible tools on Supabase's serverless platform.

## Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) installed
- A [Supabase](https://supabase.com) account
- A [Claude](https://claude.ai) account with Console access
- [Deno](https://deno.land) (bundled with Supabase CLI)

## Quick Start

```bash
# Clone the repository
git clone https://github.com/your-org/simpleMCPSupabase.git
cd simpleMCPSupabase

# Log in to Supabase
supabase login

# Link to the existing project (or create a new one)
supabase link --project-ref nuuypurumnjddlegljct
```

> **Creating a new project?** Replace the project ref with your own, and the deployment URL throughout this README will change accordingly.

## Local Development

1. Start the local Supabase stack:

   ```bash
   supabase start
   ```

2. Serve the function locally:

   ```bash
   supabase functions serve hello-mcp
   ```

3. Test with curl:

   ```bash
   curl -X POST http://127.0.0.1:54321/functions/v1/hello-mcp \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer test-key" \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'
   ```

   Expected response: JSON-RPC 2.0 with `serverInfo.name = "hello-mcp"`

## Deployment

1. Deploy the function to Supabase:

   ```bash
   supabase functions deploy hello-mcp
   ```

2. Set the authentication secret:

   ```bash
   supabase secrets set MCP_API_KEY=<your-secure-key>
   ```

   > **Never commit actual secret values.** Use a strong, random key.

3. Verify the deployed endpoint:

   ```bash
   curl -X POST https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <your-MCP_API_KEY>" \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'
   ```

## Claude Console Configuration

To connect this MCP server to Claude:

1. Go to **Claude Console** → **Settings** → **Connectors** → **MCP Servers**
2. Add a new MCP server with these values:
   - **Name:** `HelloElcio`
   - **URL:** `https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp`
   - **Authorization:** Bearer Token
   - **Token:** `<your MCP_API_KEY value>`
3. Save and wait for the connection to establish
4. In a Claude conversation, the `hello` tool should now be available
5. Invoke the tool — you should receive: **"Live long and prosper!"**

## Environment Variables

| Variable | Description | Set via |
|----------|-------------|---------|
| `MCP_API_KEY` | Bearer token for MCP authentication | `supabase secrets set MCP_API_KEY=<value>` |

## Project Structure

```
supabase/
├── config.toml                    # Function config (verify_jwt = false)
└── functions/
    ├── hello-mcp/
    │   └── index.ts               # MCP server implementation
    └── .env                       # Local dev secrets (gitignored)
```

## How It Works

This server implements the MCP (Model Context Protocol) using a hand-rolled JSON-RPC 2.0 handler. The official MCP SDK was avoided due to Deno compatibility issues with its npm imports.

**Key design choices:**

- **Hand-rolled protocol** — Direct JSON-RPC parsing instead of SDK dependency
- **Stateless** — Each request creates a fresh server instance; no session tracking
- **Supabase Edge Functions** — Deno runtime on Supabase's serverless platform
- **Custom auth** — Bearer token validated before any JSON-RPC processing

**Supported methods:**

| Method | Description |
|--------|-------------|
| `initialize` | MCP handshake — returns server capabilities |
| `tools/list` | Lists available tools (just `hello`) |
| `tools/call` | Invokes a tool — `hello` returns "Live long and prosper!" |
| `ping` | Health check |

**CORS:** Enabled for cross-origin requests from Claude's browser connector. Headers include `authorization`, `mcp-session-id`, and `mcp-protocol-version`.

## License

MIT
