# Architecture Patterns

**Domain:** MCP Server on Supabase Edge Functions
**Researched:** 2026-04-09

## Recommended Architecture

### System Overview

```
┌─────────────┐     HTTPS      ┌───────────────────┐     Deno Runtime    ┌──────────────────┐
│ Claude.ai / │ ─────────────► │ Supabase Edge     │ ──────────────────► │  Your Function   │
│ Claude      │  POST JSON-RPC │ Gateway (relay)   │                     │  index.ts        │
│ Desktop     │  + Auth Header │                   │                     │                  │
│             │ ◄───────────── │ • Route traffic   │ ◄────────────────── │ • Validate token │
│ (MCP Client)│  JSON-RPC resp │ • JWT validation* │                     │ • Handle MCP     │
│             │  or SSE stream │ • Rate limiting   │                     │ • Return result  │
└─────────────┘                └───────────────────┘                     └──────────────────┘

* With verify_jwt = false, we skip gateway JWT validation and do our own bearer token check
```

### MCP Protocol: How It Works Over HTTP

MCP uses **JSON-RPC 2.0** over **Streamable HTTP transport** (spec version 2025-03-26).

**Single endpoint pattern:** The server exposes ONE HTTP endpoint (e.g., `/mcp`) that handles both POST and GET:

| Method | Purpose | Client Sends | Server Returns |
|--------|---------|-------------|----------------|
| POST | Send JSON-RPC requests/notifications | JSON body (single or batch) | JSON response OR SSE stream |
| GET | Open SSE stream for server→client messages | (none, just opens stream) | SSE `text/event-stream` |

**Key protocol rules:**
- Every JSON-RPC message from client → new HTTP POST
- Client `Accept` header MUST list both `application/json` and `text/event-stream`
- Server can respond with either a single JSON object OR an SSE stream
- Notifications/responses (no `id`) → server returns HTTP 202 Accepted
- Requests (has `id`) → server returns response with matching `id`

### MCP Lifecycle

The protocol defines a mandatory lifecycle for every connection:

```
1. INITIALIZATION
   Client → POST {"method": "initialize", "params": {...}}
   Server → {"result": {"protocolVersion": "2025-03-26", "capabilities": {...}}}
   Client → POST {"method": "notifications/initialized"}  (notification, no id)
   Server → 202 Accepted

2. OPERATION (normal message exchange)
   Client → POST {"method": "tools/list"}     → Server → {"result": {"tools": [...]}}
   Client → POST {"method": "tools/call", ...} → Server → {"result": {"content": [...]}}

3. SHUTDOWN
   Client → DELETE (or just closes connection)
```

**Session management:** Server can assign `Mcp-Session-Id` header on init response. Client must include it on all subsequent requests. For a simple template, we can skip sessions (stateless per-request).

### MCP Messages: JSON-RPC 2.0 Format

```typescript
// Request (client → server)
{
  "jsonrpc": "2.0",
  "id": 1,                    // Required for requests, OMITTED for notifications
  "method": "tools/list",     // RPC method name
  "params": { ... }           // Optional parameters
}

// Response (server → client)
{
  "jsonrpc": "2.0",
  "id": 1,                    // MUST match request id
  "result": { ... }           // Success result
}

// Error Response
{
  "jsonrpc": "2.0",
  "id": 1,
  "error": {
    "code": -32602,           // JSON-RPC error code
    "message": "Unknown tool"
  }
}

// Notification (no id, no response expected)
{
  "jsonrpc": "2.0",
  "method": "notifications/initialized"
}
```

### Tool Definition & Response Format

Tools are registered with a name, description, and JSON Schema input:

```typescript
// tools/list response
{
  "tools": [{
    "name": "hello",
    "description": "Returns a greeting",
    "inputSchema": {
      "type": "object",
      "properties": {},
      "required": []
    }
  }]
}

// tools/call response
{
  "content": [{
    "type": "text",
    "text": "Live long and prosper!"
  }],
  "isError": false
}
```

## Supabase Edge Functions: HTTP Layer

### How Deno.serve() Works

Supabase Functions are Deno TypeScript files that export a handler via `Deno.serve()`:

```typescript
Deno.serve(async (req: Request): Promise<Response> => {
  // req is a standard Web API Request object
  // Return a standard Web API Response object
  return new Response("Hello!", { status: 200 });
});
```

**This is the standard Web Fetch API** — same as Cloudflare Workers, Deno Deploy, etc. No Express, no Oak needed.

### Request Object Properties

```typescript
req.method          // "POST", "GET", "DELETE", etc.
req.url             // Full URL string
req.headers         // Headers object (case-insensitive get)
req.json()          // Parse body as JSON (returns Promise)
req.text()          // Parse body as text
```

### Response Construction

```typescript
// Simple text
new Response("Hello", { status: 200, headers: { "Content-Type": "text/plain" } })

// JSON
Response.json({ hello: "world" }, { status: 200 })

// SSE (for streaming)
new Response(readableStream, {
  headers: {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
  }
})
```

