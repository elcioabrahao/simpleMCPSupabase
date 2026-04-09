---
phase: 01-core-mcp-server
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - supabase/config.toml
  - supabase/functions/hello-mcp/index.ts
  - supabase/functions/.env
  - .gitignore
autonomous: false
requirements:
  - MCP-01
  - MCP-02
  - MCP-03
  - MCP-04
  - MCP-05
  - AUTH-01
  - AUTH-02
  - AUTH-03
  - AUTH-04
  - TRANS-01
  - TRANS-02
  - TRANS-03
  - TRANS-04

must_haves:
  truths:
    - "User can send initialize request and receive server info with protocol version and capabilities"
    - "User can send tools/list and see the hello tool with name, description, and inputSchema"
    - "User can send tools/call for the hello tool and receive Live long and prosper response"
    - "User can send ping and receive empty result"
    - "All responses are valid JSON-RPC 2.0 with correct id, jsonrpc, and result/error fields"
    - "Requests without valid Bearer token receive 401 Unauthorized"
    - "Requests with valid Bearer token are processed normally"
    - "CORS preflight requests succeed with mcp-session-id and mcp-protocol-version headers"
    - "Notifications return 202 with no body"
    - "Supabase config.toml has verify_jwt = false so gateway doesnt block MCP requests"
  artifacts:
    - path: "supabase/config.toml"
      provides: "Supabase function configuration with verify_jwt = false"
      min_lines: 3
    - path: "supabase/functions/hello-mcp/index.ts"
      provides: "MCP server: auth, protocol handler, tool registration, CORS"
      min_lines: 80
    - path: "supabase/functions/.env"
      provides: "Local development secrets (MCP_API_KEY)"
      min_lines: 1
  key_links:
    - from: "supabase/functions/hello-mcp/index.ts"
      to: "Deno.env.get('MCP_API_KEY')"
      via: "Bearer token validation before MCP processing"
      pattern: "Authorization.*Bearer"
    - from: "supabase/functions/hello-mcp/index.ts"
      to: "McpServer + WebStandardStreamableHTTPServerTransport"
      via: "MCP SDK imports with npm: prefix"
      pattern: "npm:@modelcontextprotocol/sdk"
    - from: "supabase/config.toml"
      to: "verify_jwt = false"
      via: "Disabling Supabase gateway JWT validation"
      pattern: "verify_jwt.*false"
---

<objective>
Create a working MCP server as a Supabase Edge Function that implements the full MCP protocol lifecycle (initialize, tools/list, tools/call, ping) with Bearer token authentication and CORS headers, verified locally with MCP Inspector.

Purpose: Phase 1 of the HelloElcio project — build the core MCP server that Claude's connector can communicate with. All 13 Phase 1 requirements are tightly coupled (transport + auth + protocol must work together end-to-end).

Output:
- `supabase/config.toml` — function config with verify_jwt = false
- `supabase/functions/hello-mcp/index.ts` — single-file MCP server
- `supabase/functions/.env` — local dev secrets
- `.gitignore` — ignore .env files
</objective>

<execution_context>
@$HOME/.config/opencode/get-shit-done/workflows/execute-plan.md
@$HOME/.config/opencode/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/REQUIREMENTS.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/01-core-mcp-server/01-RESEARCH.md
</context>

<interfaces>
<!-- Key imports and types from research. Executor uses these directly. -->

MCP SDK imports (Deno npm: prefix required):
```typescript
import { McpServer } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js';
import { z } from 'npm:zod';
```

Transport config (stateless mode):
```typescript
const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined, // Stateless — no sessions
});
```

CORS headers (must include MCP-specific headers):
```typescript
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version',
};
```

Tool registration pattern:
```typescript
server.registerTool('hello', {
  description: 'Returns a greeting',
  inputSchema: { type: 'object', properties: {}, required: [] },
}, async () => ({
  content: [{ type: 'text', text: 'Live long and prosper!' }],
  isError: false,
}));
```
</interfaces>

<tasks>

