/**
 * HelloElcio MCP Server — Cloudflare Worker
 * Implements MCP protocol + OAuth 2.1 authorization server
 * Uses KV for state (DCR clients, auth codes)
 *
 * Flow:
 * 1. Claude connects → MCP endpoint returns 401 + WWW-Authenticate
 * 2. Claude fetches /.well-known/oauth-protected-resource
 * 3. Claude fetches /.well-known/oauth-authorization-server
 * 4. Claude registers via /register (DCR, stored in KV)
 * 5. Claude opens /authorize → user enters API key
 * 6. Callback generates auth code (stored in KV), redirects to Claude
 * 7. Claude exchanges code at /token → gets bearer token
 * 8. Claude uses bearer token with MCP endpoint
 */

export interface Env {
  MCP_DATA: KVNamespace;
  API_KEY: string;  // Worker secret — the shared API key
}

// ─── Helpers ───────────────────────────────────────────────

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", ...extra },
  });
}

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html", "Access-Control-Allow-Origin": "*" },
  });
}

function generateId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function baseUrl(req: Request): string {
  const url = new URL(req.url);
  return url.origin;
}

// ─── OAuth metadata ────────────────────────────────────────

function resourceMetadata(origin: string) {
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [`${origin}/.well-known/oauth-authorization-server`],
    scopes_supported: ["mcp:tools"],
    bearer_methods_supported: ["header"],
  };
}

function serverMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/authorize`,
    token_endpoint: `${origin}/token`,
    registration_endpoint: `${origin}/register`,
    scopes_supported: ["mcp:tools"],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["client_secret_post", "none"],
    code_challenge_methods_supported: ["S256"],
  };
}

// ─── MCP handler ───────────────────────────────────────────

async function handleMcp(req: Request, env: Env): Promise<Response> {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, content-type, mcp-session-id, mcp-protocol-version",
        "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
      },
    });
  }

  // GET → 405 (no SSE support)
  if (req.method === "GET") {
    return new Response(null, {
      status: 405,
      headers: { "Access-Control-Allow-Origin": "*", "Accept-Post": "application/json" },
    });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  // Check auth
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Unauthorized" }, id: null }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "WWW-Authenticate": `Bearer realm="mcp", resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource"`,
      },
    });
  }

  const token = auth.slice(7);
  const storedToken = await env.MCP_DATA.get(`token:${token}`);
  if (!storedToken) {
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Invalid token" }, id: null }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "WWW-Authenticate": `Bearer realm="mcp", resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource"`,
      },
    });
  }

  // Parse body
  let body: { id?: number | string | null; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, 400);
  }

  // Notifications → 202
  if (body.id === undefined || body.id === null) {
    return new Response(null, { status: 202 });
  }

  const { id, method, params } = body;

  switch (method) {
    case "initialize":
      return json({
        jsonrpc: "2.0", id,
        result: {
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "hello-mcp", version: "1.0.0" },
        },
      });
    case "tools/list":
      return json({
        jsonrpc: "2.0", id,
        result: {
          tools: [{
            name: "hello",
            description: "Returns a greeting: Live long and prosper!",
            inputSchema: { type: "object", properties: {}, required: [] },
          }],
        },
      });
    case "tools/call":
      if (params?.name === "hello") {
        return json({
          jsonrpc: "2.0", id,
          result: { content: [{ type: "text", text: "Live long and prosper!" }], isError: false },
        });
      }
      return json({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
    case "ping":
      return json({ jsonrpc: "2.0", id, result: {} });
    default:
      return json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

// ─── OAuth endpoints ───────────────────────────────────────

async function handleRegister(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: { client_name?: string; redirect_uris?: string[]; grant_types?: string[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }

  const clientId = generateId();
  const clientSecret = generateId();

  // Store client in KV
  await env.MCP_DATA.put(`client:${clientId}`, JSON.stringify({
    client_name: body.client_name || "MCP Client",
    client_secret: clientSecret,
    redirect_uris: body.redirect_uris || [],
    grant_types: body.grant_types || ["authorization_code", "refresh_token"],
    created_at: Math.floor(Date.now() / 1000),
  }), { expirationTtl: 86400 * 365 }); // 1 year

  return json({
    client_id: clientId,
    client_secret: clientSecret,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: body.redirect_uris || [],
    grant_types: body.grant_types || ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "client_secret_post",
  }, 201);
}

async function handleAuthorize(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const clientId = url.searchParams.get("client_id") || "";
  const redirectUri = url.searchParams.get("redirect_uri") || "";
  const state = url.searchParams.get("state") || "";

  if (!redirectUri) return json({ error: "invalid_request" }, 400);

  const origin = baseUrl(req);

  return html(`<!DOCTYPE html>
<html><head><title>HelloElcio MCP</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0f172a;color:#e2e8f0}
.c{background:#1e293b;padding:2rem;border-radius:12px;max-width:400px;width:90%;text-align:center}
h1{font-size:1.5rem;margin-bottom:.5rem}
p{color:#94a3b8;margin-bottom:1.5rem;font-size:.9rem}
input{width:100%;padding:.75rem;margin-bottom:1rem;border:1px solid #334155;border-radius:8px;background:#0f172a;color:#e2e8f0;font-size:1rem}
button{width:100%;padding:.75rem;border:none;border-radius:8px;background:#3b82f6;color:#fff;font-size:1rem;cursor:pointer}
button:hover{background:#2563eb}
#e{color:#f87171;margin-top:1rem;font-size:.85rem}
</style></head><body>
<div class="c">
<h1>🖖 HelloElcio MCP</h1>
<p>Enter your API key to connect</p>
<input type="password" id="key" placeholder="API Key" autofocus>
<button onclick="submit()">Connect</button>
<div id="e"></div>
</div>
<script>
async function submit() {
  const key = document.getElementById("key").value;
  if (!key) { document.getElementById("e").textContent = "Enter your API key"; return; }
  const res = await fetch("${origin}/authorize/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      client_id: "${clientId}",
      redirect_uri: "${redirectUri}",
      state: "${state}"
    })
  });
  const data = await res.json();
  if (data.redirect_url) {
    window.location.href = data.redirect_url;
  } else {
    document.getElementById("e").textContent = data.error || "Authentication failed";
  }
}
document.getElementById("key").addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
</script></body></html>`);
}

async function handleAuthorizeComplete(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: { api_key?: string; client_id?: string; redirect_uri?: string; state?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }

  // Validate API key
  if (body.api_key !== env.API_KEY) {
    return json({ error: "Invalid API key" }, 401);
  }

  // Generate auth code
  const code = generateId();

  // Store code in KV (5 min TTL)
  await env.MCP_DATA.put(`code:${code}`, JSON.stringify({
    client_id: body.client_id,
    redirect_uri: body.redirect_uri,
    scope: "mcp:tools",
    created_at: Math.floor(Date.now() / 1000),
  }), { expirationTtl: 300 });

  // Build redirect URL
  const redirectUrl = new URL(body.redirect_uri || "");
  redirectUrl.searchParams.set("code", code);
  if (body.state) redirectUrl.searchParams.set("state", body.state);

  return json({ redirect_url: redirectUrl.toString() });
}

async function handleToken(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "invalid_request" }, 400);

  const ct = req.headers.get("content-type") || "";
  let grantType: string | null, code: string | null;

  if (ct.includes("application/x-www-form-urlencoded")) {
    const f = await req.formData();
    grantType = f.get("grant_type") as string | null;
    code = f.get("code") as string | null;
  } else {
    const b = await req.json();
    grantType = b.grant_type;
    code = b.code;
  }

  if (grantType !== "authorization_code") {
    return json({ error: "unsupported_grant_type" }, 400);
  }

  if (!code) {
    return json({ error: "invalid_request", error_description: "Missing code" }, 400);
  }

  // Look up code in KV
  const codeDataStr = await env.MCP_DATA.get(`code:${code}`);
  if (!codeDataStr) {
    return json({ error: "invalid_grant", error_description: "Invalid or expired code" }, 400);
  }

  const codeData = JSON.parse(codeDataStr);

  // Delete used code (one-time use)
  await env.MCP_DATA.delete(`code:${code}`);

  // Generate access token
  const accessToken = generateId() + generateId(); // 64-char random token

  // Store token in KV (1 hour TTL)
  await env.MCP_DATA.put(`token:${accessToken}`, JSON.stringify({
    scope: codeData.scope,
    client_id: codeData.client_id,
    created_at: Math.floor(Date.now() / 1000),
  }), { expirationTtl: 3600 });

  // Generate refresh token
  const refreshToken = generateId() + generateId();
  await env.MCP_DATA.put(`refresh:${refreshToken}`, JSON.stringify({
    scope: codeData.scope,
    client_id: codeData.client_id,
    created_at: Math.floor(Date.now() / 1000),
  }), { expirationTtl: 86400 * 30 });

  return json({
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: refreshToken,
    scope: codeData.scope,
  });
}

// ─── Main router ───────────────────────────────────────────

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "authorization, content-type, mcp-session-id, mcp-protocol-version",
          "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
        },
      });
    }

    // Well-known endpoints (at root!)
    if (path === "/.well-known/oauth-protected-resource") {
      return json(resourceMetadata(url.origin));
    }
    if (path === "/.well-known/oauth-authorization-server") {
      return json(serverMetadata(url.origin));
    }

    // OAuth flow
    if (path === "/register" && req.method === "POST") {
      return handleRegister(req, env);
    }
    if (path === "/authorize" && req.method === "GET") {
      return handleAuthorize(req, env);
    }
    if (path === "/authorize/complete" && req.method === "POST") {
      return handleAuthorizeComplete(req, env);
    }
    if (path === "/token" && req.method === "POST") {
      return handleToken(req, env);
    }

    // MCP endpoint
    if (path === "/mcp") {
      return handleMcp(req, env);
    }

    // Health check
    if (path === "/health") {
      return json({ status: "ok", server: "hello-mcp", version: "1.0.0" });
    }

    // Root — redirect to MCP
    if (path === "/") {
      return new Response("HelloElcio MCP Server — use /mcp endpoint", {
        headers: { "Content-Type": "text/plain" },
      });
    }

    return new Response("Not found", { status: 404 });
  },
};
