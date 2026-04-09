# Pitfalls Research

**Domain:** MCP Server on Supabase Functions + Claude Connector Integration
**Researched:** 2026-04-09
**Confidence:** HIGH (sourced from official MCP spec, Supabase docs, Anthropic docs)

## Critical Pitfalls

### Pitfall 1: Supabase JWT Verification Interfering with Custom Bearer Token Auth

**What goes wrong:**
Supabase Edge Functions have an implicit JWT verification layer (`verify_jwt` flag) that runs *before* your function code. By default, deployed functions require a valid Supabase JWT in the Authorization header. If you're using a custom API key as a Bearer token (as this project does), Supabase's gateway rejects requests before your function ever executes — returning 401 with no way to intercept.

**Why it happens:**
Developers assume the `Authorization: Bearer <custom-key>` header passes straight through to the function. But Supabase's edge gateway validates JWTs first. When the token isn't a Supabase-signed JWT, the gateway blocks the request. The `--no-verify-jwt` deploy flag or the `verify_jwt: false` config must be explicitly set.

**How to avoid:**
- Deploy with `supabase functions deploy hello-mcp --no-verify-jwt` flag
- OR configure `verify_jwt: false` in `supabase/config.toml` under `[functions.hello-mcp]`
- Do all custom auth validation INSIDE the function handler, not at the gateway level
- Document this clearly in the README — this is the #1 "why isn't my function receiving requests" issue

**Warning signs:**
- curl returns 401 Unauthorized even with correct Bearer token
- Function logs show zero invocations despite requests being sent
- Logs show "Missing authorization header" or "Invalid JWT" from the gateway layer

**Phase to address:**
Phase 1 (initial setup) — this must be configured before the first deploy

---

### Pitfall 2: MCP Protocol Version Negotiation Failure

**What goes wrong:**
Claude's MCP connector sends requests with specific protocol version headers (e.g., `MCP-Protocol-Version: 2025-06-18`). If the server doesn't handle the `initialize` handshake correctly — returning the wrong protocol version, missing capabilities, or malformed JSON-RPC — Claude silently fails or shows cryptic errors. The MCP spec requires the server to either accept the requested version or respond with a supported version. If neither side supports the other's version, the client disconnects.

**Why it happens:**
Developers treat MCP as a simple REST API and skip the formal lifecycle handshake. The MCP protocol requires: (1) `initialize` request/response with capability negotiation, (2) `initialized` notification, (3) then normal operations. Skipping or mangling any step breaks the connection.

**How to avoid:**
- Implement the full `initialize` → `initialized` → operation lifecycle
- Return the same `protocolVersion` the client requested (if supported)
- Declare `tools` capability with `listChanged: true` (or false)
- Respond to `notifications/initialized` with 202 Accepted (no body)
- Test with MCP Inspector (`npx @modelcontextprotocol/inspector`) before connecting to Claude

**Warning signs:**
- Claude connector shows "Connection failed" or "Server disconnected"
- MCP Inspector shows "Protocol version mismatch" errors
- Server receives `initialize` but Claude never sends `tools/list`

**Phase to address:**
Phase 1 (MCP handler implementation) — must get lifecycle right from the start

---

### Pitfall 3: Streamable HTTP Transport Misconfiguration (SSE vs JSON Response)

**What goes wrong:**
The MCP Streamable HTTP transport requires the server to handle both POST and GET on a single endpoint. For POST requests with a JSON-RPC *request*, the server MUST respond with either `Content-Type: application/json` (single response) OR `Content-Type: text/event-stream` (SSE stream). Returning the wrong content type, or returning an SSE stream for a notification/response (which should get 202 Accepted with no body), breaks the protocol.

**Why it happens:**
Developers either default to always returning JSON or always starting SSE streams. The MCP spec has specific rules: notifications/responses → 202 no body; requests → JSON or SSE; GET → SSE stream (or 405).

**How to avoid:**
- Check `req.method` first: GET → SSE or 405; POST → parse body, check JSON-RPC type
- For JSON-RPC notifications/responses: return `new Response(null, { status: 202 })`
- For JSON-RPC requests: return JSON with `Content-Type: application/json` OR initiate SSE
- Include `Accept` header check: client must send `Accept: application/json, text/event-stream`

