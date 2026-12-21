/**
 * http-client.example.ts — Minimal Streamable HTTP MCP consumer example.
 *
 * Prerequisites:
 *   export DSH_MCP_AUTH_TOKEN="replace-with-random-secret"
 *   dsh-deep-research-mcp serve --http --host 127.0.0.1 --port 3456 --token-env DSH_MCP_AUTH_TOKEN
 */
export async function callMcpJsonRpc(
  url: string,
  token: string,
  method: string,
  params: Record<string, unknown>,
  id = 1,
): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`)
  }
  const text = await response.text()
  return text
}