### Supabase Gateway Auth Behavior

**CRITICAL:** By default, Supabase's edge gateway validates JWTs before your function runs. For our custom bearer token auth, we need to **disable this** in `supabase/config.toml`:

```toml
[functions.hello-mcp]
verify_jwt = false
```

Without this, the gateway rejects requests that don't carry a valid Supabase JWT — which Claude's connector won't have.

### Environment Variables

Available in every function:
- `Deno.env.get('SUPABASE_URL')` — Project API URL
- `Deno.env.get('SUPABASE_ANON_KEY')` — Public anon key
- `Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')` — Admin key (bypasses RLS)
- `Deno.env.get('MCP_API_KEY')` — Custom secret we set via `supabase secrets set`

## Auth Flow: Claude → MCP Server

### How Claude's MCP Connector Sends Auth

Claude supports remote MCP servers via URL configuration. When configured:

1. User enters the MCP server URL in Claude settings (e.g., `https://xxx.supabase.co/functions/v1/hello-mcp`)
2. User provides authentication details — Claude supports:
   - **OAuth 2.0** (full flow with redirect)
   - **Custom headers** (API key / Bearer token)
3. For our use case: Claude sends `Authorization: Bearer <your-api-key>` on every HTTP request

### Auth Validation Flow

```
┌──────────┐                              ┌────────────────────┐
│ Claude   │  POST /hello-mcp             │ Supabase Gateway   │
│          │  Authorization: Bearer xyz    │                    │
│          │  Content-Type: application/json│ verify_jwt=false  │
│          │  Accept: application/json,    │ → passes through   │
│          │         text/event-stream     │                    │
│          │  Body: {jsonrpc...}           │                    │
└──────────┘                              └────────┬───────────┘
                                                   │
                                          ┌────────▼───────────┐
                                          │ Your Function      │
                                          │                    │
                                          │ 1. Extract token   │
                                          │    from header     │
                                          │ 2. Compare with    │
                                          │    MCP_API_KEY     │
                                          │ 3. If match → serve│
                                          │ 4. If no → 401     │
                                          └────────────────────┘
```

**Token validation code (inside the function):**
```typescript
const authHeader = req.headers.get("Authorization");
const token = authHeader?.replace("Bearer ", "");
const expectedKey = Deno.env.get("MCP_API_KEY");

if (!token || token !== expectedKey) {
  return Response.json(
    { error: "Unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": "Bearer" } }
  );
}
```

## Recommended File Structure

```
supabase/
├── config.toml                    # Function config (verify_jwt = false)
├── functions/
│   ├── hello-mcp/
│   │   └── index.ts               # Single entry point — the MCP server
│   └── .env                       # Local dev secrets (MCP_API_KEY=...)
```

That's it. One file. No `import_map.json` needed if we don't use npm packages.

### Why Single File

- Template purpose: simplicity matters more than modularity
- One MCP tool ("hello") — no need for separate tool registry
- Deno supports URL imports directly — no package manager for `@modelcontextprotocol/sdk` if we hand-roll JSON-RPC
- JSON-RPC handling is straightforward enough to write manually (~50 lines)

### If Growing Later

```
supabase/functions/hello-mcp/
├── index.ts              # Entry point (Deno.serve)
├── router.ts             # JSON-RPC method dispatcher
├── tools/
│   ├── hello.ts          # Tool implementation
│   └── registry.ts       # Tool definitions list
└── auth.ts               # Token validation
```

## Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| **HTTP Handler** (`Deno.serve`) | Accept HTTP requests, route to MCP handler | Supabase Gateway |
| **Auth Check** | Validate Bearer token against env var | HTTP Handler |
| **MCP Protocol Handler** | Parse JSON-RPC, dispatch to correct method, format response | Auth Check → Tool |
| **Tool: hello** | Return "Live long and prosper!" text content | MCP Protocol Handler |

### Request Processing Pipeline

```
HTTP Request
  → Method check (POST/GET/DELETE)
    → Auth check (Bearer token validation)
      → JSON-RPC parse
        → Method dispatch:
            initialize     → Return capabilities
            tools/list     → Return tool definitions
            tools/call     → Execute tool, return result
            notifications/* → Return 202 (no body)
            *              → Return method-not-found error
          → Format JSON-RPC response
            → Return HTTP Response
```

## Patterns to Follow

### Pattern 1: JSON-RPC Dispatcher

**What:** A simple switch/map that routes JSON-RPC `method` strings to handler functions.
**When:** Any MCP server — this is the core architectural pattern.
**Example:**

```typescript
type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: string | number;
  method: string;
  params?: Record<string, unknown>;
};

type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
};

async function handleMCP(body: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  const { method, id, params } = body;

  // Notifications (no id) → no response body
  if (id === undefined) {
    return null; // Return 202
  }

  switch (method) {
    case "initialize":
      return { jsonrpc: "2.0", id, result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "hello-mcp", version: "1.0.0" } } };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: [HELLO_TOOL_DEF] } };
    case "tools/call":
      return { jsonrpc: "2.0", id, result: await executeTool(params) };
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}
```