**Warning signs:**
- MCP Inspector connects but tool calls hang indefinitely
- Claude shows "Unexpected content type" errors
- Server logs show requests arriving but client treating responses as errors

**Phase to address:**
Phase 1 (transport layer) — fundamental protocol compliance

---

### Pitfall 4: Supabase Functions Cold Start Killing MCP Handshake Timeout

**What goes wrong:**
Supabase Edge Functions (like all serverless functions) have cold starts. The first invocation after idle can take 1-3+ seconds. Claude's MCP connector has a default timeout. If the cold start delay causes the `initialize` handshake to timeout, Claude treats the server as unreachable and marks it as failed. Subsequent requests might work fine, but the first connection attempt already failed.

**Why it happens:**
The MCP lifecycle requires a rapid `initialize` → response → `initialized` → `tools/list` sequence. Cold starts inject latency into this tight handshake window. Supabase Functions on the free tier are especially susceptible.

**How to avoid:**
- Keep the function lightweight — no heavy imports or initialization code at module level
- Use `MCP_TIMEOUT` env var on the Claude side to increase timeout (e.g., `MCP_TIMEOUT=15000`)
- Consider a health check / warm-up approach if cold starts are severe
- Supabase Functions on paid plans have better cold start performance
- Structure the function so the MCP handler is the default export — minimize code before `Deno.serve()`

**Warning signs:**
- First connection always fails, retries succeed
- MCP Inspector works locally but Claude fails on deployed function
- Function logs show the request arriving but response never sent in time

**Phase to address:**
Phase 2 (deployment & testing) — validate cold start behavior on real infrastructure

---

### Pitfall 5: CORS Misconfiguration Blocking Claude Connector

**What goes wrong:**
If the MCP server is invoked from a browser context (Claude web, or Claude Desktop using browser-based transports), missing CORS headers cause preflight OPTIONS requests to fail silently. The browser sends an OPTIONS preflight, the server doesn't handle it or returns wrong CORS headers, and the actual POST request is never sent. Supabase Functions don't add CORS headers by default.

**Why it happens:**
Developers test with CLI tools (curl, MCP Inspector) that don't enforce CORS. When Claude's connector tries to connect from a browser context, CORS kicks in and blocks the request. The function never sees the request — the browser blocks it at the network layer.

**How to avoid:**
- Always handle `OPTIONS` requests by returning CORS headers
- Use the canonical Supabase pattern:
  ```typescript
  import { corsHeaders } from '@supabase/supabase-js/cors'
  // or define manually:
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version',
  }
  ```
- Include `mcp-session-id` and `mcp-protocol-version` in allowed headers — MCP uses these custom headers
- Return CORS headers on ALL responses, not just OPTIONS

**Warning signs:**
- Browser DevTools Network tab shows OPTIONS request with CORS error
- Function works in curl but not in Claude web connector
- "Access-Control-Allow-Headers does not include mcp-session-id" in browser console

**Phase to address:**
Phase 1 (handler implementation) — must be included from the start

---

### Pitfall 6: Missing `Mcp-Session-Id` Header Handling

**What goes wrong:**
The MCP Streamable HTTP transport supports session management via the `Mcp-Session-Id` header. If the server assigns a session ID during initialization, the client MUST include it in all subsequent requests. If the server doesn't handle this header at all, or assigns it inconsistently, Claude may send requests without the header (or the server may reject valid requests missing it).

**Why it happens:**
For a simple single-endpoint server like this project, session management seems unnecessary. But if the server returns an `Mcp-Session-Id` header during `initialize`, the client expects it on every subsequent request. Conversely, if the server expects it but never sends it, all requests after init fail.

**How to avoid:**
- **Option A (stateless — recommended for this template):** Don't assign session IDs. Don't send `Mcp-Session-Id` header. Handle all requests independently.
- **Option B (stateful):** Generate a UUID, return it in `Mcp-Session-Id` header during initialize, validate it on every subsequent request.
- Be consistent — pick one approach and stick with it
- For Supabase Functions (stateless by nature), Option A is strongly recommended

