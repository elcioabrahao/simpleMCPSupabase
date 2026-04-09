---
phase: 02-deployment-and-claude-integration
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - README.md
autonomous: false
requirements:
  - DOC-01
  - DOC-02
  - DOC-03
  - DOC-04

must_haves:
  truths:
    - "README exists with step-by-step local setup instructions"
    - "README contains Supabase deployment commands (supabase deploy, secrets set)"
    - "README contains Claude Console MCP connector configuration guide"
    - "All environment variables (MCP_API_KEY) documented with descriptions"
    - "Production endpoint responds to MCP initialize request"
    - "Claude Console can invoke the hello tool end-to-end"
  artifacts:
    - path: "README.md"
      provides: "Complete project documentation for template replication"
      min_lines: 60
  key_links:
    - from: "README.md"
      to: "https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp"
      via: "deployment URL in setup instructions"
      pattern: "nuuypurumnjddlegljct\\.supabase\\.co"
    - from: "README.md"
      to: "supabase secrets set MCP_API_KEY"
      via: "environment variable documentation"
      pattern: "MCP_API_KEY"
---

# Phase 2 Plan 1: Documentation & Integration Verification

## Objective

Create comprehensive README.md that enables anyone to replicate the HelloElcio MCP server from scratch, covering local setup, Supabase deployment, environment configuration, and Claude Console connector setup. Verify the deployed server and Claude integration work end-to-end.

**Purpose:** Phase 1 built and deployed the server. Phase 2 documents everything so the project serves as a reusable template.

**Output:** README.md with all required documentation sections.

## Context

@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-deployment-and-claude-integration/02-RESEARCH.md

<interfaces>
From DEPLOYMENT.md (existing content to merge):
- Project ID: nuuypurumnjddlegljct
- Function URL: https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp
- Dashboard: https://supabase.com/dashboard/project/nuuypurumnjddlegljct
- Secret: MCP_API_KEY (set via supabase secrets set)
- Claude connector config: Name, URL, Bearer Token auth

From supabase/functions/hello-mcp/index.ts:
- Single Deno function, hand-rolled JSON-RPC 2.0
- Methods: initialize, tools/list, tools/call, ping
- CORS headers: authorization, mcp-session-id, mcp-protocol-version
- Auth: Bearer token from Authorization header
</interfaces>

## Tasks

<task type="auto">
  <name>task 1: Create comprehensive README.md</name>
  <files>README.md</files>
  <action>
    Create README.md at project root with the following sections:

    1. **Header:** "HelloElcio MCP Server" — A minimal MCP server template using Supabase Functions, designed to connect with Claude Console.

    2. **Prerequisites:** Supabase CLI installed, Supabase account, Claude account with Console access.

    3. **Quick Start:**
       - `git clone` (placeholder repo URL)
       - `cd simpleMCPSupabase`
       - `supabase login`
       - `supabase link --project-ref nuuypurumnjddlegljct` (or create new project)

    4. **Local Development:**
       - `supabase functions serve hello-mcp` to run locally
       - Test with curl: POST to localhost:54321/functions/v1/hello-mcp with Bearer token

    5. **Deployment:**
       - `supabase functions deploy hello-mcp`
       - `supabase secrets set MCP_API_KEY=<your-key>` (never put actual key in README)
       - Verify: curl deployed URL with auth header

    6. **Claude Console Configuration:**
       - Go to Settings → Connectors → MCP Servers
       - Add server: Name=HelloElcio, URL={deployed function URL}, Auth=Bearer Token, Token={MCP_API_KEY value}
       - Save and test — should see "hello" tool available
       - Invoke tool → expect "Live long and prosper!"

    7. **Environment Variables:**
       | Variable | Description | Set via |
       |----------|-------------|---------|
       | MCP_API_KEY | Bearer token for MCP authentication | `supabase secrets set MCP_API_KEY=<value>` |

    8. **Project Structure:**
       ```
       supabase/
       ├── config.toml                    # Function config (verify_jwt = false)
       └── functions/
           ├── hello-mcp/
           │   └── index.ts               # MCP server implementation
           └── .env                       # Local dev secrets (gitignored)
       ```

    9. **How It Works:** Brief explanation of hand-rolled JSON-RPC 2.0 protocol, why no SDK (Deno incompatibility), stateless design.

    MERGE relevant content from DEPLOYMENT.md into README. DEPLOYMENT.md content should be incorporated then the file can remain as a reference or be deleted.

    IMPORTANT:
    - Use the production URL `https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp` as the example
    - Never include actual secret values — only variable names
    - Step-by-step numbered format for setup/deploy sections
    - Template mindset — user clones this for new projects
  </action>
  <verify>
    <automated>test -f README.md && grep -q "Quick Start\|Getting Started" README.md && grep -q "supabase functions deploy" README.md && grep -q "Claude\|MCP connector" README.md && grep -q "MCP_API_KEY" README.md && echo "PASS: README.md has all required sections" || echo "FAIL: README.md missing sections"</automated>
  </verify>
  <done>README.md exists at project root with sections for: prerequisites, quick start, local development, Supabase deployment, Claude Console connector configuration, environment variables table, and project structure. All DOC-01 through DOC-04 requirements satisfied.</done>
