---
phase: 2
slug: deployment-and-claude-integration
status: draft
nyquist_compliant: false
wave_0_complete: true
created: 2026-04-09
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Shell verification (documentation phase) |
| **Config file** | none |
| **Quick run command** | `grep` checks on README.md |
| **Full suite command** | `curl` + `grep` verification suite |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick `grep` check on README
- **After every plan wave:** Run full curl + grep suite
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-task Verification Map

| task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | DOC-01 | content | `grep -q "Quick Start\|Getting Started" README.md` | ✅ | ⬜ pending |
| 02-01-02 | 01 | 1 | DOC-02 | content | `grep -q "supabase deploy" README.md` | ✅ | ⬜ pending |
| 02-01-03 | 01 | 1 | DOC-03 | content | `grep -q "Claude\|MCP connector" README.md` | ✅ | ⬜ pending |
| 02-01-04 | 01 | 1 | DOC-04 | content | `grep -q "MCP_API_KEY" README.md` | ✅ | ⬜ pending |
| 02-01-05 | 01 | 1 | — | endpoint | `curl -s -o /dev/null -w "%{http_code}" <URL>` | — | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements (documentation only, no test stubs needed).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Claude connector connects and calls hello tool | Success Criteria 3-4 | Requires Claude Console access | Configure connector per README, invoke hello tool, verify "Live long and prosper!" response |

*All documentation content has automated grep verification. End-to-end Claude testing is manual.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (none needed)
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
