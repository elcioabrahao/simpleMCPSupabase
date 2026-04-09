# Roadmap: HelloElcio MCP Server

**Created:** 2026-04-09
**Granularity:** Coarse
**Mode:** YOLO
**Total v1 Requirements:** 17

## Phases

- [x] **Phase 1: Core MCP Server** - Working, protocol-compliant MCP server with auth that passes MCP Inspector validation
- [ ] **Phase 2: Deployment & Claude Integration** - Deployed to Supabase, connected to Claude Console, documented

## Phase Details

### Phase 1: Core MCP Server

**Goal**: A fully functional MCP server that handles JSON-RPC requests over HTTP with Bearer token authentication, verified locally with MCP Inspector.

**Depends on**: Nothing (first phase)

**Requirements**: MCP-01, MCP-02, MCP-03, MCP-04, MCP-05, AUTH-01, AUTH-02, AUTH-03, AUTH-04, TRANS-01, TRANS-02, TRANS-03, TRANS-04

**Success Criteria** (what must be TRUE):
1. User can send `initialize` request and receive server info with protocol version and capabilities
2. User can send `tools/list` and see the hello tool with name, description, and inputSchema
3. User can send `tools/call` for the hello tool and receive "Live long and prosper!" response
4. User can send `ping` and receive empty result
5. All responses are valid JSON-RPC 2.0 with correct id, jsonrpc, and result/error fields
6. Requests without valid Bearer token receive 401 Unauthorized
7. Requests with valid Bearer token are processed normally
8. CORS preflight requests succeed with mcp-session-id and mcp-protocol-version headers
9. Notifications (e.g., `notifications/initialized`) return 202 with no body
10. Supabase config.toml has verify_jwt = false so the gateway doesn't block MCP requests

**Plans**: 1 plan

Plans:
- [x] 01-core-mcp-server-01-PLAN.md — Implement MCP server function with auth and CORS

### Phase 2: Deployment & Claude Integration

**Goal**: MCP server deployed to Supabase, successfully connected to Claude Console via MCP connector, with complete documentation enabling replication.

**Depends on**: Phase 1

**Requirements**: DOC-01, DOC-02, DOC-03, DOC-04

**Success Criteria** (what must be TRUE):
1. Function is deployed to Supabase and responds to requests at the deployed URL
2. MCP_API_KEY is configured as a Supabase secret and Bearer auth works in production
3. Claude Console MCP connector is configured and can call the hello tool end-to-end
4. User can see "Live long and prosper!" response from Claude when invoking the connected tool
5. README contains step-by-step instructions covering local setup, Supabase deployment, environment variable configuration, and Claude connector setup

**Plans**: 1 plan

Plans:
- [ ] 02-deployment-and-claude-integration-01-PLAN.md — Create README.md and verify Claude integration

## Progress Table

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Core MCP Server | 1/1 | Complete | 2026-04-09 |
| 2. Deployment & Claude Integration | 0/TBD | Not started | - |

## Coverage

| Requirement | Phase | Status |
|-------------|-------|--------|
| MCP-01 | Phase 1 | Complete |
| MCP-02 | Phase 1 | Complete |
| MCP-03 | Phase 1 | Complete |
| MCP-04 | Phase 1 | Complete |
| MCP-05 | Phase 1 | Complete |
| AUTH-01 | Phase 1 | Complete |
| AUTH-02 | Phase 1 | Complete |
| AUTH-03 | Phase 1 | Complete |
| AUTH-04 | Phase 1 | Complete |
| TRANS-01 | Phase 1 | Complete |
| TRANS-02 | Phase 1 | Complete |
| TRANS-03 | Phase 1 | Complete |
| TRANS-04 | Phase 1 | Complete |
| DOC-01 | Phase 2 | Pending |
| DOC-02 | Phase 2 | Pending |
| DOC-03 | Phase 2 | Pending |
| DOC-04 | Phase 2 | Pending |

**Coverage: 17/17 v1 requirements mapped ✓**
