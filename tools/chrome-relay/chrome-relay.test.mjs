#!/usr/bin/env node
/**
 * Zero-dependency end-to-end tests for Chrome Relay (RFC 6455 WS hub + Stdio MCP server).
 *
 * Run:
 *   node --test tools/chrome-relay/chrome-relay.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { ChromeRelayHub, assertAllowedUrl } from "./hub.mjs";
import { TOOLS, handleRpcMessage } from "./mcp-server.mjs";

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener("open", () => resolve(ws), { once: true });
    ws.addEventListener("error", (err) => reject(err), { once: true });
  });
}

test("assertAllowedUrl enforces fail-closed host and scheme allowlist", () => {
  assert.equal(assertAllowedUrl("https://github.com/tombelieber"), "https://github.com/tombelieber");
  assert.equal(assertAllowedUrl("http://localhost:3000/test"), "http://localhost:3000/test");
  assert.equal(assertAllowedUrl("http://127.0.0.1:4321/"), "http://127.0.0.1:4321/");
  assert.throws(() => assertAllowedUrl("https://mybank.example.com/login"), /not in Chrome Relay allowlist/);
  assert.throws(() => assertAllowedUrl("https://mail.google.com/"), /not in Chrome Relay allowlist/);
  assert.throws(() => assertAllowedUrl("chrome://settings"), /Disallowed URL scheme/);
  assert.throws(() => assertAllowedUrl("file:///etc/passwd"), /Disallowed URL scheme/);
  assert.throws(() => assertAllowedUrl("http://github.com/"), /Plain HTTP allowed only on localhost/);
});

test("ChromeRelayHub + MCP stdio JSON-RPC end-to-end across 2 profiles with large DOM & screenshot", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-relay-e2e-"));
  const stateFile = path.join(tmpDir, ".relay-daemon.json");
  const extConfigFile = path.join(tmpDir, "config.json");
  const prevEnv = process.env.CHROME_RELAY_STATE_FILE;
  process.env.CHROME_RELAY_STATE_FILE = stateFile;

  const hub = new ChromeRelayHub({ port: 0, stateFile, extConfigFile });
  let wsPersonal = null;
  let wsWork = null;

  const attachMock = (ws, profileName, base, token) => {
    ws.addEventListener("message", async (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === "pong" || msg.type === "hub_ping") return;
      const reply = (result) => ws.send(JSON.stringify({ type: "rpc_result", id: msg.id, result }));
      if (msg.action === "probe") return reply({ ok: true, profile: profileName, totalTabs: 4, ownedTabIds: [] });
      if (msg.action === "list_tabs") {
        return reply({
          ok: true,
          count: 1,
          tabs: [{ tabId: "10", url: "https://github.com/", title: "GitHub", active: true, owned: false }],
        });
      }
      if (msg.action === "open_tab") return reply({ ok: true, tabId: "55", url: msg.params.url, title: `${profileName} tab` });
      if (msg.action === "compact_dom") {
        return reply({
          ok: true,
          url: "https://github.com/tombelieber",
          title: "GitHub",
          count: 2,
          elements: [
            { idx: 1, tag: "button", text: "Star" },
            { idx: 2, tag: "a", text: "x".repeat(70_000) }, // exercises 64KB+ WS framing
          ],
        });
      }
      if (msg.action === "act") return reply({ ok: true, op: msg.params.op, tag: "button" });
      if (msg.action === "read_page") return reply({ ok: true, url: "https://github.com/tombelieber", title: "GitHub", text: `Logged in as ${profileName}` });
      if (msg.action === "screenshot") {
        const up = await fetch(`${base}/ext-upload?nonce=${msg.params.uploadNonce}`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
          body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("FAKE_SCREENSHOT_JPEG")]),
        });
        return reply(await up.json());
      }
      if (msg.action === "close_owned") return reply({ ok: true, closed: ["55"], remainingOwned: 0 });
    });
  };

  try {
    const { port, token } = await hub.start();
    const base = `http://127.0.0.1:${port}`;

    wsPersonal = await connectWs(`ws://127.0.0.1:${port}/ext?token=${token}`);
    attachMock(wsPersonal, "personal", base, token);
    wsPersonal.send(JSON.stringify({ type: "hello", profile: "personal", instanceId: "inst_personal", extensionId: "ext_a" }));

    wsWork = await connectWs(`ws://127.0.0.1:${port}/ext?token=${token}`);
    attachMock(wsWork, "work", base, token);
    wsWork.send(JSON.stringify({ type: "hello", profile: "work", instanceId: "inst_work", extensionId: "ext_b" }));

    await new Promise((r) => setTimeout(r, 40));

    const init = await handleRpcMessage({ id: 1, method: "initialize", params: {} });
    assert.equal(init.result.serverInfo.name, "chrome-relay");
    const list = await handleRpcMessage({ id: 2, method: "tools/list" });
    assert.equal(list.result.tools.length, TOOLS.length);

    const callTool = async (name, args) => {
      const r = await handleRpcMessage({ id: 3, method: "tools/call", params: { name, arguments: args } });
      return JSON.parse(r.result.content[0].text);
    };

    const probed = await callTool("chrome_probe", {});
    assert.equal(probed.ok, true);
    assert.equal(probed.connectedProfiles, 2);

    const openedWork = await callTool("chrome_open", { profile: "work", url: "https://github.com/tombelieber" });
    assert.equal(openedWork.ok, true);
    assert.equal(openedWork.profile, "work");
    assert.match(openedWork.targetId, /^ext:ext_[0-9a-f]+:55$/);

    const dom = await callTool("chrome_dom", { targetId: openedWork.targetId });
    assert.equal(dom.ok, true);
    assert.equal(dom.elements[0].idx, 1);
    assert.equal(dom.elements[1].text.length, 70_000);

    const acted = await callTool("chrome_act", { targetId: openedWork.targetId, op: "click", idx: 1 });
    assert.equal(acted.ok, true);

    const read = await callTool("chrome_read", { targetId: openedWork.targetId });
    assert.equal(read.text, "Logged in as work");

    const shotPath = path.join(tmpDir, "shot.jpg");
    const shot = await callTool("chrome_screenshot", { targetId: openedWork.targetId, destPath: shotPath });
    assert.equal(shot.ok, true);
    assert.equal(fs.existsSync(shotPath), true);

    const closed = await callTool("chrome_close", { targetIds: [openedWork.targetId] });
    assert.equal(closed.closed.length, 1);

    const blocked = await callTool("chrome_open", { profile: "work", url: "https://mail.google.com/" });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /not in Chrome Relay allowlist/);
  } finally {
    wsPersonal?.close();
    wsWork?.close();
    await hub.stop();
    if (prevEnv === undefined) delete process.env.CHROME_RELAY_STATE_FILE;
    else process.env.CHROME_RELAY_STATE_FILE = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("ChromeRelayHub preserves targetId across extension MV3 service-worker reconnect", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-relay-alias-"));
  const stateFile = path.join(tmpDir, ".relay-daemon.json");
  const extConfigFile = path.join(tmpDir, "config.json");
  const prevEnv = process.env.CHROME_RELAY_STATE_FILE;
  process.env.CHROME_RELAY_STATE_FILE = stateFile;

  const hub = new ChromeRelayHub({ port: 0, stateFile, extConfigFile });
  let ws1 = null;
  let ws2 = null;

  const attach = (ws) => {
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === "pong" || msg.type === "hub_ping") return;
      const reply = (result) => ws.send(JSON.stringify({ type: "rpc_result", id: msg.id, result }));
      if (msg.action === "open_tab") return reply({ ok: true, tabId: "77", url: msg.params.url, title: "Localhost" });
      if (msg.action === "read_page") return reply({ ok: true, url: "http://localhost:3000", title: "Localhost", text: "Survived reconnect" });
      if (msg.action === "close_owned") return reply({ ok: true, closed: ["77"], remainingOwned: 0 });
    });
  };

  try {
    const { port, token } = await hub.start();
    const callTool = async (name, args) => {
      const r = await handleRpcMessage({ id: 9, method: "tools/call", params: { name, arguments: args } });
      return JSON.parse(r.result.content[0].text);
    };

    ws1 = await connectWs(`ws://127.0.0.1:${port}/ext?token=${token}`);
    attach(ws1);
    ws1.send(JSON.stringify({ type: "hello", profile: "personal", instanceId: "inst_persist_1" }));
    await new Promise((r) => setTimeout(r, 30));

    const opened = await callTool("chrome_open", { profile: "personal", url: "http://localhost:3000" });
    assert.equal(opened.ok, true);
    const oldTargetId = opened.targetId;

    ws1.close();
    await new Promise((r) => setTimeout(r, 40));

    ws2 = await connectWs(`ws://127.0.0.1:${port}/ext?token=${token}`);
    attach(ws2);
    ws2.send(JSON.stringify({ type: "hello", profile: "personal", instanceId: "inst_persist_1" }));
    await new Promise((r) => setTimeout(r, 30));

    const read = await callTool("chrome_read", { targetId: oldTargetId });
    assert.equal(read.ok, true);
    assert.equal(read.text, "Survived reconnect");

    const closed = await callTool("chrome_close", { targetIds: [oldTargetId] });
    assert.equal(closed.closed.length, 1);
  } finally {
    ws1?.close();
    ws2?.close();
    await hub.stop();
    if (prevEnv === undefined) delete process.env.CHROME_RELAY_STATE_FILE;
    else process.env.CHROME_RELAY_STATE_FILE = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("ChromeRelayHub rejects unauthorized HTTP and WebSocket connections", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-relay-auth-"));
  const stateFile = path.join(tmpDir, ".relay-daemon.json");
  const extConfigFile = path.join(tmpDir, "config.json");
  const hub = new ChromeRelayHub({ port: 0, stateFile, extConfigFile });
  try {
    const { port } = await hub.start();
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { authorization: "Bearer wrong-token" },
    });
    assert.equal(res.status, 401);
    await assert.rejects(() => connectWs(`ws://127.0.0.1:${port}/ext?token=wrong-token`));
  } finally {
    await hub.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