**Warning signs:**
- `initialize` works but `tools/list` returns 400 or 404
- Server logs show requests arriving without expected session header
- Claude reconnects repeatedly (session not persisting)

**Phase to address:**
Phase 1 (protocol implementation) — decide session strategy upfront

---

### Pitfall 7: Deno/npm Import Compatibility Issues

**What goes wrong:**
Supabase Functions run on Deno, not Node.js. npm packages must be imported using `npm:` specifiers. Many developers copy-paste Node.js code that uses `require()`, CommonJS imports, or Node-specific APIs (`fs`, `path`, `crypto` with different behavior), and the function fails at runtime with cryptic errors.

**Why it happens:**
The `npm:` prefix is a Deno-specific convention. Without it, `import { createClient } from '@supabase/supabase-js'` fails. Some npm packages also depend on Node.js built-ins that don't exist in Deno's compatibility layer.

**How to avoid:**
- Use `npm:` prefix for all npm imports: `import { ... } from 'npm:@supabase/supabase-js@2'`
- Use `jsr:` prefix for JSR packages: `import { ... } from 'jsr:@supabase/functions-js/edge-runtime.d.ts'`
- Avoid Node.js built-ins (`fs`, `path`) — use Deno equivalents (`Deno.readFile`, URL)
- Test locally with `supabase functions serve` before deploying — it runs the same Deno runtime
- Check Deno compatibility of any npm dependency before adding it

**Warning signs:**
- "Module not found" errors on deploy
- "require is not defined" runtime errors
- Works locally in Node but fails in Supabase Functions

**Phase to address:**
Phase 1 (project setup) — import conventions must be correct from the start

---

### Pitfall 8: Tools Response Format Non-Compliance

**What goes wrong:**
The MCP `tools/call` response requires a specific structure: `{ result: { content: [{ type: "text", text: "..." }], isError: false } }`. Many developers return plain JSON responses or use the wrong field names. The `content` array is mandatory, and each item must have a `type` field. Missing `isError` (it must be explicitly `false` for success) or returning `result: { message: "..." }` instead of the content array format causes Claude to treat the response as malformed.

**Why it happens:**
Developers treat MCP tools like REST endpoints, returning `{ "response": "Live long and prosper!" }` instead of the proper MCP tool result format. The JSON-RPC envelope + MCP content array format is unusual for REST developers.

**How to avoid:**
- Always return:
  ```json
  {
    "jsonrpc": "2.0",
    "id": <request-id>,
    "result": {
      "content": [{ "type": "text", "text": "Live long and prosper!" }],
      "isError": false
    }
  }
  ```
- Match the `id` from the incoming request exactly
- Never omit `isError` — it must be explicitly `true` or `false`
- Include `"jsonrpc": "2.0"` in every response

**Warning signs:**
- Claude calls the tool but shows "empty response" or "tool returned no content"
- MCP Inspector shows tool working but Claude doesn't display results
- Tool execution appears to succeed in logs but Claude reports failure

**Phase to address:**
Phase 1 (MCP handler) — correct response format from the start

---

### Pitfall 9: Auth Token Validation Logic Errors

**What goes wrong:**
Custom bearer token validation inside the function has subtle pitfalls: (1) case-sensitive header comparison (`'authorization'` vs `'Authorization'`), (2) failing to strip the `Bearer ` prefix before comparison, (3) timing attacks on string comparison (using `===` instead of constant-time comparison), (4) not handling missing headers gracefully.

**Why it happens:**
HTTP headers are case-insensitive but JavaScript object key access is case-sensitive. Deno's `req.headers.get()` is case-insensitive, but developers sometimes use `req.headers['Authorization']` which is not. The `Bearer ` prefix (with trailing space) is often left on the token, causing comparison failure.

**How to avoid:**
- Use `req.headers.get('Authorization')` (case-insensitive)
- Strip prefix: `const token = authHeader.replace('Bearer ', '')`
- Use `crypto.subtle.timingSafeEqual()` for constant-time comparison if security matters
- Return 401 with a clear error message for missing/invalid tokens
- Log auth failures (without logging the actual token) for debugging

