export {};

const url = process.env.LOOMA_MCP_URL ?? "http://localhost:3000/mcp";
const token = process.env.LOOMA_AGENT_TOKEN;
const writeSmoke = process.env.LOOMA_MCP_SMOKE_WRITE === "1";

if (!token) {
  console.error("Set LOOMA_AGENT_TOKEN to a token created in Settings -> Agent access.");
  process.exit(1);
}

async function rpc(method: string, params?: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
    if (dataLine) return JSON.parse(dataLine.slice(5).trim());
    throw new Error(`Unexpected response: ${text.slice(0, 300)}`);
  }
}

const init = await rpc("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "looma-mcp-smoke", version: "1.0.0" },
});
console.log("server:", init.result?.serverInfo ?? init.error ?? init.result);

const tools = await rpc("tools/list", {});
console.log(
  "tools:",
  tools.result?.tools?.map((tool: { name: string }) => tool.name) ?? tools.error,
);

const overview = await rpc("tools/call", {
  name: "vault_overview",
  arguments: {},
});
const content = overview.result?.content;
console.log(
  "vault_overview:",
  JSON.stringify(content ?? overview.error ?? overview.result).slice(0, 800),
);

if (writeSmoke) {
  const stamp = new Date().toISOString();
  const captured = await rpc("tools/call", {
    name: "capture_note",
    arguments: {
      title: `MCP smoke ${stamp}`,
      content: `Created by scripts/mcp-smoke.ts at ${stamp}.`,
      tags: ["mcp-smoke"],
      clientRequestId: `mcp-smoke-${stamp}`,
    },
  });
  console.log(
    "capture_note:",
    JSON.stringify(
      captured.result?.structuredContent ?? captured.result?.content ?? captured.error,
    ).slice(0, 800),
  );

  const result = captured.result?.structuredContent as
    | { status?: string; itemId?: string; proposalId?: string }
    | undefined;
  if (result?.status === "proposed" && result.proposalId) {
    const proposals = await rpc("tools/call", {
      name: "list_proposals",
      arguments: {},
    });
    console.log(
      "list_proposals:",
      JSON.stringify(proposals.result?.structuredContent ?? proposals.error).slice(0, 800),
    );
  } else if (result?.itemId) {
    const read = await rpc("tools/call", {
      name: "read_item",
      arguments: { itemId: result.itemId, maxBytes: 4096 },
    });
    console.log("read_item:", JSON.stringify(read.result?.content ?? read.error).slice(0, 800));
  }
}
