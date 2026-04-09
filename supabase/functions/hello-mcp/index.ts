import { McpServer } from "npm:@modelcontextprotocol/sdk/dist/esm/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "npm:@modelcontextprotocol/sdk/dist/esm/server/webStandardStreamableHttp.js";
import { z } from "npm:zod";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
};

Deno.serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  // Validate Bearer token
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response("Unauthorized", {
      status: 401,
      headers: corsHeaders,
    });
  }
  const token = authHeader.slice(7);
  const expectedKey = Deno.env.get("MCP_API_KEY");
  if (!expectedKey || token !== expectedKey) {
    return new Response("Unauthorized", {
      status: 401,
      headers: corsHeaders,
    });
  }

  // Only POST allowed (stateless mode)
  if (req.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405,
      headers: corsHeaders,
    });
  }

  // Read body for notification detection
  const bodyText = await req.text();
  let parsedBody: { id?: unknown } | null = null;
  try {
    parsedBody = JSON.parse(bodyText);
  } catch {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  // JSON-RPC notifications have no id field → return 202 with no body
  if (parsedBody && !("id" in parsedBody)) {
    return new Response(null, { status: 202, headers: corsHeaders });
  }

  // Create fresh transport and server per request (stateless mode)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  const server = new McpServer({ name: "hello-mcp", version: "1.0.0" });

  // Register the hello tool
  server.registerTool(
    "hello",
    {
      description: "Returns a greeting",
      inputSchema: {},
    },
    async () => ({
      content: [{ type: "text" as const, text: "Live long and prosper!" }],
      isError: false,
    }),
  );

  try {
    await server.connect(transport);

    // Reconstruct request with unconsumed body for transport
    const reconstructedReq = new Request(req.url, {
      method: req.method,
      headers: req.headers,
      body: bodyText,
    });

    const response = await transport.handleRequest(reconstructedReq);

    // Add CORS headers to transport response
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders)) {
      headers.set(key, value);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } finally {
    await server.close();
  }
});
