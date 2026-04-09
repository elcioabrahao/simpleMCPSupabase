#!/bin/bash
# TDD Test Script for hello-mcp MCP Server
# Tests the MCP protocol lifecycle, auth, and CORS

BASE_URL="http://localhost:54321/functions/v1/hello-mcp"
TOKEN="local-dev-key-12345"
PASS=0
FAIL=0

assert_status() {
  local test_name="$1"
  local expected="$2"
  local actual="$3"
  if [ "$actual" = "$expected" ]; then
    echo "  ✅ $test_name (status: $actual)"
    ((PASS++))
  else
    echo "  ❌ $test_name (expected: $expected, got: $actual)"
    ((FAIL++))
  fi
}

assert_contains() {
  local test_name="$1"
  local expected="$2"
  local actual="$3"
  if echo "$actual" | grep -q "$expected"; then
    echo "  ✅ $test_name"
    ((PASS++))
  else
    echo "  ❌ $test_name (expected to contain: '$expected')"
    echo "     actual: $actual"
    ((FAIL++))
  fi
}

echo "=== MCP Server Tests ==="
echo ""

# Test 1: Auth rejection - no token
echo "Test 1: No auth token → 401"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}}')
assert_status "No auth returns 401" "401" "$STATUS"

# Test 2: Auth rejection - wrong token
echo "Test 2: Wrong Bearer token → 401"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer wrong-token" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}}')
assert_status "Wrong token returns 401" "401" "$STATUS"

# Test 3: Initialize
echo "Test 3: Initialize request"
RESPONSE=$(curl -s -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}}')
assert_contains "Initialize returns jsonrpc 2.0" '"jsonrpc":"2.0"' "$RESPONSE"
assert_contains "Initialize returns result" '"result"' "$RESPONSE"
assert_contains "Initialize has protocolVersion" '"protocolVersion"' "$RESPONSE"
assert_contains "Initialize has capabilities" '"capabilities"' "$RESPONSE"
assert_contains "Initialize has serverInfo" '"serverInfo"' "$RESPONSE"

# Test 4: tools/list
echo "Test 4: tools/list"
RESPONSE=$(curl -s -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
assert_contains "tools/list returns jsonrpc 2.0" '"jsonrpc":"2.0"' "$RESPONSE"
assert_contains "tools/list has tools array" '"tools"' "$RESPONSE"
assert_contains "tools/list has hello tool" '"hello"' "$RESPONSE"

# Test 5: tools/call hello
echo "Test 5: tools/call hello"
RESPONSE=$(curl -s -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"hello"}}')
assert_contains "tools/call returns jsonrpc 2.0" '"jsonrpc":"2.0"' "$RESPONSE"
assert_contains "tools/call has content" '"content"' "$RESPONSE"
assert_contains "tools/call returns Live long and prosper" 'Live long and prosper' "$RESPONSE"

# Test 6: ping
echo "Test 6: ping"
RESPONSE=$(curl -s -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":4,"method":"ping"}')
assert_contains "ping returns jsonrpc 2.0" '"jsonrpc":"2.0"' "$RESPONSE"
assert_contains "ping has result" '"result"' "$RESPONSE"

# Test 7: Notification (no id) → 202
echo "Test 7: Notification → 202"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}')
assert_status "Notification returns 202" "202" "$STATUS"

# Test 8: CORS preflight
echo "Test 8: CORS OPTIONS"
HEADERS=$(curl -s -D - -o /dev/null -X OPTIONS "$BASE_URL" \
  -H "Access-Control-Request-Method: POST" \
  -H "Origin: https://claude.ai")
assert_contains "CORS has Access-Control-Allow-Origin" 'Access-Control-Allow-Origin' "$HEADERS"
assert_contains "CORS allows mcp-session-id" 'mcp-session-id' "$HEADERS"
assert_contains "CORS allows mcp-protocol-version" 'mcp-protocol-version' "$HEADERS"

echo ""
echo "=== Results: $PASS passed, $FAIL failed ==="

if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
exit 0