### Pattern 2: Auth-First Request Handling

**What:** Validate auth before parsing/processing any request body.
**When:** Always — prevents leaking information about valid methods to unauthenticated callers.
**Example:**

```typescript
Deno.serve(async (req) => {
  // Auth first, before any body parsing
  if (!validateAuth(req)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only parse body after auth passes
  const body = await req.json();
  // ... handle MCP
});
```

### Pattern 3: Supabase Secrets for Configuration

**What:** Use `supabase secrets set` for all sensitive config, accessed via `Deno.env.get()`.
**When:** Any secret, key, or credential — never hardcode.
**Example:**

```bash
# Set secret
supabase secrets set MCP_API_KEY=your-secret-key-here

# Use in code
const apiKey = Deno.env.get("MCP_API_KEY");
```

## Anti-Patterns to Avoid

### Anti-Pattern 1: Using Oak/Express for HTTP Handling

**What:** Adding a web framework like Oak or Hono on top of `Deno.serve()`.
**Why bad:** Supabase Functions already provides `Deno.serve()` with full Web Fetch API. Adding a framework adds cold start time, complexity, and a dependency for zero benefit on a single-endpoint server.
**Instead:** Use `Deno.serve()` directly. The Web Fetch API (`Request`/`Response`) is sufficient.

### Anti-Pattern 2: Validating Auth After Parsing Body

**What:** Reading and parsing the JSON body before checking the auth token.
**Why bad:** Wastes CPU on unauthenticated requests. May expose timing information about valid vs invalid methods.
**Instead:** Check auth header first. Return 401 immediately if invalid.

### Anti-Pattern 3: Using the MCP TypeScript SDK

**What:** Importing `@modelcontextprotocol/sdk` in a Supabase Function.
**Why bad:** The SDK is designed for Node.js stdio servers. It won't work cleanly in Deno without an import map, and the Streamable HTTP transport it provides assumes more infrastructure than we need. For a single-tool template, hand-rolling JSON-RPC is ~50 lines and far more transparent.
**Instead:** Hand-roll the JSON-RPC handling. It's simple, has zero dependencies, and makes the protocol mechanics visible.

### Anti-Pattern 4: Keeping State Between Requests

**What:** Storing session data in module-level variables.
**Why bad:** Supabase Functions are stateless — instances are created and destroyed per-request (or at the gateway's discretion). Module-level state doesn't persist reliably.
**Instead:** Treat each request as independent. If you need sessions later, use the `Mcp-Session-Id` header with external storage (e.g., Supabase KV or Redis).

## Scalability Considerations

| Concern | At 100 requests/day | At 10K requests/day | At 1M requests/day |
|---------|--------------------|--------------------|--------------------|
| Auth | Direct string compare is fine | Direct string compare is fine | Consider HMAC or JWT for key rotation |
| State | Stateless per-request | Stateless per-request | Stateless + external session store |
| Tools | Single tool, inline | Module per tool | Tool registry with dynamic loading |
| Cold starts | Acceptable (~50ms) | May want keep-alive | Consider dedicated compute |

## Build Order Implications

Based on this architecture, the build order should be:

1. **JSON-RPC handler skeleton** — Parse requests, return capability responses (initialize, tools/list)
2. **Auth middleware** — Bearer token validation
3. **Tool execution** — The `tools/call` handler with "hello" response
4. **Supabase deployment config** — `config.toml` with `verify_jwt = false`
5. **Environment setup** — Secrets, `.env` for local dev
6. **Integration testing** — Curl the function, verify JSON-RPC responses
7. **Claude connector config** — Wire up in Claude settings

## Sources

- MCP Specification 2025-03-26: https://modelcontextprotocol.io/specification/2025-03-26/basic
- MCP Transports (Streamable HTTP): https://modelcontextprotocol.io/specification/2025-03-26/basic/transports
- MCP Tools: https://modelcontextprotocol.io/docs/concepts/tools
- MCP Authorization: https://modelcontextprotocol.io/specification/2025-03-26/basic/authorization
- Supabase Edge Functions: https://supabase.com/docs/guides/functions
- Supabase Function Auth: https://supabase.com/docs/guides/functions/auth
- Supabase Function Configuration: https://supabase.com/docs/guides/functions/function-configuration
- Supabase Secrets: https://supabase.com/docs/guides/functions/secrets
- Claude MCP support: https://claude.ai/product (supports remote MCP via custom connectors)
- MCP Clients list: https://modelcontextprotocol.io/clients

**Confidence:** HIGH — All core architecture decisions based on official MCP spec (2025-03-26) and official Supabase documentation. Auth approach (bearer token via custom headers) confirmed supported by Claude's remote MCP connector feature.
