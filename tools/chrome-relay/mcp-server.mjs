#!/usr/bin/env node
/**
 * Zero-dependency Stdio JSON-RPC 2.0 MCP Server for Chrome Relay.
 *
 * Exposes 8 compact browser-control tools backed by your signed-in Chrome
 * profiles with ZERO "Allow remote debugging?" popups.
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const getStateFile = () =>
  process.env.CHROME_RELAY_STATE_FILE || path.join(__dirname, ".relay-daemon.json");

async function hubCall(method, route, body = null, timeoutMs = 60_000) {
  const stateFile = getStateFile();
  if (!fs.existsSync(stateFile)) {
    throw new Error(
      `Chrome Relay Hub is not running (${stateFile} missing). Start it with: node tools/chrome-relay/hub.mjs`,
    );
  }
  const st = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${st.port}${route}`, {
      method,
      headers: {
        authorization: `Bearer ${st.token}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.err || `Hub HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(t);
  }
}

export const TOOLS = [
  {
    name: "chrome_probe",
    description:
      "Inspect connected Chrome Extension profiles and allowed hosts with zero remote-debugging popups.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "chrome_list_tabs",
    description: "List open tabs in one connected Chrome profile or all profiles (read-only).",
    inputSchema: {
      type: "object",
      properties: {
        profile: {
          type: "string",
          description: "Profile alias (e.g. personal, work), 'auto', or 'all'.",
        },
      },
    },
  },
  {
    name: "chrome_open",
    description:
      "Open a new relay-owned tab (or navigate an existing owned targetId) on an allowlisted domain inside the chosen signed-in Chrome profile.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Allowlisted http(s) URL to open." },
        profile: {
          type: "string",
          description: "Profile alias (e.g. personal, work) or 'auto'. Default: auto.",
        },
        targetId: {
          type: "string",
          description: "Optional existing owned targetId (ext:<client>:<tabId>) to navigate in place.",
        },
        active: { type: "boolean", description: "Focus the tab within its Chrome window (default true)." },
      },
      required: ["url"],
    },
  },
  {
    name: "chrome_dom",
    description:
      "Return a compact indexed list of visible interactive elements on an owned tab (~10x smaller than full accessibility snapshots). Use returned idx with chrome_act.",
    inputSchema: {
      type: "object",
      properties: {
        targetId: { type: "string", description: "Owned targetId returned by chrome_open." },
        maxElements: { type: "number", description: "Max interactive elements to return (default 120)." },
      },
      required: ["targetId"],
    },
  },
  {
    name: "chrome_act",
    description:
      "Perform click, type, select, press, scroll, wait, or upload on an owned tab using an element idx from chrome_dom or a CSS selector.",
    inputSchema: {
      type: "object",
      properties: {
        targetId: { type: "string" },
        op: { type: "string", enum: ["click", "type", "select", "press", "scroll", "wait", "upload"] },
        idx: { type: "number", description: "Element idx from chrome_dom." },
        selector: { type: "string", description: "Optional CSS selector if idx is omitted." },
        text: { type: "string", description: "Text to enter for op='type' or value for op='select'." },
        key: { type: "string", description: "Key name when op='press' (e.g. Enter, Escape, Tab)." },
        deltaY: { type: "number", description: "Scroll pixels when op='scroll' (default 600)." },
        waitMs: { type: "number", description: "Wait duration in ms when op='wait' (default 300)." },
        filePath: { type: "string", description: "Absolute local image path (.png/.jpg/.webp) for op='upload'." },
      },
      required: ["targetId", "op"],
    },
  },
  {
    name: "chrome_read",
    description: "Read clean visible page text, headings, title, and URL from an owned tab.",
    inputSchema: {
      type: "object",
      properties: {
        targetId: { type: "string" },
        maxChars: { type: "number", description: "Max characters to return (default 12000)." },
      },
      required: ["targetId"],
    },
  },
  {
    name: "chrome_screenshot",
    description: "Capture a JPEG screenshot of an owned tab and save it to an absolute local path.",
    inputSchema: {
      type: "object",
      properties: {
        targetId: { type: "string" },
        destPath: { type: "string", description: "Absolute output path for the .jpg screenshot." },
        quality: { type: "number", description: "JPEG quality 20-100 (default 85)." },
      },
      required: ["targetId", "destPath"],
    },
  },
  {
    name: "chrome_close",
    description: "Close relay-owned temporary tabs (never touches user-opened tabs).",
    inputSchema: {
      type: "object",
      properties: {
        targetIds: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of owned targetIds to close; omit to close all owned tabs.",
        },
      },
    },
  },
];

export async function dispatchTool(name, args = {}) {
  if (name === "chrome_probe") return await hubCall("POST", "/probe", {});
  if (name === "chrome_list_tabs") return await hubCall("POST", "/browser/tabs", { profile: args.profile || "auto" });
  if (name === "chrome_open") return await hubCall("POST", "/browser/open", args);
  if (name === "chrome_dom") return await hubCall("POST", "/browser/dom", args);
  if (name === "chrome_act") return await hubCall("POST", "/browser/act", args);
  if (name === "chrome_read") return await hubCall("POST", "/browser/read", args);
  if (name === "chrome_screenshot") return await hubCall("POST", "/browser/screenshot", args);
  if (name === "chrome_close") return await hubCall("POST", "/close-owned", { targetIds: args.targetIds || null });
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleRpcMessage(msg) {
  const { id, method, params = {} } = msg;
  if (method === "notifications/initialized") return null;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params.protocolVersion || "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "chrome-relay", version: "1.0.0" },
      },
    };
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    try {
      const result = await dispatchTool(params.name, params.arguments || {});
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: result?.ok === false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ ok: false, error: err.message }) }],
          isError: true,
        },
      };
    }
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    const resp = await handleRpcMessage(msg);
    if (resp && resp.id !== undefined) {
      process.stdout.write(JSON.stringify(resp) + "\n");
    }
  });
}
