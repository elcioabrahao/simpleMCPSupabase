// HelloElcio MCP Server — Supabase Edge Function
// Implements MCP protocol + OAuth 2.1 authorization server
// Uses Supabase Auth for user authentication

const PROJECT_URL = "https://nuuypurumnjddlegljct.supabase.co";
const AUTH_URL = `${PROJECT_URL}/auth/v1`;
const FN_BASE = `${PROJECT_URL}/functions/v1/hello-mcp`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
};

// ─── Helpers ───────────────────────────────────────────────

function jsonRes(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders },
  });
}

function htmlRes(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { ...corsHeaders, "Content-Type": "text/html" },
  });
}

function unauthorized(): Response {
  return new Response("Unauthorized", {
    status: 401,
    headers: {
      ...corsHeaders,
      "WWW-Authenticate": `Bearer realm="mcp", resource_metadata="${FN_BASE}/.well-known/oauth-protected-resource"`,
    },
  });
}

function generateId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const header = { alg: "HS256", typ: "JWT" };
  const toBase64url = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const encodedHeader = toBase64url(header);
  const encodedPayload = toBase64url(payload);
  const data = `${encodedHeader}.${encodedPayload}`;
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  const encodedSig = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${data}.${encodedSig}`;
}

async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
    );
    const sig = Uint8Array.from(
      atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0),
    );
    const valid = await crypto.subtle.verify("HMAC", key, sig, encoder.encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ─── OAuth metadata documents ──────────────────────────────

function protectedResourceMetadata() {
  return {
    resource: FN_BASE,
    authorization_servers: [`${FN_BASE}/.well-known/oauth-authorization-server`],
    scopes_supported: ["mcp:tools"],
    bearer_methods_supported: ["header"],
  };
}

function authorizationServerMetadata() {
  return {
    issuer: FN_BASE,
    authorization_endpoint: `${FN_BASE}/oauth/authorize`,
    token_endpoint: `${FN_BASE}/oauth/token`,
    registration_endpoint: `${FN_BASE}/oauth/register`,
    scopes_supported: ["mcp:tools"],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["client_secret_post", "none"],
    code_challenge_methods_supported: ["S256"],
  };
}

// ─── MCP handler ───────────────────────────────────────────

async function handleMcp(req: Request, jwtSecret: string): Promise<Response> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return unauthorized();
  const token = authHeader.slice(7);
  const claims = await verifyJwt(token, jwtSecret);
  if (!claims || claims.scope !== "mcp:tools") return unauthorized();

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  let body: { id?: number | string | null; method?: string; params?: Record<string, unknown> };
  try { body = await req.json(); } catch {
    return jsonRes({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, 400);
  }

  if (body.id === undefined || body.id === null) {
    return new Response(null, { status: 202, headers: corsHeaders });
  }

  const { id, method, params } = body;
  switch (method) {
    case "initialize":
      return jsonRes({ jsonrpc: "2.0", id, result: {
        protocolVersion: "2025-06-18", capabilities: { tools: {} },
        serverInfo: { name: "hello-mcp", version: "1.0.0" },
      }});
    case "tools/list":
      return jsonRes({ jsonrpc: "2.0", id, result: {
        tools: [{ name: "hello", description: "Returns a greeting: Live long and prosper!",
          inputSchema: { type: "object", properties: {}, required: [] } }],
      }});
    case "tools/call":
      if (params?.name === "hello") {
        return jsonRes({ jsonrpc: "2.0", id, result: {
          content: [{ type: "text", text: "Live long and prosper!" }], isError: false,
        }});
      }
      return jsonRes({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
    case "ping":
      return jsonRes({ jsonrpc: "2.0", id, result: {} });
    default:
      return jsonRes({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

// ─── OAuth handlers ────────────────────────────────────────

async function handleRegister(req: Request): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
  let body: { client_name?: string; redirect_uris?: string[]; grant_types?: string[] };
  try { body = await req.json(); } catch { return jsonRes({ error: "invalid_request" }, 400); }

  return jsonRes({
    client_id: generateId(),
    client_secret: generateId(),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: body.redirect_uris || [],
    grant_types: body.grant_types || ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "client_secret_post",
  }, 201);
}

async function handleAuthorize(req: Request, supabaseAnonKey: string): Promise<Response> {
  const url = new URL(req.url);
  const clientId = url.searchParams.get("client_id");
  const redirectUri = url.searchParams.get("redirect_uri");
  const state = url.searchParams.get("state") || "";
  const codeChallenge = url.searchParams.get("code_challenge") || "";

  if (!clientId || !redirectUri) {
    return jsonRes({ error: "invalid_request", error_description: "Missing client_id or redirect_uri" }, 400);
  }

  // Callback URL that handles the post-auth redirect
  const callbackUrl = new URL(`${FN_BASE}/oauth/callback`);
  callbackUrl.searchParams.set("redirect_uri", redirectUri);
  callbackUrl.searchParams.set("state", state);
  if (codeChallenge) callbackUrl.searchParams.set("code_challenge", codeChallenge);

  const html = `<!DOCTYPE html>
