# Requirements: HelloElcio MCP Server

**Defined:** 2026-04-09
**Core Value:** A working, secure, well-documented MCP server template using Supabase Functions that can be connected to Claude Console — serving as the foundation for future MCP-based projects.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### MCP Protocol

- [ ] **MCP-01**: Server responds to `initialize` request with server info and capabilities
- [ ] **MCP-02**: Server responds to `tools/list` with available tools (hello tool)
- [ ] **MCP-03**: Server responds to `tools/call` by returning "Live long and prosper!"
- [ ] **MCP-04**: All responses follow JSON-RPC 2.0 format (id, jsonrpc, result/error)
- [ ] **MCP-05**: Server responds to `ping` with empty result

### Authentication

- [ ] **AUTH-01**: Bearer token is validated in function body before processing requests
- [ ] **AUTH-02**: MCP_API_KEY is read from environment variables (Supabase secrets)
- [ ] **AUTH-03**: Invalid/missing token returns 401 Unauthorized
- [ ] **AUTH-04**: Supabase config.toml sets verify_jwt = false to bypass gateway JWT

### Transport

- [ ] **TRANS-01**: Supabase Edge Function handles HTTP POST with JSON-RPC body
- [ ] **TRANS-02**: CORS headers include mcp-session-id and mcp-protocol-version
- [ ] **TRANS-03**: Server operates in stateless mode (no session tracking)
- [ ] **TRANS-04**: Notifications return 202 with no body

### Documentation

- [ ] **DOC-01**: README includes step-by-step setup instructions
- [ ] **DOC-02**: README includes Supabase deployment commands
- [ ] **DOC-03**: README includes Claude Console connector configuration guide
- [ ] **DOC-04**: All required environment variables documented

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### MCP Protocol

- **MCP-06**: Error responses include proper MCP error codes
- **MCP-07**: Support for multiple tools (beyond hello)

### Template Polish

- **DOC-05**: Troubleshooting guide for common issues
- **DOC-06**: Architecture diagram in README

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| SSE streaming transport | Supabase Functions are stateless; JSON responses sufficient |
| OAuth2 full flow | Bearer token auth is simpler and sufficient for Claude connector |
| MCP resources/prompts | Claude connector only supports tools |
| Database operations | Template is Functions-only, no Supabase DB |
| User-facing UI | Backend/API template only |
| External OAuth providers | Supabase-only per project constraint |

## Traceability

Roadmap: `.planning/ROADMAP.md`

| Requirement | Phase | Status |
|-------------|-------|--------|
| MCP-01 | Phase 1: Core MCP Server | Pending |
| MCP-02 | Phase 1: Core MCP Server | Pending |
| MCP-03 | Phase 1: Core MCP Server | Pending |
| MCP-04 | Phase 1: Core MCP Server | Pending |
| MCP-05 | Phase 1: Core MCP Server | Pending |
| AUTH-01 | Phase 1: Core MCP Server | Pending |
| AUTH-02 | Phase 1: Core MCP Server | Pending |
| AUTH-03 | Phase 1: Core MCP Server | Pending |
| AUTH-04 | Phase 1: Core MCP Server | Pending |
| TRANS-01 | Phase 1: Core MCP Server | Pending |
| TRANS-02 | Phase 1: Core MCP Server | Pending |
| TRANS-03 | Phase 1: Core MCP Server | Pending |
| TRANS-04 | Phase 1: Core MCP Server | Pending |
| DOC-01 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-02 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-03 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-04 | Phase 2: Deployment & Claude Integration | Pending |

**Coverage: 17/17 v1 requirements mapped ✓**

---
*Requirements defined: 2026-04-09*
*Last updated: 2026-04-09 after initial definition*
