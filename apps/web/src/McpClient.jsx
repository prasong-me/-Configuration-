import React, { useMemo, useRef, useState } from "react";
import "./mcp-client.css";

const DEFAULT_ENDPOINT = "https://user-side-core-system.onrender.com/mcp";
const REQUIRED_TOOLS = ["list_registry", "read_exact", "read_range", "verify_hash", "propose_update"];
const PROTOCOL_VERSION = "2025-03-26";

function readSession(key, fallback = "") {
  try { return window.sessionStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function writeSession(key, value) {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch { /* Storage may be unavailable in restricted browser contexts. */ }
}
async function decodeRpcResponse(response) {
  const body = await response.text();
  if (!body) return null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    const data = body.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).filter(Boolean);
    const payload = data.at(-1);
    return payload ? JSON.parse(payload) : null;
  }
  return JSON.parse(body);
}

export function McpClient() {
  const [endpoint, setEndpoint] = useState(() => readSession("iris8.mcp.endpoint", DEFAULT_ENDPOINT));
  const [token, setToken] = useState(() => readSession("iris8.mcp.userSideCoreToken"));
  const [sessionId, setSessionId] = useState(() => readSession("iris8.mcp.sessionId"));
  const [initialized, setInitialized] = useState(false);
  const [tools, setTools] = useState([]);
  const [argumentsByTool, setArgumentsByTool] = useState({});
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const availableTools = useMemo(() => {
    const serverNames = new Set(tools.map(tool => tool.name));
    return REQUIRED_TOOLS.map(name => ({ name, discovered: serverNames.has(name), serverTool: tools.find(tool => tool.name === name) }));
  }, [tools]);

  const rpc = async (method, params, { notification = false } = {}) => {
    const url = endpoint.trim();
    if (!url) throw new Error("กรุณาระบุ MCP Endpoint");
    const headers = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream" };
    if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
    if (sessionId) headers["MCP-Session-Id"] = sessionId;
    headers["MCP-Protocol-Version"] = PROTOCOL_VERSION;
    const payload = { jsonrpc: "2.0", method, ...(notification ? {} : { id: ++requestId.current }), ...(params === undefined ? {} : { params }) };
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
    const nextSession = response.headers.get("MCP-Session-Id");
    if (nextSession) {
      setSessionId(nextSession);
      writeSession("iris8.mcp.sessionId", nextSession);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 1200)}`);
    if (notification) return null;
    const result = await decodeRpcResponse(response);
    if (result?.error) throw new Error(`JSON-RPC ${result.error.code}: ${result.error.message}`);
    if (!result || result.jsonrpc !== "2.0") throw new Error("MCP server did not return a valid JSON-RPC 2.0 response");
    return result.result;
  };

  const run = async (label, task) => {
    setBusy(true); setError("");
    try {
      const result = await task();
      setOutput(JSON.stringify({ operation: label, result }, null, 2));
    } catch (cause) {
      setError(cause?.message || String(cause));
      setOutput("");
    } finally { setBusy(false); }
  };

  const initialize = () => run("initialize", async () => {
    writeSession("iris8.mcp.endpoint", endpoint.trim());
    const result = await rpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "configuration-platform-web", version: "0.1.0" }
    });
    await rpc("notifications/initialized", undefined, { notification: true });
    setInitialized(true);
    return result;
  });

  const listTools = () => run("tools/list", async () => {
    const result = await rpc("tools/list", {});
    setTools(Array.isArray(result?.tools) ? result.tools : []);
    return result;
  });

  const callTool = (name) => run(`tools/call: ${name}`, async () => {
    const raw = argumentsByTool[name] ?? "{}";
    let args;
    try { args = JSON.parse(raw); } catch { throw new Error(`Arguments for ${name} must be valid JSON`); }
    if (!args || Array.isArray(args) || typeof args !== "object") throw new Error("Tool arguments must be a JSON object");
    return rpc("tools/call", { name, arguments: args });
  });

  const clearToken = () => {
    setToken("");
    writeSession("iris8.mcp.userSideCoreToken", "");
  };

  return <section className="card mcp-client" aria-labelledby="mcp-client-title">
    <div className="mcp-client-heading">
      <div><span className="eyebrow">REMOTE TOOL CONNECTION</span><h2 id="mcp-client-title">MCP Client</h2><p>JSON-RPC 2.0 · Session-only credentials</p></div>
      <span className={initialized ? "mcp-state connected" : "mcp-state"}>{initialized ? "Initialized" : "Not initialized"}</span>
    </div>
    <label>Render MCP Endpoint<input value={endpoint} onChange={event => { setEndpoint(event.target.value); writeSession("iris8.mcp.endpoint", event.target.value); }} placeholder={DEFAULT_ENDPOINT} autoComplete="url"/></label>
    <label>USER_SIDE_CORE_TOKEN<input type="password" value={token} onChange={event => { setToken(event.target.value); writeSession("iris8.mcp.userSideCoreToken", event.target.value); }} autoComplete="off" placeholder="Enter token for this browser session"/></label>
    <p className="mcp-security-note">Token is stored only in this browser tab's sessionStorage. It is not included in source files or persisted by this application.</p>
    <div className="mcp-actions">
      <button type="button" className="primary-action" disabled={busy} onClick={initialize}>initialize</button>
      <button type="button" className="secondary-action" disabled={busy || !initialized} onClick={listTools}>tools/list</button>
      <button type="button" className="secondary-action" disabled={busy} onClick={() => run("clear session", async () => { setInitialized(false); setTools([]); setSessionId(""); writeSession("iris8.mcp.sessionId", ""); return { cleared: true }; })}>Reset session</button>
      <button type="button" className="secondary-action" disabled={busy || !token} onClick={clearToken}>Clear token</button>
    </div>
    <div className="mcp-tool-list"><h3>Required MCP Tools</h3>
      {availableTools.map(tool => <div className="mcp-tool" key={tool.name}>
        <div className="mcp-tool-title"><strong>{tool.name}</strong><span>{tool.discovered ? "Discovered" : "Awaiting tools/list"}</span></div>
        {tool.serverTool?.description && <p>{tool.serverTool.description}</p>}
        <label>Arguments (JSON)<textarea rows="3" spellCheck="false" value={argumentsByTool[tool.name] ?? "{}"} onChange={event => setArgumentsByTool(current => ({ ...current, [tool.name]: event.target.value }))}/></label>
        <button type="button" className="secondary-action" disabled={busy || !initialized} onClick={() => callTool(tool.name)}>Call {tool.name}</button>
      </div>)}
    </div>
    {busy && <p className="mcp-progress">Request in progress…</p>}
    {error && <pre className="mcp-error" role="alert">{error}</pre>}
    {output && <details className="technical-details" open><summary>Last MCP response</summary><pre>{output}</pre></details>}
  </section>;
}