<html>
<head><title>HelloElcio MCP - Sign In</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
         display:flex; justify-content:center; align-items:center;
         min-height:100vh; background:#0f172a; color:#e2e8f0; }
  .card { background:#1e293b; padding:2rem; border-radius:12px; max-width:400px; width:90%; text-align:center; }
  h1 { font-size:1.5rem; margin-bottom:.5rem; }
  p { color:#94a3b8; margin-bottom:1.5rem; font-size:.9rem; }
  input { width:100%; padding:.75rem; margin-bottom:1rem; border:1px solid #334155;
          border-radius:8px; background:#0f172a; color:#e2e8f0; font-size:1rem; }
  button { width:100%; padding:.75rem; border:none; border-radius:8px;
           background:#3b82f6; color:white; font-size:1rem; cursor:pointer; margin-bottom:.5rem; }
  button:hover { background:#2563eb; }
  .divider { color:#475569; margin:1rem 0; font-size:.8rem; }
  .oauth-btn { background:transparent; border:1px solid #334155; color:#e2e8f0; }
  .oauth-btn:hover { background:#334155; }
  #error { color:#f87171; margin-top:1rem; font-size:.85rem; }
  #success { color:#4ade80; margin-top:1rem; display:none; }
</style>
</head>
<body>
<div class="card">
  <h1>🖖 HelloElcio MCP</h1>
  <p>Sign in to connect your MCP server</p>
  <input type="email" id="email" placeholder="Email address" />
  <button onclick="sendMagicLink()">Send Magic Link</button>
  <div class="divider">— or —</div>
  <button class="oauth-btn" onclick="signInWith('google')">Continue with Google</button>
  <button class="oauth-btn" onclick="signInWith('github')">Continue with GitHub</button>
  <div id="error"></div>
  <div id="success">Check your email for the magic link!</div>
</div>
<script>
const AUTH_URL = "${AUTH_URL}";
const ANON_KEY = "${supabaseAnonKey}";
const CALLBACK = "${callbackUrl.toString()}";

async function sendMagicLink() {
  const email = document.getElementById("email").value;
  if (!email) { document.getElementById("error").textContent = "Enter your email"; return; }
  try {
    const res = await fetch(AUTH_URL + "/otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": ANON_KEY },
      body: JSON.stringify({ email, options: { email_redirect_to: CALLBACK } })
    });
    if (res.ok) { document.getElementById("success").style.display = "block"; document.getElementById("error").textContent = ""; }
    else { const d = await res.json(); document.getElementById("error").textContent = d.msg || "Failed"; }
  } catch(e) { document.getElementById("error").textContent = "Network error"; }
}

async function signInWith(provider) {
  const res = await fetch(AUTH_URL + "/authorize?provider=" + provider + "&redirect_to=" + encodeURIComponent(CALLBACK), {
    headers: { "apikey": ANON_KEY }, redirect: "follow"
  });
  if (res.redirected) { window.location.href = res.url; }
  else { const d = await res.json(); if (d.url) window.location.href = d.url; }
}
</script>
</body></html>`;
  return htmlRes(html);
}

async function handleCallback(req: Request, jwtSecret: string): Promise<Response> {
  const url = new URL(req.url);
  const redirectUri = url.searchParams.get("redirect_uri") || "";
  const state = url.searchParams.get("state") || "";
  const codeChallenge = url.searchParams.get("code_challenge") || "";

  // Supabase Auth redirects back with tokens in URL fragment
  // This page extracts the user ID and generates an auth code
  const html = `<!DOCTYPE html>
<html><head><title>Completing sign in...</title></head>
<body><p>Completing sign in...</p>
<script>
(async () => {
  // Extract tokens from URL hash (Supabase puts access_token there)
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = hash.get("access_token");

  if (!accessToken) {
    document.body.innerHTML = "<p>No authentication token found. Please try again.</p>";
    return;
  }

  // Extract user ID from JWT payload
  let userId;
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1]));
    userId = payload.sub;
  } catch(e) {
    document.body.innerHTML = "<p>Invalid token format.</p>";
    return;
  }

  // Generate auth code via our endpoint
  const res = await fetch("${FN_BASE}/oauth/generate-code", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, redirect_uri: "${redirectUri}", code_challenge: "${codeChallenge}" })
  });
  const data = await res.json();

  if (data.code) {
    const target = new URL("${redirectUri}");
    target.searchParams.set("code", data.code);
    if ("${state}") target.searchParams.set("state", "${state}");
    window.location.href = target.toString();
  } else {
    document.body.innerHTML = "<p>Error: " + (data.error || "Unknown") + "</p>";
  }
})();
</script></body></html>`;
  return htmlRes(html);
}

async function handleGenerateCode(req: Request, jwtSecret: string): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
  let body: { user_id?: string; redirect_uri?: string; code_challenge?: string };
  try { body = await req.json(); } catch { return jsonRes({ error: "invalid_request" }, 400); }
  if (!body.user_id) return jsonRes({ error: "invalid_request" }, 400);

  const code = await signJwt({
    type: "auth_code", user_id: body.user_id, redirect_uri: body.redirect_uri,
    code_challenge: body.code_challenge, scope: "mcp:tools",
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300,
  }, jwtSecret);

  return jsonRes({ code });
}

async function handleToken(req: Request, jwtSecret: string): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "invalid_request" }, 400);

  const contentType = req.headers.get("content-type") || "";
  let grantType: string | null, code: string | null, clientId: string | null,
      clientSecret: string | null, codeVerifier: string | null, redirectUri: string | null;

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    grantType = form.get("grant_type") as string | null;
    code = form.get("code") as string | null;
    clientId = form.get("client_id") as string | null;
    clientSecret = form.get("client_secret") as string | null;
    codeVerifier = form.get("code_verifier") as string | null;
    redirectUri = form.get("redirect_uri") as string | null;
  } else {
    const body = await req.json();
    grantType = body.grant_type; code = body.code; clientId = body.client_id;
    clientSecret = body.client_secret; codeVerifier = body.code_verifier; redirectUri = body.redirect_uri;
  }

  if (grantType !== "authorization_code") return jsonRes({ error: "unsupported_grant_type" }, 400);
  if (!code) return jsonRes({ error: "invalid_request", error_description: "Missing code" }, 400);

  const codeClaims = await verifyJwt(code, jwtSecret);
  if (!codeClaims || codeClaims.type !== "auth_code") {
    return jsonRes({ error: "invalid_grant", error_description: "Invalid or expired code" }, 400);
  }

  const accessToken = await signJwt({
    sub: codeClaims.user_id, scope: codeClaims.scope, iss: FN_BASE, aud: FN_BASE,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
  }, jwtSecret);

  const refreshToken = await signJwt({
    type: "refresh", sub: codeClaims.user_id, scope: codeClaims.scope,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 86400 * 30,
  }, jwtSecret);

  return jsonRes({
    access_token: accessToken, token_type: "Bearer", expires_in: 3600,
    refresh_token: refreshToken, scope: codeClaims.scope,
  });
}

// ─── Main handler ──────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  // Supabase passes path as /hello-mcp/... — strip the function name prefix
  const path = url.pathname.replace(/^\/hello-mcp/, "") || "/";

  const jwtSecret = Deno.env.get("JWT_SECRET") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

  // OAuth discovery endpoints (no auth required)
  if (path === "/.well-known/oauth-protected-resource") return jsonRes(protectedResourceMetadata());
  if (path === "/.well-known/oauth-authorization-server") return jsonRes(authorizationServerMetadata());

  // OAuth flow endpoints (no auth required)
  if (path === "/oauth/register" && req.method === "POST") return handleRegister(req);
  if (path === "/oauth/authorize") return handleAuthorize(req, supabaseAnonKey);
  if (path === "/oauth/callback") return handleCallback(req, jwtSecret);
  if (path === "/oauth/generate-code" && req.method === "POST") return handleGenerateCode(req, jwtSecret);
  if (path === "/oauth/token" && req.method === "POST") return handleToken(req, jwtSecret);

  // Health check
  if (path === "/health") return jsonRes({ status: "ok", server: "hello-mcp", version: "1.0.0" });

  // Default: MCP endpoint (requires auth)
  return handleMcp(req, jwtSecret);
});
