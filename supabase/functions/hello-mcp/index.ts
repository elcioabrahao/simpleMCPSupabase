// HelloElcio MCP Server — Supabase Edge Function
// Implements MCP protocol + OAuth 2.1 authorization server
// Strategy: allow initialize without auth (Claude discovery), require auth for tools

const PROJECT_URL = "https://nuuypurumnjddlegljct.supabase.co";
const AUTH_URL = `${PROJECT_URL}/auth/v1`;
const FN_BASE = `${PROJECT_URL}/functions/v1/hello-mcp`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version",
};

function jsonRes(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

function htmlRes(html: string): Response {
  return new Response(html, { headers: { ...corsHeaders, "Content-Type": "text/html" } });
}

function unauthorized(): Response {
  return new Response(JSON.stringify({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Unauthorized" },
    id: null,
  }), {
    status: 401,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer realm="mcp", resource_metadata="${FN_BASE}/.well-known/oauth-protected-resource"`,
    },
  });
}

function generateId(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

async function signJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const h = { alg: "HS256", typ: "JWT" };
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const data = `${b64(h)}.${b64(payload)}`;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  const es = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${data}.${es}`;
}

async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    const p = token.split(".");
    if (p.length !== 3) return null;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(p[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    if (!await crypto.subtle.verify("HMAC", key, sig, enc.encode(`${p[0]}.${p[1]}`))) return null;
    const payload = JSON.parse(atob(p[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

function prm() {
  return { resource: FN_BASE, authorization_servers: [`${FN_BASE}/.well-known/oauth-authorization-server`], scopes_supported: ["mcp:tools"], bearer_methods_supported: ["header"] };
}

function oauthMeta() {
  return {
    issuer: FN_BASE, authorization_endpoint: `${FN_BASE}/oauth/authorize`,
    token_endpoint: `${FN_BASE}/oauth/token`, registration_endpoint: `${FN_BASE}/oauth/register`,
    scopes_supported: ["mcp:tools"], response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["client_secret_post", "none"],
    code_challenge_methods_supported: ["S256"],
  };
}

// ─── MCP handler ───────────────────────────────────────────

async function handleMcp(req: Request, jwtSecret: string): Promise<Response> {
  if (req.method === "GET") {
    return new Response(null, { status: 405, headers: { ...corsHeaders, "Accept-Post": "application/json" } });
  }
  if (req.method !== "POST") return new Response(null, { status: 405, headers: corsHeaders });

  let body: { id?: number | string | null; method?: string; params?: Record<string, unknown> };
  try { body = await req.json(); } catch {
    return jsonRes({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, 400);
  }

  // Notifications → 202
  if (body.id === undefined || body.id === null) return new Response(null, { status: 202, headers: corsHeaders });

  const { id, method, params } = body;

  // Allow initialize without auth (Claude needs this for initial discovery)
  if (method === "initialize") {
    return jsonRes({
      jsonrpc: "2.0", id,
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "hello-mcp", version: "1.0.0" },
      },
    });
  }

  // Allow ping without auth
  if (method === "ping") {
    return jsonRes({ jsonrpc: "2.0", id, result: {} });
  }

  // All other methods require auth
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return unauthorized();
  const token = authHeader.slice(7);
  const claims = await verifyJwt(token, jwtSecret);
  if (!claims || claims.scope !== "mcp:tools") return unauthorized();

  switch (method) {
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
    default:
      return jsonRes({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

// ─── OAuth handlers (unchanged) ────────────────────────────

async function handleRegister(req: Request): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
  let b: { client_name?: string; redirect_uris?: string[]; grant_types?: string[] };
  try { b = await req.json(); } catch { return jsonRes({ error: "invalid_request" }, 400); }
  return jsonRes({
    client_id: generateId(), client_secret: generateId(),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: b.redirect_uris || [],
    grant_types: b.grant_types || ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "client_secret_post",
  }, 201);
}

async function handleAuthorize(req: Request, anonKey: string): Promise<Response> {
  const url = new URL(req.url);
  const redirectUri = url.searchParams.get("redirect_uri") || "";
  const state = url.searchParams.get("state") || "";
  const cc = url.searchParams.get("code_challenge") || "";
  if (!redirectUri) return jsonRes({ error: "invalid_request" }, 400);
  const cb = new URL(`${FN_BASE}/oauth/callback`);
  cb.searchParams.set("redirect_uri", redirectUri);
  cb.searchParams.set("state", state);
  if (cc) cb.searchParams.set("code_challenge", cc);

  return htmlRes(`<!DOCTYPE html><html><head><title>HelloElcio MCP</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:-apple-system,sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0f172a;color:#e2e8f0}.c{background:#1e293b;padding:2rem;border-radius:12px;max-width:400px;width:90%;text-align:center}h1{font-size:1.5rem;margin-bottom:.5rem}p{color:#94a3b8;margin-bottom:1.5rem;font-size:.9rem}input{width:100%;padding:.75rem;margin-bottom:1rem;border:1px solid #334155;border-radius:8px;background:#0f172a;color:#e2e8f0;font-size:1rem}button{width:100%;padding:.75rem;border:none;border-radius:8px;background:#3b82f6;color:#fff;font-size:1rem;cursor:pointer;margin-bottom:.5rem}button:hover{background:#2563eb}.d{color:#475569;margin:1rem 0;font-size:.8rem}.ob{background:0 0;border:1px solid #334155;color:#e2e8f0}.ob:hover{background:#334155}#e{color:#f87171;margin-top:1rem;font-size:.85rem}#s{color:#4ade80;margin-top:1rem;display:none}</style></head><body>
<div class="c"><h1>🖖 HelloElcio MCP</h1><p>Sign in to connect</p>
<input type="email" id="em" placeholder="Email"><button onclick="ml()">Magic Link</button>
<div class="d">— or —</div><button class="ob" onclick="oa('google')">Google</button><button class="ob" onclick="oa('github')">GitHub</button>
<div id="e"></div><div id="s">Check your email!</div></div>
<script>const A="${AUTH_URL}",K="${anonKey}",C="${cb.toString()}";
async function ml(){const e=document.getElementById("em").value;if(!e){document.getElementById("e").textContent="Enter email";return}
const r=await fetch(A+"/otp",{method:"POST",headers:{"Content-Type":"application/json","apikey":K},body:JSON.stringify({email:e,options:{email_redirect_to:C}})});
r.ok?(document.getElementById("s").style.display="block",document.getElementById("e").textContent=""):document.getElementById("e").textContent="Failed"}
async function oa(p){const r=await fetch(A+"/authorize?provider="+p+"&redirect_to="+encodeURIComponent(C),{headers:{apikey:K},redirect:"follow"});
r.redirected?window.location.href=r.url:(await r.json()).url&&(window.location.href=r.url)}</script></body></html>`);
}

async function handleCallback(req: Request, jwtSecret: string): Promise<Response> {
  const url = new URL(req.url);
  const ru = url.searchParams.get("redirect_uri") || "";
  const st = url.searchParams.get("state") || "";
  return htmlRes(`<!DOCTYPE html><html><head><title>Signing in...</title></head><body><p>Completing...</p>
<script>(async()=>{const h=new URLSearchParams(location.hash.slice(1)),at=h.get("access_token");
if(!at){document.body.innerHTML="<p>No token</p>";return}
let u;try{u=JSON.parse(atob(at.split('.')[1])).sub}catch(e){document.body.innerHTML="<p>Error</p>";return}
const r=await fetch("${FN_BASE}/oauth/generate-code",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:u,redirect_uri:"${ru}"})});
const d=await r.json();if(d.code){const t=new URL("${ru}");t.searchParams.set("code",d.code);if("${st}")t.searchParams.set("state","${st}");location.href=t}else document.body.innerHTML="<p>Error</p>"})();</script></body></html>`);
}

async function handleGenCode(req: Request, jwtSecret: string): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
  let b: { user_id?: string; redirect_uri?: string };
  try { b = await req.json(); } catch { return jsonRes({ error: "invalid_request" }, 400); }
  if (!b.user_id) return jsonRes({ error: "invalid_request" }, 400);
  return jsonRes({ code: await signJwt({ type: "auth_code", user_id: b.user_id, redirect_uri: b.redirect_uri, scope: "mcp:tools", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 }, jwtSecret) });
}

async function handleToken(req: Request, jwtSecret: string): Promise<Response> {
  if (req.method !== "POST") return jsonRes({ error: "invalid_request" }, 400);
  const ct = req.headers.get("content-type") || "";
  let grantType: string | null, code: string | null;
  if (ct.includes("application/x-www-form-urlencoded")) {
    const f = await req.formData(); grantType = f.get("grant_type") as string | null; code = f.get("code") as string | null;
  } else {
    const b = await req.json(); grantType = b.grant_type; code = b.code;
  }
  if (grantType !== "authorization_code") return jsonRes({ error: "unsupported_grant_type" }, 400);
  if (!code) return jsonRes({ error: "invalid_request" }, 400);
  const cc = await verifyJwt(code, jwtSecret);
  if (!cc || cc.type !== "auth_code") return jsonRes({ error: "invalid_grant" }, 400);
  const at = await signJwt({ sub: cc.user_id, scope: cc.scope, iss: FN_BASE, aud: FN_BASE, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }, jwtSecret);
  const rt = await signJwt({ type: "refresh", sub: cc.user_id, scope: cc.scope, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 86400 * 30 }, jwtSecret);
  return jsonRes({ access_token: at, token_type: "Bearer", expires_in: 3600, refresh_token: rt, scope: cc.scope });
}

// ─── Main ──────────────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/hello-mcp/, "") || "/";
  const jwtSecret = Deno.env.get("JWT_SECRET") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

  // Discovery
  if (path === "/.well-known/oauth-protected-resource") return jsonRes(prm());
  if (path === "/.well-known/oauth-authorization-server") return jsonRes(oauthMeta());

  // OAuth
  if (path === "/oauth/register" && req.method === "POST") return handleRegister(req);
  if (path === "/oauth/authorize") return handleAuthorize(req, anonKey);
  if (path === "/oauth/callback") return handleCallback(req, jwtSecret);
  if (path === "/oauth/generate-code" && req.method === "POST") return handleGenCode(req, jwtSecret);
  if (path === "/oauth/token" && req.method === "POST") return handleToken(req, jwtSecret);

  // Health
  if (path === "/health") return jsonRes({ status: "ok" });

  // MCP
  return handleMcp(req, jwtSecret);
});
