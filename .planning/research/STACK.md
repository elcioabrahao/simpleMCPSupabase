# Technology Stack — MCP Server on Supabase Functions

**Domain:** MCP (Model Context Protocol) server deployed as Supabase Edge Function
**Researched:** 2026-04-09
**Confidence:** HIGH

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `@modelcontextprotocol/sdk` | `1.29.0` | MCP protocol implementation (server + transport) | Official Anthropic SDK; latest stable (Mar 30, 2026). v2 is pre-alpha — do NOT use yet. |
| `zod` | `^3.25` or `^4.0` | Schema validation for tool inputs/outputs | Required peer dependency of MCP SDK. Both v3.25+ and v4 work; SDK imports `zod/v4` internally. |
| Deno (Supabase Edge Runtime) | Latest (Supabase-managed) | Runtime environment for Edge Functions | Native to Supabase Functions; TypeScript-first; Web Standard APIs. |

### Critical Import Detail: `WebStandardStreamableHTTPServerTransport`

The MCP SDK ships two transport implementations:

1. **`StreamableHTTPServerTransport`** — Node.js HTTP wrapper (uses Express, `IncomingMessage`/`ServerResponse`). **NOT for Deno.**
2. **`WebStandardStreamableHTTPServerTransport`** — Core implementation using Web Standard `Request`/`Response` APIs. **This is what you use on Deno.** Source comment confirms: *"For web-standard environments (Cloudflare Workers, Deno, Bun), use `WebStandardStreamableHTTPServerTransport` directly."*

```typescript
// ✅ CORRECT for Supabase Functions (Deno)
import { McpServer } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js';
import { z } from 'npm:zod';

// ❌ WRONG — this uses Node.js HTTP and will fail on Deno
import { StreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/streamableHttp.js';
```

### Transport Selection: Stateless Mode

Supabase Functions are **stateless** — each invocation is a fresh execution. The MCP transport must match:

```typescript
const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined, // Stateless mode — no sessions
});
```

Stateless mode means:
- No `Mcp-Session-Id` headers generated or validated
- No session state between requests
- Each POST creates a fresh server+transport, handles the request, then cleans up
- GET and DELETE return 405 (not applicable in stateless mode)
- Perfect fit for serverless/edge function architecture

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| None additional | — | — | The project explicitly minimizes external dependencies. The MCP SDK + zod are the only npm packages needed. |

### Supabase Edge Functions Pattern

Edge Functions use `Deno.serve()` with Web Standard `Request`/`Response`:

```typescript
Deno.serve(async (req: Request): Promise<Response> => {
  // 1. Validate Bearer token from Authorization header
  const authHeader = req.headers.get('Authorization');
  if (authHeader !== `Bearer ${Deno.env.get('MCP_API_KEY')}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 2. Only POST is supported in stateless mode
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }),
      { status: 405, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 3. Create fresh server + transport per request
  const server = new McpServer({ name: 'HelloElcio', version: '1.0.0' });
  server.registerTool('hello', { description: 'Responds with a greeting' }, async () => ({
    content: [{ type: 'text', text: 'Live long and prosper!' }],
  }));

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  const response = await transport.handleRequest(req);
  
  // 4. Cleanup
  await server.close();
  await transport.close();
  
  return response;
});
```

## Claude MCP Connector Configuration

Claude Code (and claude.ai) connects via `claude mcp add` with custom auth headers:

```bash
claude mcp add --transport http helloelcio \
  --header "Authorization: Bearer YOUR_MCP_API_KEY" \
  https://your-project.supabase.co/functions/v1/helloelcio
```

Or in `.mcp.json`:
```json
{
  "mcpServers": {
    "helloelcio": {
      "type": "http",
      "url": "https://your-project.supabase.co/functions/v1/helloelcio",
      "headers": {
        "Authorization": "Bearer ${MCP_API_KEY}"
      }
    }
  }
}
```

**Auth requirements confirmed:**
- Claude's MCP connector supports custom `Authorization: Bearer <token>` headers natively
- No OAuth flow needed — simple bearer token is sufficient
- The `--header` flag passes headers on every request
- Environment variable expansion (`${VAR}`) works in `.mcp.json`

### MCP Protocol Version

- **Current protocol version:** `2025-06-18` (latest as of SDK v1.29.0)
- The SDK handles version negotiation automatically during initialization
- Claude's connector sends `MCP-Protocol-Version` header on subsequent requests
- SDK v1.29.0 supports protocol versions: `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`

## Deployment

```bash
# Set secrets
supabase secrets set MCP_API_KEY=your-secret-key

