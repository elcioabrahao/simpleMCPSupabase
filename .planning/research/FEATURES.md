# Feature Research

**Domain:** MCP Server (Model Context Protocol) on Supabase Functions
**Researched:** 2026-04-09
**Confidence:** HIGH

Sources: MCP specification (2025-06-18), Anthropic MCP connector docs (mcp-client-2025-11-20), official MCP server building guide.

## Feature Landscape

### Table Stakes (Claude MCP Connector Requires These)

Without these, Claude's MCP connector **cannot connect** to the server.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Streamable HTTP transport** | Claude connector requires HTTP (not stdio). Server must expose a single endpoint accepting POST + optionally GET. | MEDIUM | Supabase Functions are HTTP-native. Must handle `Content-Type: application/json` requests and return either JSON or SSE. |
| **`initialize` handler** | MCP lifecycle requires client→server `initialize` request as first interaction. Server must respond with protocol version, capabilities, and server info. | LOW | Return `protocolVersion`, `capabilities.tools: {listChanged: true}`, `serverInfo: {name, version}`. |
| **`notifications/initialized` handler** | Client sends this after receiving initialize response. Server must accept it (return 202 Accepted). | LOW | Just acknowledge — no body needed. |
| **`tools/list` handler** | Claude discovers available tools by calling `tools/list`. Must return array of tool definitions. | LOW | Each tool: `name` (string), `description` (string), `inputSchema` (JSON Schema object). |
| **`tools/call` handler** | Claude invokes tools via `tools/call` with `name` and `arguments`. Must return tool result. | MEDIUM | Route by tool name, execute logic, return `{content: [{type: "text", text: "..."}], isError: false}`. |
| **JSON-RPC 2.0 compliance** | All messages must follow JSON-RPC 2.0 format with `jsonrpc: "2.0"`, `id`, `method`, `params`. | LOW | Request/response matching via `id` field. |
| **Bearer token authentication** | Claude connector sends `authorization_token` as `Authorization: Bearer <token>` header. Server must validate before processing any MCP request. | LOW | Compare against env var `MCP_API_KEY`. Return 401 on mismatch. |
| **`ping` handler** | Either party can send `ping` to check connection health. Claude connector may use this. | LOW | Respond with `{result: {}}` immediately. |
| **Proper error responses** | Unknown tools, invalid arguments, server errors must return JSON-RPC errors with appropriate codes. | LOW | `-32602` for invalid params, `-32601` for unknown method, `-32603` for internal errors. |
| **`MCP-Protocol-Version` header support** | HTTP clients send this header on all requests after initialization. Server should handle version negotiation. | LOW | Accept header, respond with negotiated version. Default to `2025-03-26` if missing (per spec). |
| **HTTP status code handling** | POST with notification/response → 202 Accepted. POST with request → JSON response or SSE stream. Auth failure → 401. | LOW | Standard HTTP response codes per MCP transport spec. |

### Differentiators (Better Template Value)