<task type="auto">
  <name>Task 1: Create Supabase project structure and config</name>
  <files>supabase/config.toml, supabase/functions/.env, .gitignore</files>
  <action>
    Create the Supabase project structure:

    1. `supabase/config.toml` — Function configuration:
       ```toml
       [functions.hello-mcp]
       verify_jwt = false
       ```
       This is CRITICAL — without it, Supabase gateway blocks MCP requests before they reach the function.

    2. `supabase/functions/.env` — Local development secrets:
       ```
       MCP_API_KEY=local-dev-key-12345
       ```
       This is for local testing only. Production secrets are set via `supabase secrets set`.

    3. `.gitignore` — Ensure .env files are excluded:
       ```
       supabase/functions/.env
       ```
       Check if .gitignore already exists; if so, append the line rather than overwriting.
  </action>
  <verify>
    <automated>test -f supabase/config.toml && grep -q "verify_jwt = false" supabase/config.toml && test -f supabase/functions/.env && echo "PASS" || echo "FAIL"</automated>
  </verify>
  <done>config.toml has verify_jwt = false under [functions.hello-mcp], .env has MCP_API_KEY, .gitignore excludes .env</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Implement MCP server function</name>
  <files>supabase/functions/hello-mcp/index.ts</files>
  <behavior>
    - POST with valid Bearer token + initialize request → returns JSON-RPC 2.0 with protocolVersion, capabilities, serverInfo
    - POST with valid Bearer token + tools/list → returns JSON-RPC 2.0 with hello tool definition
    - POST with valid Bearer token + tools/call {name: "hello"} → returns JSON-RPC 2.0 with content array containing "Live long and prosper!"
    - POST with valid Bearer token + ping → returns JSON-RPC 2.0 with empty result
    - POST without Authorization header → returns 401
    - POST with wrong Bearer token → returns 401
    - POST with notification (no id field) → returns 202 with no body
    - OPTIONS request → returns 200 with CORS headers including mcp-session-id and mcp-protocol-version
    - Unknown JSON-RPC method → returns JSON-RPC error with code -32601
  </behavior>
  <action>
    Create `supabase/functions/hello-mcp/index.ts` — a single-file MCP server.

    Implementation requirements:

    **Imports (use npm: prefix for Deno):**
    - `McpServer` from `npm:@modelcontextprotocol/sdk/dist/esm/server/mcp.js`
    - `WebStandardStreamableHTTPServerTransport` from `npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js`

    **CORS headers:**
    ```typescript
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version',
    };
    ```

    **Deno.serve handler — request pipeline:**
    1. Handle OPTIONS → return 200 with CORS headers
    2. Validate auth: extract Bearer token from Authorization header, compare against `Deno.env.get('MCP_API_KEY')`. Return 401 on mismatch.
    3. Only POST allowed (stateless mode) → return 405 for others
    4. Create fresh McpServer + WebStandardStreamableHTTPServerTransport (stateless: `sessionIdGenerator: undefined`)
    5. Register 'hello' tool: returns `{ content: [{ type: 'text', text: 'Live long and prosper!' }] }`
    6. Connect server to transport, call `transport.handleRequest(req)`, cleanup

    **CORS on ALL responses** — add corsHeaders to every Response returned.

    **Auth validation order:** Check Bearer token BEFORE parsing body. Use `req.headers.get('Authorization')` (case-insensitive). Strip 'Bearer ' prefix before comparison.
  </action>
  <verify>
    <automated>test -f supabase/functions/hello-mcp/index.ts && wc -l supabase/functions/hello-mcp/index.ts | awk '{print $1}' | xargs test 50 -lt && echo "PASS: file exists with >50 lines" || echo "FAIL"</automated>
  </verify>
  <done>index.ts implements full MCP lifecycle: initialize → initialized → tools/list → tools/call → ping, with Bearer auth and CORS headers</done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>Task 3: Verify MCP server locally</name>
  <what-built>Complete MCP server: Supabase config + function code + local env</what-built>
  <how-to-verify>
    1. Start local server: `supabase functions serve hello-mcp --env-file supabase/functions/.env`
    2. Test auth rejection:
       ```bash
       curl -X POST http://localhost:54321/functions/v1/hello-mcp \
         -H "Content-Type: application/json" \
         -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}}'
       ```
       Expected: 401 Unauthorized

    3. Test with valid token:
       ```bash
       curl -X POST http://localhost:54321/functions/v1/hello-mcp \
         -H "Content-Type: application/json" \
         -H "Authorization: Bearer local-dev-key-12345" \
         -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}}'
       ```
       Expected: JSON-RPC response with protocolVersion, capabilities, serverInfo

    4. Test tools/list:
       ```bash
       curl -X POST http://localhost:54321/functions/v1/hello-mcp \
         -H "Content-Type: application/json" \
         -H "Authorization: Bearer local-dev-key-12345" \
         -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
       ```
       Expected: JSON-RPC response with tools array containing hello tool

    5. Test tools/call:
       ```bash
       curl -X POST http://localhost:54321/functions/v1/hello-mcp \
         -H "Content-Type: application/json" \
         -H "Authorization: Bearer local-dev-key-12345" \
         -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"hello"}}'
       ```
       Expected: JSON-RPC response with content: [{type: "text", text: "Live long and prosper!"}]

    6. Test CORS preflight:
       ```bash
       curl -X OPTIONS http://localhost:54321/functions/v1/hello-mcp \
         -H "Access-Control-Request-Method: POST" \
         -H "Origin: https://claude.ai" -v
       ```
       Expected: 200 with Access-Control-Allow-Headers including mcp-session-id

    7. Optional: Run MCP Inspector: `npx @modelcontextprotocol/inspector` and connect to http://localhost:54321/functions/v1/hello-mcp with Bearer token

    Reply "approved" when all tests pass, or describe which tests fail.
  </how-to-verify>
  <resume-signal>Type "approved" or describe issues</resume-signal>
</task>

</tasks>

<verification>
After task 2 completes, verify:
- [ ] `supabase/config.toml` exists with `[functions.hello-mcp]` section and `verify_jwt = false`
- [ ] `supabase/functions/hello-mcp/index.ts` exists with MCP SDK imports, Deno.serve handler, Bearer auth, CORS
- [ ] `supabase/functions/.env` exists with MCP_API_KEY
- [ ] No TypeScript compilation errors when running `supabase functions serve`
</verification>

<success_criteria>
- [ ] Initialize request returns valid JSON-RPC with protocolVersion, capabilities, serverInfo
- [ ] tools/list returns hello tool with name, description, inputSchema
- [ ] tools/call for hello returns "Live long and prosper!" in content array
- [ ] ping returns empty JSON-RPC result
- [ ] Missing/invalid Bearer token returns 401
- [ ] Valid Bearer token processes requests normally
- [ ] CORS preflight (OPTIONS) returns correct headers
- [ ] Notifications return 202
- [ ] All responses are valid JSON-RPC 2.0
</success_criteria>

<output>
After completion, create `.planning/phases/01-core-mcp-server/01-core-mcp-server-01-SUMMARY.md`
</output>
