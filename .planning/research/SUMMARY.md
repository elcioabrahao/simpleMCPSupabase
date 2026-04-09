# Project Research Summary

**Project:** simpleMCPSupabase
**Domain:** MCP Server on Supabase Edge Functions
**Researched:** 2026-04-09
**Confidence:** HIGH

## Executive Summary

This project is a minimal MCP (Model Context Protocol) server deployed as a Supabase Edge Function — a template for connecting Claude's MCP connector to custom tools hosted on Supabase's serverless platform. The MCP protocol uses JSON-RPC 2.0 over Streamable HTTP transport, and Claude's connector only supports the **tools** capability (not resources, prompts, or server-initiated requests). This significantly narrows scope.

The recommended approach is a **single-file Deno function** using `Deno.serve()` directly (no framework), the **WebStandard** transport from the MCP SDK v1.29.0 (not the Node.js wrapper), running in **stateless mode** (no session management), authenticated via a simple **Bearer token** (no OAuth). The Supabase gateway's JWT verification must be explicitly disabled (`verify_jwt = false`) or it will block all MCP requests before they reach the function. This is the #1 deployment pitfall.

The biggest risk is **protocol compliance** — Claude's connector silently fails if the MCP lifecycle handshake (`initialize` → `initialized` → operation) is malformed, if the wrong transport is selected, or if response formats don't match the spec exactly. Cold starts on Supabase's free tier can also cause the initial handshake to timeout. All of these are preventable with careful implementation and testing with MCP Inspector before connecting to Claude.

## Key Findings

### Recommended Stack

**Core technologies:**
- **`@modelcontextprotocol/sdk` v1.29.0**: Official Anthropic SDK; latest stable (Mar 30, 2026). v2 is pre-alpha — do NOT use.
- **`zod` ^3.25 or ^4.0**: Schema validation, required peer dependency of MCP SDK.
- **Deno (Supabase Edge Runtime)**: Native runtime for Supabase Functions; TypeScript-first; Web Standard APIs.

**Critical detail:** Import `WebStandardStreamableHTTPServerTransport` from `npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js` — NOT the Node.js `StreamableHTTPServerTransport` which uses Express and will fail on Deno.

**What to avoid:** Express/Oak/Hono frameworks, SSE transport (deprecated), full OAuth flow, stateful session management, MCP SDK v2.

*Full details: [STACK.md](./STACK.md)*

### Expected Features

**Must have (P1 — Claude connector requires these):**
- Streamable HTTP transport with POST endpoint
- Bearer token authentication (`Authorization: Bearer <token>`)
- `initialize` handler — returns protocol version, capabilities, server info
- `notifications/initialized` handler — acknowledges with 202
- `tools/list` handler — returns tool definitions with name, description, inputSchema
- `tools/call` handler — executes tool, returns `{content: [{type: "text", text: "..."}], isError: false}`
- `ping` handler — responds with empty result
- JSON-RPC 2.0 error responses (-32601, -32602, -32603)
- CORS headers (including `mcp-session-id` and `mcp-protocol-version`)
- `MCP-Protocol-Version` header handling

**Should have (P2 — template quality):**
- Multiple tool definitions (2-3 tools showing routing pattern)
- `isError: true` error handling for tool execution failures
- Health check endpoint
- Deploy script and README

**Defer (v2+):**
- OAuth 2.1, Resources, Prompts, SSE streaming, session management

*Full details: [FEATURES.md](./FEATURES.md)*

### Architecture Approach

Single-file Deno function at `supabase/functions/hello-mcp/index.ts`. Request pipeline: HTTP request → method check (POST only) → Bearer token auth → JSON-RPC parse → method dispatch → response. Each request creates a fresh server instance (stateless). No frameworks, no SDK (hand-rolled JSON-RPC dispatcher, ~50 lines). The MCP SDK IS recommended (contradicts an earlier architecture note) — it provides `McpServer` and `WebStandardStreamableHTTPServerTransport` which handle protocol details correctly.

**Major components:**
1. **HTTP Handler** (`Deno.serve`) — accepts requests, validates method, delegates to auth
2. **Auth Check** — validates Bearer token against `MCP_API_KEY` env var, returns 401 on failure
3. **MCP Protocol Handler** — creates McpServer + transport per request, handles JSON-RPC dispatch
4. **Tool implementations** — registered via `server.registerTool()`, return content arrays

**File structure:**
```
supabase/
├── config.toml           # verify_jwt = false
├── functions/
│   ├── hello-mcp/
│   │   └── index.ts      # Single entry point
│   └── .env              # Local dev secrets
```

*Full details: [ARCHITECTURE.md](./ARCHITECTURE.md)*

### Critical Pitfalls

1. **Supabase JWT verification blocks MCP requests** — Gateway validates JWTs before function runs. Must set `verify_jwt = false` in config.toml or deploy with `--no-verify-jwt`. This is the #1 "why isn't it working" issue.
2. **Wrong transport import** — `StreamableHTTPServerTransport` is Node.js-only. Must use `WebStandardStreamableHTTPServerTransport` for Deno.
3. **MCP lifecycle handshake failure** — Must implement full `initialize` → `initialized` → operation lifecycle. Missing or malformed responses cause Claude to silently disconnect.
4. **Cold start timeout** — First invocation after idle can take 1-3+ seconds, potentially exceeding Claude's handshake timeout. Keep function lightweight; consider `MCP_TIMEOUT=15000` on Claude side.
5. **CORS missing** — Supabase Functions don't add CORS by default. Browser-based Claude connector sends OPTIONS preflight that will fail without explicit CORS headers.

