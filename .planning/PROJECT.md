# HelloElcio MCP Server

## What This Is

A minimal MCP (Model Context Protocol) server built with Supabase Functions that serves as a template for building secure MCP integrations with Claude. The server has one endpoint that responds with "Live long and prosper!" and implements simple bearer token authentication to prevent public access. Designed to be connected from the Claude LLM Console via its MCP connector feature.

## Core Value

A working, secure, well-documented MCP server template using Supabase Functions that can be connected to Claude Console — serving as the foundation for future MCP-based projects.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] MCP server named "HelloElcio" running as a Supabase Function
- [ ] Single MCP endpoint that responds with "Live long and prosper!" to any tool call
- [ ] Bearer token authentication (API key) to prevent public access — no user/password flow
- [ ] Claude Console MCP connector configured and working end-to-end
- [ ] Environment variables for all secrets (Supabase URL, anon key, MCP API key)
- [ ] Detailed step-by-step README for setup, deployment, and Claude connector configuration
- [ ] GitHub repository created and pushed via gh CLI

### Out of Scope

- External OAuth providers (Google, GitHub, etc.) — Supabase-only
- Multiple MCP tools/endpoints — single endpoint only for template simplicity
- Database operations — no Supabase DB usage, Functions only
- User-facing UI — this is a backend/API template only
- Complex OAuth2 flows — simple API key auth sufficient for Claude connector

## Context

- **MCP Protocol**: The Model Context Protocol allows LLMs to call external tools. Claude Console supports configuring MCP servers via connectors.
- **Claude MCP Connector**: Claude's MCP connector supports OAuth 2.0 and custom auth headers. We'll use a simple bearer token approach.
- **Supabase Functions**: Deno-based edge functions. Lightweight, serverless, easy to deploy.
- **Auth approach**: A shared API key sent as a Bearer token in the Authorization header. The Supabase Function validates it before processing any MCP request.
- **Template purpose**: This project will be reused for future MCP servers that need secure access.

## Constraints

- **Tech stack**: Supabase Functions (Deno/TypeScript) — no additional frameworks
- **Auth**: Simple bearer token — no OAuth provider, no browser redirect
- **Scope**: One endpoint only — template must stay minimal
- **Documentation**: Must be detailed enough for someone to replicate from scratch
- **No external dependencies**: Minimize third-party packages for maintainability

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Supabase Functions over standalone server | Serverless, easy deploy, fits existing Supabase ecosystem | — Pending |
| Bearer token auth over full OAuth2 | Simplest approach that prevents public access; Claude connector supports custom auth headers | — Pending |
| Deno/TypeScript | Native to Supabase Functions, type safety, good DX | — Pending |
| Single MCP tool endpoint | Keeps template minimal; users add tools as needed | — Pending |

---
*Last updated: 2026-04-09 after initialization*
