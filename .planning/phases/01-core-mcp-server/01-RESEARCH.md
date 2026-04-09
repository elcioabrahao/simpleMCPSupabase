# Phase 1 Research: Core MCP Server

**Phase:** 1 — Core MCP Server
**Researched:** 2026-04-09 (from project-level research)
**Confidence:** HIGH

## Summary

Single-file Deno function at `supabase/functions/hello-mcp/index.ts` using `@modelcontextprotocol/sdk` v1.29.0 with `WebStandardStreamableHTTPServerTransport` (NOT Node.js transport). Stateless mode. Bearer token auth validated in function body. `verify_jwt = false` in config.toml.

## Stack

| Technology | Version | Purpose |
|------------|---------|---------|
| `@modelcontextprotocol/sdk` | 1.29.0 | MCP protocol server + transport |
| `zod` | ^3.25 or ^4.0 | Schema validation (peer dep) |
| Deno | Supabase-managed | Runtime |

## Architecture

- `Deno.serve()` — Web Standard Request/Response
- `McpServer` — register tools
- `WebStandardStreamableHTTPServerTransport` — Deno-compatible transport
- Stateless: `sessionIdGenerator: undefined`
- Fresh server+transport per request

## Key Imports (CRITICAL)

```typescript
import { McpServer } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js';
import { z } from 'npm:zod';
```

NOT `StreamableHTTPServerTransport` (Node.js only).

## File Structure

```
supabase/
├── config.toml                    # verify_jwt = false
├── functions/
│   ├── hello-mcp/
│   │   └── index.ts               # Single entry point
│   └── .env                       # Local dev secrets
```

## Critical Pitfalls (Phase 1)

1. **verify_jwt = false** — Supabase gateway blocks MCP requests without this
2. **Wrong transport import** — must use WebStandard variant for Deno
3. **Missing lifecycle** — initialize → initialized → operation required
4. **Missing CORS** — browser-based Claude connector fails on preflight
5. **Auth before body parse** — validate token first, then process

## Validation

Local test with MCP Inspector:
```bash
npx @modelcontextprotocol/inspector
```

Source: `.planning/research/` (SUMMARY.md, ARCHITECTURE.md, STACK.md, PITFALLS.md, FEATURES.md)
