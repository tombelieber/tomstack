#!/usr/bin/env node
/**
 * CLI for Zero-Popup Chrome Relay.
 *
 * Examples:
 *   node tools/chrome-relay/cli.mjs probe
 *   node tools/chrome-relay/cli.mjs tabs --profile all
 *   node tools/chrome-relay/cli.mjs open --profile personal --url https://github.com/tombelieber
 *   node tools/chrome-relay/cli.mjs dom --target ext:...:123
 *   node tools/chrome-relay/cli.mjs act --target ext:...:123 --op click --idx 4
 *   node tools/chrome-relay/cli.mjs read --target ext:...:123
 *   node tools/chrome-relay/cli.mjs screenshot --target ext:...:123 --out /tmp/shot.jpg
 *   node tools/chrome-relay/cli.mjs close
 *   node tools/chrome-relay/cli.mjs reload
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dispatchTool } from "./mcp-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const getStateFile = () =>
  process.env.CHROME_RELAY_STATE_FILE || path.join(__dirname, ".relay-daemon.json");

function parseArgs(argv) {
  const cmd = argv[0] || "help";
  const flags = {};
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[k] = true;
      } else {
        flags[k] = next;
        i++;
      }
    }
  }
  return { cmd, flags };
}

async function rawPost(route, body = {}) {
  const st = JSON.parse(fs.readFileSync(getStateFile(), "utf8"));
  const r = await fetch(`http://127.0.0.1:${st.port}${route}`, {
    method: "POST",
    headers: { authorization: `Bearer ${st.token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

const { cmd, flags } = parseArgs(process.argv.slice(2));
if (cmd === "help" || cmd === "--help" || cmd === "-h") {
  console.log("Usage: chrome-relay <probe|tabs|open|dom|act|read|screenshot|close|reload> [flags]");
  process.exit(0);
}

let out;
if (cmd === "probe") out = await dispatchTool("chrome_probe", {});
else if (cmd === "tabs") out = await dispatchTool("chrome_list_tabs", { profile: flags.profile || "auto" });
else if (cmd === "open") out = await dispatchTool("chrome_open", { url: flags.url, profile: flags.profile || "auto", targetId: flags.target || null });
else if (cmd === "dom") out = await dispatchTool("chrome_dom", { targetId: flags.target, maxElements: Number(flags.max || 120) });
else if (cmd === "act") {
  out = await dispatchTool("chrome_act", {
    targetId: flags.target,
    op: flags.op,
    idx: flags.idx !== undefined ? Number(flags.idx) : null,
    selector: flags.selector || null,
    text: flags.text || "",
    key: flags.key || "",
    deltaY: Number(flags.dy || 600),
    waitMs: Number(flags.ms || 300),
    filePath: flags.file ? path.resolve(flags.file) : null,
  });
} else if (cmd === "read") out = await dispatchTool("chrome_read", { targetId: flags.target, maxChars: Number(flags.max || 12000) });
else if (cmd === "screenshot") out = await dispatchTool("chrome_screenshot", { targetId: flags.target, destPath: path.resolve(flags.out), quality: Number(flags.quality || 85) });
else if (cmd === "close") out = await dispatchTool("chrome_close", { targetIds: flags.target ? [flags.target] : null });
else if (cmd === "reload") out = await rawPost("/ext-reload", {});
else throw new Error(`Unknown command: ${cmd}`);

console.log(JSON.stringify(out, null, 2));
if (out?.ok === false) process.exit(2);