</task>

<task type="auto">
  <name>task 2: Verify production endpoint responds</name>
  <files>README.md</files>
  <action>
    Verify the deployed MCP server still responds correctly.

    1. Run: `curl -s -o /dev/null -w "%{http_code}" https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp -X POST -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'`

    2. Expected: HTTP 200 with JSON-RPC response containing serverInfo.name = "hello-mcp"

    3. Also verify 401 without token: `curl -s -o /dev/null -w "%{http_code}" https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp -X POST -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}'`

    4. Expected: HTTP 401

    NOTE: The MCP_API_KEY is a Supabase secret, not available locally. The auth test (step 3) verifies 401 behavior without a token. Full authenticated testing requires the user to provide the key or test via Claude connector.
  </action>
  <verify>
    <automated>curl -s -o /dev/null -w "%{http_code}" https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp -X POST -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'</automated>
  </verify>
  <done>Production endpoint returns HTTP 200 for initialize requests (without auth — verify_jwt=false allows function-level auth handling).</done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>task 3: Verify Claude Console integration end-to-end</name>
  <files>README.md</files>
  <action>Human verification: Open Claude Console, configure MCP connector per README instructions, invoke the hello tool, confirm "Live long and prosper!" response.</action>
  <what-built>README.md with complete setup, deployment, environment, and Claude connector documentation. Production endpoint verified responding.</what-built>
  <how-to-verify>
    1. Read README.md — confirm all sections are clear and accurate
    2. Open Claude Console → Settings → Connectors → MCP Servers
    3. Add MCP server:
       - Name: HelloElcio
       - URL: https://nuuypurumnjddlegljct.supabase.co/functions/v1/hello-mcp
       - Auth: Bearer Token
       - Token: (your MCP_API_KEY value from Supabase secrets)
    4. Save and wait for connection
    5. In a Claude conversation, invoke the hello tool
    6. Confirm response: "Live long and prosper!"
  </how-to-verify>
  <resume-signal>Type "approved" or describe issues</resume-signal>
  <verify>User confirms Claude connector invokes hello tool successfully</verify>
  <done>Claude Console MCP connector configured, hello tool callable, "Live long and prosper!" response confirmed by user.</done>
</task>

## Verification

1. README.md passes all grep checks for required sections
2. Production endpoint responds to initialize request
3. User confirms Claude connector works end-to-end

## Success Criteria

- [ ] README.md exists with all DOC-01 through DOC-04 sections
- [ ] Production endpoint verified responding at deployed URL
- [ ] Claude Console connector can invoke hello tool (user-verified)
- [ ] All environment variables documented (MCP_API_KEY)

## Output

After completion, create `.planning/phases/02-deployment-and-claude-integration/02-deployment-and-claude-integration-01-SUMMARY.md`