Features that make this template more useful for future MCP projects.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Multiple tool definitions** | Template shows how to register 2-3 tools (not just one), demonstrating the routing pattern. | LOW | Keep one "hello" tool + one example that takes parameters. Shows `inputSchema` with required fields. |
| **Tool result content types (text)** | Return structured text results showing the MCP content format clearly. | LOW | Template already returns text. Document the format for adding image/audio/resource types later. |
| **`isError: true` error handling** | Show how tool execution errors differ from protocol errors. Demonstrates graceful failure. | LOW | Catch exceptions in tool execution, return `{isError: true, content: [{type: "text", text: "error msg"}]}`. |
| **Environment variable configuration** | All secrets (Supabase URL, anon key, MCP API key) in env vars. Template-ready for deployment. | LOW | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MCP_API_KEY` — standard Supabase Functions pattern. |
| **CORS headers** | Supabase Functions need CORS for browser-based MCP clients. | LOW | Set `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers`, handle OPTIONS preflight. |
| **Health check endpoint** | Separate `/health` or response to unauthenticated requests showing server status. Useful for monitoring. | LOW | Before auth check, respond to requests without MCP structure with a simple status JSON. |
| **Structured JSON-RPC router** | Clean dispatch by `method` field. Template shows extensible pattern for adding new methods. | MEDIUM | Central dispatcher that routes `initialize`, `tools/list`, `tools/call`, `ping` to handlers. |
| **Supabase Functions deployment script** | One-command deploy via `supabase functions deploy`. | LOW | Include `supabase/config.toml` and deploy instructions in README. |

### Anti-Features (Deliberately NOT Build)

Features that seem good but wrong for a simple template.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Full OAuth 2.1 flow** | MCP spec defines comprehensive OAuth authorization. | Massive complexity (PKCE, dynamic client registration, token refresh, well-known endpoints). Claude connector supports simple `authorization_token` — no OAuth needed. | Simple bearer token validation. Users add OAuth later if needed. |
| **MCP Resources** | Spec defines resources as server capability. | Claude MCP connector does NOT support resources — only tools. Building resources adds complexity with zero Claude benefit. | Add when Claude supports resources, or when building for non-Claude clients. |
| **MCP Prompts** | Spec defines prompts as server capability. | Claude MCP connector does NOT support prompts. Same issue as resources. | Add when Claude supports prompts. |
| **SSE streaming responses** | Spec allows SSE for streaming multiple messages. | Supabase Functions return single responses. SSE requires keeping connection open, complex with serverless. JSON responses are simpler and sufficient for tool calls. | Use JSON responses. Add SSE later if streaming tool results becomes necessary. |
| **Session management** | Spec defines `Mcp-Session-Id` header for stateful sessions. | Adds complexity (session storage, expiration, cleanup). Stateless functions work fine for single-tool template. | Keep stateless. Add sessions when building multi-step workflows. |
| **Server-initiated requests** | Spec allows server→client requests (sampling, elicitation). | Claude connector does NOT support server-initiated requests. Only client→server tool calls work. | Skip entirely. |
| **`logging` capability** | Spec defines structured logging via `notifications/message`. | Not required by Claude connector. Adds noise to template. | Use standard console.error() for server-side debugging. |
| **`completions` capability** | Spec defines argument autocompletion. | Not required by Claude connector. Niche feature. | Skip. |
| **MCP SDK usage** | Official SDKs exist for TypeScript, Python, etc. | Supabase Functions run Deno. The MCP TypeScript SDK targets Node.js. Using it adds dependency complexity and potential incompatibility. | Hand-roll the JSON-RPC handler (~50 lines). Simpler, no deps, Deno-native. |
| **Structured content / outputSchema** | Newer MCP spec supports `structuredContent` and `outputSchema` for tools. | Advanced feature. Adds JSON Schema definition complexity. Text content is sufficient for template. | Document as future enhancement. |

## Feature Dependencies

```
[Streamable HTTP transport]
    └──requires──> [JSON-RPC 2.0 compliance]
                       └──requires──> [initialize handler]
                                          └──requires──> [capabilities declaration]
    └──requires──> [Bearer token authentication]
    └──requires──> [HTTP status code handling]

[tools/list handler]
    └──requires──> [Tool definitions (name, description, inputSchema)]

[tools/call handler]
    └──requires──> [tools/list handler] (tools must be defined before calling)
    └──requires──> [JSON-RPC 2.0 compliance]
    └──requires──> [Proper error responses]