# Deploy
supabase functions deploy helloelcio

# Local development
supabase functions serve helloelcio --env-file .env.local
```

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `@modelcontextprotocol/sdk` v2 (main branch) | Pre-alpha, unstable, breaking changes expected | v1.x (v1.29.0) — stable, production-ready |
| `StreamableHTTPServerTransport` | Node.js-only (uses Express, `IncomingMessage`/`ServerResponse`) | `WebStandardStreamableHTTPServerTransport` — Web Standard APIs, works on Deno |
| Express / Oak / Hono | Unnecessary framework overhead; Deno.serve() is sufficient | Raw `Deno.serve()` with `WebStandardStreamableHTTPServerTransport` |
| SSE transport (HTTP+SSE) | Deprecated since MCP protocol 2025-03-26 | Streamable HTTP transport |
| Full OAuth2 flow | Overkill for template; adds complexity | Simple Bearer token auth (Claude connector supports it natively) |
| Stateful session management | Supabase Functions are stateless; sessions don't survive cold starts | Stateless mode (`sessionIdGenerator: undefined`) |

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| `WebStandardStreamableHTTPServerTransport` | `StreamableHTTPServerTransport` (Node.js wrapper) | If deploying to Node.js/Express (not Deno) |
| Stateless mode | Stateful with external session store (Redis/KV) | If you need server-initiated notifications or long-running sessions |
| Bearer token auth | OAuth 2.0 (built-in SDK support) | If building multi-user SaaS where each user authenticates separately |
| Deno `npm:` specifiers | `import_map.json` | If you prefer centralized dependency management across multiple functions |
| zod v3.25+ | zod v4 | Both work; v4 is newer API. Use whichever your existing codebase uses. |

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| `@modelcontextprotocol/sdk@1.29.0` | `zod@^3.25` or `zod@^4.0` | Required peer dep. SDK internally uses `zod/v4` but supports both. |
| `@modelcontextprotocol/sdk@1.29.0` | Deno (any recent version) | Via `npm:` specifier. Uses Web Standard APIs. |
| `@modelcontextprotocol/sdk@1.29.0` | Supabase Edge Runtime | Fully compatible; runtime is Deno-compatible. |

## Confidence Assessment

| Area | Confidence | Evidence |
|------|------------|----------|
| MCP SDK version & stability | HIGH | Verified: v1.29.0 is latest stable (GitHub releases, Mar 30 2026). v2 explicitly marked pre-alpha. |
| WebStandard transport for Deno | HIGH | Verified: Source code comment + architecture (`streamableHttp.ts` wraps `webStandardStreamableHttp.ts`) |
| Stateless mode for serverless | HIGH | Verified: Source code explicitly checks `sessionIdGenerator === undefined` for stateless behavior |
| Claude connector bearer auth | HIGH | Verified: Claude Code docs show `--header "Authorization: Bearer token"` support |
| Deno npm: specifier support | HIGH | Verified: Supabase docs show `npm:` imports in Edge Functions |
| Protocol version support | HIGH | Verified: SDK `SUPPORTED_PROTOCOL_VERSIONS` array in source code |

## Sources

- [MCP TypeScript SDK GitHub (v1.x branch)](https://github.com/modelcontextprotocol/typescript-sdk/tree/v1.x) — package.json, source code, examples
- [MCP Spec — Transports](https://modelcontextprotocol.io/docs/concepts/transports) — Streamable HTTP spec, protocol version headers
- [Claude Code MCP docs](https://docs.anthropic.com/en/docs/claude-code/mcp) — connector configuration, auth headers
- [Supabase Edge Functions docs](https://supabase.com/docs/guides/functions) — Deno.serve() pattern, npm: imports
- SDK source: `src/server/streamableHttp.ts` — confirms WebStandard wrapper architecture
- SDK source: `src/server/webStandardStreamableHttp.ts` — confirms handleRequest returns `Response` (Web Standard)

---
*Stack research for: MCP Server on Supabase Functions*
*Researched: 2026-04-09*
