# Requirements: HelloElcio MCP Server

**Defined:** 2026-04-09
**Core Value:** A working, secure, well-documented MCP server template using Supabase Functions that can be connected to Claude Console — serving as the foundation for future MCP-based projects.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### MCP Protocol

- [x] **MCP-01**: Server responds to `initialize` request with server info and capabilities
- [x] **MCP-02**: Server responds to `tools/list` with available tools (hello tool)
- [x] **MCP-03**: Server responds to `tools/call` by returning "Live long and prosper!"
- [x] **MCP-04**: All responses follow JSON-RPC 2.0 format (id, jsonrpc, result/error)
- [x] **MCP-05**: Server responds to `ping` with empty result

### Authentication

- [x] **AUTH-01**: Bearer token is validated in function body before processing requests
- [x] **AUTH-02**: MCP_API_KEY is read from environment variables (Supabase secrets)
- [x] **AUTH-03**: Invalid/missing token returns 401 Unauthorized
- [x] **AUTH-04**: Supabase config.toml sets verify_jwt = false to bypass gateway JWT

### Transport

- [x] **TRANS-01**: Supabase Edge Function handles HTTP POST with JSON-RPC body
- [x] **TRANS-02**: CORS headers include mcp-session-id and mcp-protocol-version
- [x] **TRANS-03**: Server operates in stateless mode (no session tracking)
- [x] **TRANS-04**: Notifications return 202 with no body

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
| MCP-01 | Phase 1: Core MCP Server | Complete |
| MCP-02 | Phase 1: Core MCP Server | Complete |
| MCP-03 | Phase 1: Core MCP Server | Complete |
| MCP-04 | Phase 1: Core MCP Server | Complete |
| MCP-05 | Phase 1: Core MCP Server | Complete |
| AUTH-01 | Phase 1: Core MCP Server | Complete |
| AUTH-02 | Phase 1: Core MCP Server | Complete |
| AUTH-03 | Phase 1: Core MCP Server | Complete |
| AUTH-04 | Phase 1: Core MCP Server | Complete |
| TRANS-01 | Phase 1: Core MCP Server | Complete |
| TRANS-02 | Phase 1: Core MCP Server | Complete |
| TRANS-03 | Phase 1: Core MCP Server | Complete |
| TRANS-04 | Phase 1: Core MCP Server | Complete |
| DOC-01 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-02 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-03 | Phase 2: Deployment & Claude Integration | Pending |
| DOC-04 | Phase 2: Deployment & Claude Integration | Pending |

**Coverage: 17/17 v1 requirements mapped ✓**

---
*Requirements defined: 2026-04-09*
*Last updated: 2026-04-09 — Phase 1 complete, 13 requirements verified*