[Multiple tool definitions] ──enhances──> [tools/list handler]
[Tool result content types] ──enhances──> [tools/call handler]
[isError error handling] ──enhances──> [tools/call handler]
[Structured JSON-RPC router] ──enhances──> [All handlers]
```

### Dependency Notes

- **Transport before everything:** The HTTP endpoint is the entry point. Without it, no MCP messages arrive.
- **Auth before MCP processing:** Bearer token check must happen before any JSON-RPC handling. Reject early.
- **Initialize before tools/list:** Protocol requires successful initialize handshake before any other requests.
- **Tool definitions before tool calls:** `tools/list` must return definitions before Claude can call them via `tools/call`.
- **Error handling is cross-cutting:** Both protocol errors (wrong method, bad JSON) and tool errors (execution failure) need handling.

## MVP Definition

### Launch With (v1)

Minimum to connect Claude Console MCP connector to a Supabase Function.

- [ ] Single HTTP endpoint (Supabase Function) accepting POST requests — entry point for all MCP communication
- [ ] Bearer token auth check — reject requests without valid `Authorization: Bearer <token>` with 401
- [ ] `initialize` handler — return protocol version, capabilities (`tools: {listChanged: true}`), server info
- [ ] `notifications/initialized` handler — acknowledge with 202 Accepted
- [ ] `tools/list` handler — return at least one tool definition with name, description, inputSchema
- [ ] `tools/call` handler — execute tool, return `{content: [{type: "text", text: "..."}]}`
- [ ] `ping` handler — respond with empty result
- [ ] JSON-RPC error responses for unknown methods/tools — `-32601` method not found, `-32602` invalid params
- [ ] Environment variables for secrets — `MCP_API_KEY`
- [ ] CORS headers for browser-based clients
- [ ] README with setup + Claude connector configuration steps

### Add After Validation (v1.x)

- [ ] Multiple tool definitions — demonstrate routing pattern with 2-3 tools
- [ ] Tool execution error handling — `isError: true` for caught exceptions
- [ ] Health check endpoint — respond before auth for monitoring
- [ ] Deploy script — `supabase functions deploy` one-liner

### Future Consideration (v2+)

- [ ] OAuth 2.1 authorization — only if sharing server publicly
- [ ] Resources capability — when Claude supports it
- [ ] Prompts capability — when Claude supports it
- [ ] SSE streaming — when streaming tool results is needed
- [ ] Session management — when building stateful multi-step workflows
- [ ] MCP SDK integration — when Deno compatibility improves

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| HTTP endpoint + JSON-RPC router | HIGH | MEDIUM | P1 |
| Bearer token auth | HIGH | LOW | P1 |
| initialize + initialized handlers | HIGH | LOW | P1 |
| tools/list handler | HIGH | LOW | P1 |
| tools/call handler | HIGH | MEDIUM | P1 |
| ping handler | MEDIUM | LOW | P1 |
| Error responses (JSON-RPC) | HIGH | LOW | P1 |
| CORS headers | MEDIUM | LOW | P1 |
| Multiple tools | MEDIUM | LOW | P2 |
| isError handling | MEDIUM | LOW | P2 |
| Health check | LOW | LOW | P2 |
| Deploy script | LOW | LOW | P2 |
| OAuth 2.1 | LOW | HIGH | P3 |
| Resources/Prompts | LOW | MEDIUM | P3 |

**Priority key:**
- P1: Must have for Claude MCP connector to work
- P2: Should have for good template quality
- P3: Nice to have, future consideration

## What Claude MCP Connector Specifically Requires

Per Anthropic docs (`mcp-client-2025-11-20`):

1. **Transport:** Streamable HTTP or SSE (NOT stdio for remote servers)
2. **URL:** Must start with `https://`
3. **Auth:** `authorization_token` in server config → sent as `Authorization: Bearer <token>` header
4. **Only tools supported:** Resources, prompts, and other MCP capabilities are NOT used by Claude connector
5. **Tool discovery:** Claude calls `tools/list` to find available tools
6. **Tool invocation:** Claude calls `tools/call` with tool name and arguments
7. **Response format:** `content` array with typed objects (text, image, audio, resource_link, embedded resource)

## Sources

- MCP Specification 2025-06-18: https://modelcontextprotocol.io/specification/2025-06-18/
- MCP Tools spec: https://modelcontextprotocol.io/specification/2025-06-18/server/tools
- MCP Transports spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
- MCP Lifecycle spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle
- MCP Authorization spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
- MCP Ping utility: https://modelcontextprotocol.io/specification/2025-06-18/basic/utilities/ping
- Anthropic MCP Connector docs: https://docs.anthropic.com/en/docs/agents-and-tools/mcp-connector
- MCP Build Server guide: https://modelcontextprotocol.io/docs/develop/build-server

---
*Feature research for: MCP Server on Supabase Functions*
*Researched: 2026-04-09*
