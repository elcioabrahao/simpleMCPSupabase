// HelloElcio MCP Server — Supabase Edge Function
// Hand-rolled MCP protocol (no SDK dependency for Deno compatibility)

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function unauthorized(): Response {
  return new Response("Unauthorized", { status: 401, headers: corsHeaders });
}

Deno.serve(async (req: Request): Promise<Response> => {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  // Auth check
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return unauthorized();
  const token = authHeader.slice(7);
  const expected = Deno.env.get("MCP_API_KEY");
  if (!expected || token !== expected) return unauthorized();

  // Only POST
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  // Parse body
  let body: { jsonrpc?: string; id?: number | string | null; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, 400);
  }

  // Notifications (no id) → 202
  if (body.id === undefined || body.id === null) {
    return new Response(null, { status: 202, headers: corsHeaders });
  }

  const { id, method, params } = body;

  // Route methods
  switch (method) {
    case "initialize":
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "hello-mcp", version: "1.0.0" },
        },
      });

    case "tools/list":
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          tools: [
            {
              name: "hello",
              description: "Returns a greeting: Live long and prosper!",
              inputSchema: { type: "object", properties: {}, required: [] },
            },
          ],
        },
      });

    case "tools/call":
      if (params?.name === "hello") {
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: "Live long and prosper!" }],
            isError: false,
          },
        });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool: ${params?.name}` },
      });

    case "ping":
      return jsonResponse({ jsonrpc: "2.0", id, result: {} });

    default:
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
  }
});