**Warning signs:**
- curl with correct token returns 401
- "Cannot read property 'replace' of null" when Authorization header is missing
- Works sometimes but not others (case sensitivity race)

**Phase to address:**
Phase 1 (auth implementation) — get auth right before first test

---

### Pitfall 10: Function Response Streaming Breaking Supabase Gateway

**What goes wrong:**
MCP's Streamable HTTP transport supports SSE streaming for tool responses. Supabase Edge Functions support streaming via `ReadableStream`. However, the Supabase gateway has specific requirements for streaming responses — missing headers, incorrect chunked transfer encoding, or exceeding idle timeout on open streams can cause the gateway to buffer or truncate the response.

**Why it happens:**
Developers implement SSE streaming (for MCP's `tools/call` that returns SSE) but don't account for Supabase's gateway behavior. The gateway may buffer responses if `Content-Length` is set, or close idle SSE connections prematurely.

**How to avoid:**
- For simple single-response tools, return `Content-Type: application/json` (no streaming needed)
- If SSE streaming is needed, set `Content-Type: text/event-stream` and `Cache-Control: no-cache`
- Do NOT set `Content-Length` on streaming responses — use chunked encoding
- Test streaming behavior on deployed Supabase (not just locally)
- For this template project: prefer JSON responses over SSE streaming for simplicity

**Warning signs:**
- Streaming works locally but client receives truncated response on Supabase
- SSE connection closes immediately after opening
- Gateway logs show response buffering warnings

**Phase to address:**
Phase 2 (deployment testing) — validate streaming on real infrastructure

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Skip MCP protocol version negotiation | Simpler code | Breaks when Claude updates protocol version | Never |
| Hardcode API key instead of env var | Faster initial test | Key leaked in git history, no rotation | Never — env vars from the start |
| Skip CORS headers | Not needed for curl testing | Breaks browser-based Claude connector | Only during local-only testing |
| Use `console.log` instead of structured logging | Quick debugging | Can't filter/monitor in production | MVP only |
| Skip `--no-verify-jwt` understanding | Works if accidentally correct | Debugging nightmare when auth fails | Never |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Claude MCP Connector (HTTP) | Using SSE transport instead of Streamable HTTP | Use Streamable HTTP (SSE transport is deprecated per Claude docs) |
| Claude MCP Connector (Auth) | Passing Supabase anon key as Bearer token | Pass custom MCP API key; Supabase anon key is for Supabase API, not MCP auth |
| Supabase Secrets | Using `Deno.env.get('SUPABASE_ANON_KEY')` for custom auth | Create a separate secret (e.g., `MCP_API_KEY`) via `supabase secrets set` |
| Supabase Functions (Local) | Using `http://localhost:54321` as `SUPABASE_URL` inside function | Use `Deno.env.get('SUPABASE_URL')` — Docker containerization makes localhost wrong for internal calls |
| MCP Inspector | Testing only with Inspector, never with Claude | Inspector doesn't test Claude-specific behaviors (timeout, connector auth flow) |
| `supabase functions deploy` | Deploying without `--no-verify-jwt` then debugging why 401 | Always check JWT verification config before first deploy |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Heavy module-level imports | Cold start > 5s, handshake timeout | Lazy imports, keep function lean | Always — cold starts affect every invocation |
| Creating new Supabase client per request | Connection exhaustion, latency spikes | Create client outside `Deno.serve()` handler (module scope) | Moderate traffic |
| Synchronous crypto in auth path | Request latency spikes | Use `crypto.subtle` (async) for token comparison | High request volume |
| Large JSON response bodies | Claude token limit warnings | Keep tool responses concise; use pagination | Responses > 10K tokens |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Deploying with `--no-verify-jwt` AND no custom auth | Public endpoint, anyone can call tools | Always implement custom Bearer token validation in function body |
| Logging the Authorization header value | API key leaked in Supabase logs | Log only `"Auth attempt: present/absent"`, never the token value |
| Using timing-vulnerable string comparison for tokens | Token brute-force via timing analysis | Use `crypto.subtle.timingSafeEqual()` |
| Returning detailed error messages in production | Information disclosure (stack traces, env var names) | Return generic "Unauthorized" in production, detailed errors only in dev |
| Committing `.env` file to git | All secrets in version control | Add `.env` to `.gitignore`, use `supabase secrets set` for production |

## "Looks Done But Isn't" Checklist

- [ ] **Deploy test:** Function deploys with `--no-verify-jwt` — verify with `supabase functions list` that JWT is NOT enforced
- [ ] **Auth test:** `curl` with wrong token returns 401; `curl` with correct token returns MCP response
- [ ] **MCP lifecycle:** `initialize` request returns proper JSON-RPC with capabilities — not just a 200 OK
- [ ] **CORS test:** OPTIONS request returns correct `Access-Control-Allow-Headers` including `mcp-session-id`
- [ ] **Content-Type:** POST response has `Content-Type: application/json` — not `text/html` or missing
- [ ] **Env vars:** `MCP_API_KEY` is set via `supabase secrets set` — not hardcoded
- [ ] **Claude connector:** Actually connect from Claude Console and send a message — don't just test with curl
- [ ] **Cold start:** First request after idle completes within Claude's timeout

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| JWT verification blocking requests | LOW | Add `--no-verify-jwt` to deploy command, redeploy |
| Wrong MCP response format | LOW | Fix response JSON structure, redeploy (function has hot reload locally) |
| Missing CORS headers | LOW | Add CORS headers to handler, redeploy |
| Cold start timeout | MEDIUM | Increase `MCP_TIMEOUT` on Claude side; optimize function imports |
| Deno compatibility issue with npm package | MEDIUM-HIGH | Replace package with Deno-compatible alternative or write inline |
| Session management mismatch | MEDIUM | Either remove all session handling or implement consistently |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|-------------|
| JWT verification blocking requests | Phase 1: Setup | curl with custom Bearer token returns 200 |
| MCP protocol lifecycle failure | Phase 1: MCP Handler | MCP Inspector connects and lists tools |
| Streamable HTTP transport misconfiguration | Phase 1: MCP Handler | POST initialize → JSON response; POST notification → 202 |
| CORS blocking Claude connector | Phase 1: MCP Handler | curl -X OPTIONS returns correct headers |
| Tools response format non-compliance | Phase 1: MCP Handler | MCP Inspector tool call returns content array |
| Auth token validation errors | Phase 1: Auth | curl with wrong token → 401; correct token → 200 |
| Deno import compatibility | Phase 1: Setup | `supabase functions serve` starts without errors |
| Session ID handling | Phase 1: Protocol | Initialize response either includes or omits Mcp-Session-Id consistently |
| Cold start timeout | Phase 2: Deploy | First connection from Claude succeeds |
| Streaming breaking gateway | Phase 2: Deploy | JSON responses work; SSE only if needed |
| Claude connector configuration | Phase 2: Integration | End-to-end: Claude sends message → MCP tool executes → response displayed |

## Sources

- MCP Specification: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports (Streamable HTTP transport, session management, protocol version header)
- MCP Lifecycle: https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle (initialize handshake, capability negotiation, version negotiation)
- MCP Tools: https://modelcontextprotocol.io/docs/concepts/tools (response format, content array, isError flag)
- MCP Debugging: https://modelcontextprotocol.io/docs/tools/debugging (common issues, working directory, env vars)
- Supabase Edge Functions: https://supabase.com/docs/guides/functions (cold starts, Deno runtime, deployment)
- Supabase CORS: https://supabase.com/docs/guides/functions/cors (OPTIONS handling, corsHeaders)
- Supabase Auth: https://supabase.com/docs/guides/functions/auth (JWT verification changes, verify_jwt flag)
- Supabase Secrets: https://supabase.com/docs/guides/functions/secrets (env vars, local vs production)
- Supabase Postgres: https://supabase.com/docs/guides/functions/connect-to-postgres (connection patterns)
- Claude MCP Docs: https://docs.anthropic.com/en/docs/claude-code/mcp (connector setup, transport types, auth headers, timeout config)

---
*Pitfalls research for: MCP Server on Supabase Functions + Claude Connector*
*Researched: 2026-04-09*