*Full details: [PITFALLS.md](./PITFALLS.md)*

## Implications for Roadmap

Based on research, a **2-phase** structure is recommended:

### Phase 1: Core MCP Server
**Rationale:** Everything in Phase 1 is interdependent — transport, auth, protocol handler, and tools must work together for any test to succeed. This is the minimum viable MCP server.
**Delivers:** Working MCP server that passes MCP Inspector validation
**Addresses:** All P1 features (transport, auth, initialize, tools/list, tools/call, ping, error responses, CORS)
**Avoids:** Pitfalls 1-3, 5, 6, 7, 8, 9 (JWT, transport, lifecycle, CORS, session, imports, response format, auth logic)
**Stack:** MCP SDK v1.29.0, zod, Deno, WebStandardStreamableHTTPServerTransport, stateless mode
**Architecture:** Single `index.ts` with `Deno.serve()`, Bearer auth, JSON-RPC dispatcher, tool registration

### Phase 2: Deployment & Claude Integration
**Rationale:** After local validation with MCP Inspector, deploy to Supabase and validate with real Claude connector. This phase catches infrastructure-specific issues (cold starts, streaming, JWT config).
**Delivers:** Deployed function connected to Claude
**Addresses:** P2 features (multiple tools, isError handling, health check, deploy script, README)
**Avoids:** Pitfalls 4, 10 (cold start timeout, streaming breaking gateway)
**Uses:** Supabase CLI deploy, `supabase secrets set`, `config.toml`
**Validates:** End-to-end flow: Claude → Supabase → tool execution → response

### Phase Ordering Rationale

- **Transport + Protocol + Auth first:** These are inseparable — you can't test any MCP message without all three. The request pipeline (HTTP → auth → JSON-RPC → dispatch) must be complete end-to-end.
- **Local testing before deploy:** MCP Inspector (`npx @modelcontextprotocol/inspector`) catches protocol errors locally. Deploy only after Inspector validates the lifecycle.
- **Claude integration last:** Claude-specific behaviors (timeout, connector auth flow, response display) can only be tested with the real connector. This is the final validation gate.
- **Two phases, not three:** This project is small enough that three phases would add overhead without benefit. Phase 1 is the "build" phase, Phase 2 is the "validate and polish" phase.

### Research Flags

**No deeper research needed for any phase.** All phases follow well-documented patterns:
- Phase 1: MCP protocol is fully specified; SDK provides correct transport; JSON-RPC is straightforward
- Phase 2: Supabase deployment is standard; Claude connector configuration is documented

**Standard patterns throughout:** This is a template project with no novel domain logic. Implementation is mechanical once the protocol details are understood (which they are, per research).

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All technologies verified via official docs and source code. SDK v1.29.0 confirmed latest stable. WebStandard transport confirmed for Deno via source comments. |
| Features | HIGH | MCP spec (2025-06-18) is definitive. Claude connector capabilities confirmed via Anthropic docs. Feature priorities based on what Claude actually supports. |
| Architecture | HIGH | Supabase Edge Functions pattern is well-documented. `Deno.serve()` with Web Standard APIs is the standard approach. Request pipeline is straightforward. |
| Pitfalls | HIGH | All pitfalls sourced from official docs (MCP spec, Supabase docs, Anthropic docs). `verify_jwt` issue is explicitly documented by Supabase. |

**Overall confidence: HIGH**

All research is based on official documentation, SDK source code, and protocol specifications. No community blogs or inferred patterns. This is a well-understood domain with clear specifications.

### Gaps to Address

- **Supabase free tier cold start performance:** Research confirms cold starts exist but specific timing data for Supabase Functions is not available. Validate during Phase 2 deployment testing.
- **Claude connector timeout default:** The exact timeout value Claude uses for MCP handshake is not publicly documented. Mitigation: use `MCP_TIMEOUT=15000` and keep function lightweight.
- **Zod v3 vs v4 behavior:** SDK supports both but internally uses `zod/v4`. Test which version works without import map issues on Deno.

## Sources

### Primary (HIGH confidence)
- MCP TypeScript SDK v1.x — source code, transport implementations, protocol version support
- MCP Specification 2025-06-18 — transports, lifecycle, tools, authorization
- Supabase Edge Functions docs — Deno.serve(), config.toml, secrets, CORS, auth
- Anthropic MCP Connector docs — transport types, auth headers, timeout config
- Claude Code MCP docs — `claude mcp add`, `.mcp.json`, custom headers

### Secondary (MEDIUM confidence)
- MCP debugging guide — common issues, Inspector tool
- Supabase Postgres connection guide — connection patterns for functions

### Tertiary (LOW confidence)
- None — all findings verified against primary sources

---
*Research completed: 2026-04-09*
*Ready for roadmap: yes*
