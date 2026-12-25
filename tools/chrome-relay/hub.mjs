#!/usr/bin/env node
/**
 * Local Zero-Popup Chrome Relay Hub (`127.0.0.1:47922`).
 *
 * Bridges AI agents (via Stdio MCP or CLI) to one or more signed-in Chrome
 * profiles through an unpacked MV3 extension with ZERO `chrome.debugger`
 * prompts, strict fail-closed host allowlisting, and owned-tab isolation.
 *
 * Zero npm dependencies (Node.js >= 20 built-ins only).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_EXT_CONFIG_FILE,
  DEFAULT_RELAY_CONFIG_FILE,
  DEFAULT_STATE_FILE,
  assertAllowedUrl,
  guessMime,
  loadOrCreateToken,
  loadRelayConfig,
  sha256File,
  writeExtConfig,
} from "./config.mjs";
import { upgradeWebSocket } from "./ws-server.mjs";

export { DEFAULT_ALLOWED_HOSTS, assertAllowedUrl, loadRelayConfig } from "./config.mjs";

export class ChromeRelayHub {
  constructor({
    port,
    token = null,
    allowedHosts = null,
    defaultProfile = null,
    configPath = process.env.CHROME_RELAY_CONFIG || DEFAULT_RELAY_CONFIG_FILE,
    stateFile = DEFAULT_STATE_FILE,
    extConfigFile = DEFAULT_EXT_CONFIG_FILE,
    reapIntervalMs = 15_000,
    reapTimeoutMs = 90_000,
  } = {}) {
    const cfg = loadRelayConfig(configPath);
    this.port = port !== undefined ? port : cfg.port;
    this.allowedHosts = allowedHosts
      ? new Set(Array.from(allowedHosts, (h) => String(h).trim().toLowerCase()))
      : cfg.allowedHosts;
    this.defaultProfile = String(defaultProfile || cfg.defaultProfile || "personal").toLowerCase();
    this.stateFile = stateFile;
    this.extConfigFile = extConfigFile;
    this.token = token || loadOrCreateToken(extConfigFile, this.port || 47922);
    this.reapIntervalMs = reapIntervalMs;
    this.reapTimeoutMs = reapTimeoutMs;

    this.startedAt = new Date().toISOString();
    this.server = null;
    this.extClients = new Map();
    this.clientIdAliases = new Map();
    this.extNextRpcId = 1;
    this.allowedFileTokens = new Map();
    this.allowedUploadTokens = new Map();
    this._reapTimer = null;
  }

  _rememberAlias(clientId, client) {
    if (!clientId) return;
    const profile = String(client?.profile || "").toLowerCase();
    const instanceId = String(client?.instanceId || "");
    if (profile || instanceId) {
      this.clientIdAliases.set(clientId, { profile, instanceId });
    }
  }

  _attachExtSocket(ws) {
    const clientId = `ext_${crypto.randomBytes(4).toString("hex")}`;
    const client = {
      id: clientId,
      ws,
      profile: "",
      instanceId: "",
      extensionId: "",
      connectedAt: new Date().toISOString(),
      lastSeenAt: Date.now(),
      pendingRpc: new Map(),
    };
    this.extClients.set(clientId, client);

    ws.on("pong", () => {
      client.lastSeenAt = Date.now();
    });

    ws.on("message", (buf) => {
      client.lastSeenAt = Date.now();
      let msg;
      try {
        msg = JSON.parse(buf.toString("utf8"));
      } catch {
        return;
      }
      if (msg.type === "ping") {
        try {
          ws.send(JSON.stringify({ type: "pong", at: Date.now() }));
        } catch {}
        return;
      }
      if (msg.type === "hello") {
        const profile = String(msg.profile || msg.email || "").trim().toLowerCase();
        const instanceId = String(msg.instanceId || "");
        client.profile = profile || instanceId || clientId;
        client.instanceId = instanceId;
        client.extensionId = String(msg.extensionId || "");
        this._rememberAlias(clientId, client);
        for (const [oldId, oldC] of this.extClients.entries()) {
          if (oldId === clientId) continue;
          const sameInstance = instanceId && oldC.instanceId === instanceId;
          const sameProfile = profile && oldC.profile === profile;
          if (sameInstance || sameProfile) {
            this._rememberAlias(oldId, {
              profile: oldC.profile || profile,
              instanceId: oldC.instanceId || instanceId,
            });
            oldC.ws.terminate();
            this.extClients.delete(oldId);
          }
        }
        return;
      }
      if (msg.type === "rpc_result" && client.pendingRpc.has(msg.id)) {
        const entry = client.pendingRpc.get(msg.id);
        client.pendingRpc.delete(msg.id);
        clearTimeout(entry.timer);
        entry.resolve(msg.result);
      }
    });

    ws.on("close", () => {
      this._rememberAlias(clientId, client);
      for (const [id, entry] of client.pendingRpc.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`Extension client ${clientId} disconnected`));
        client.pendingRpc.delete(id);
      }
      this.extClients.delete(clientId);
    });
  }

  _resolveClientById(clientId) {
    const direct = this.extClients.get(clientId);
    if (direct && direct.ws.readyState === 1) return direct;
    const alias = this.clientIdAliases.get(clientId);
    if (!alias) return null;
    const live = Array.from(this.extClients.values())
      .filter((c) => c.ws.readyState === 1)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    if (alias.instanceId) {
      const byInst = live.find((c) => c.instanceId === alias.instanceId);
      if (byInst) return byInst;
    }
    if (alias.profile) {
      const byProfile = live.find((c) => c.profile === alias.profile);
      if (byProfile) return byProfile;
    }
    return null;
  }

  _resolveClient(profileQuery = "auto") {
    const q = String(profileQuery || "auto").trim().toLowerCase();
    const live = Array.from(this.extClients.values())
      .filter((c) => c.ws.readyState === 1)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    if (live.length === 0) return null;
    if (q === "auto" || q === "default") {
      return live.find((c) => c.profile === this.defaultProfile) || live[0];
    }
    return (
      live.find((c) => c.profile === q) ||
      live.find((c) => c.instanceId.toLowerCase() === q) ||
      live.find((c) => c.id.toLowerCase() === q) ||
      null
    );
  }

  _extRpc(client, action, params = {}, timeoutMs = 40_000) {
    if (!client?.ws || client.ws.readyState !== 1) {
      return Promise.reject(new Error(`Extension client ${client?.id || "?"} not open`));
    }
    const id = this.extNextRpcId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        client.pendingRpc.delete(id);
        reject(new Error(`Extension RPC timeout (${timeoutMs}ms) for ${action}`));
      }, timeoutMs);
      client.pendingRpc.set(id, { resolve, reject, timer, action });
      client.ws.send(JSON.stringify({ id, action, params }), (err) => {
        if (err) {
          clearTimeout(timer);
          client.pendingRpc.delete(id);
          reject(err);
        }
      });
    });
  }

  _parseTargetId(targetId) {
    const m = String(targetId || "").match(/^ext:([^:]+):(\d+)$/);
    if (!m) return null;
    return { clientId: m[1], tabId: m[2] };
  }

  async probe() {
    const profiles = [];
    for (const client of Array.from(this.extClients.values())) {
      try {
        const res = await this._extRpc(client, "probe", {}, 8000);
        if (res?.profile) client.profile = String(res.profile).toLowerCase();
        profiles.push({ clientId: client.id, extensionId: client.extensionId, ...res });
      } catch (err) {
        profiles.push({ clientId: client.id, profile: client.profile, ok: false, err: err.message });
      }
    }
    return {
      ok: true,
      backend: this.extClients.size > 0 ? "extension" : "waiting_for_extension",
      connectedProfiles: this.extClients.size,
      allowedHosts: Array.from(this.allowedHosts),
      profiles,
    };
  }

  async browserListTabs({ profile = "auto" } = {}) {
    if (profile === "all") {
      const all = [];
      for (const c of Array.from(this.extClients.values())) {
        try {
          const r = await this._extRpc(c, "list_tabs", {}, 8000);
          all.push({ clientId: c.id, profile: c.profile, ...r });
        } catch (err) {
          all.push({ clientId: c.id, profile: c.profile, ok: false, err: err.message });
        }
      }
      return { ok: true, profiles: all };
    }
    const c = this._resolveClient(profile);
    if (!c) return { ok: false, err: `No connected Chrome Relay profile for "${profile}"` };
    const r = await this._extRpc(c, "list_tabs", {}, 8000);
    return { clientId: c.id, profile: c.profile, ...r };
  }

  async browserOpen({ profile = "auto", url, targetId = null, active = true } = {}) {
    const safeUrl = assertAllowedUrl(url, this.allowedHosts);
    let client = null;
    let tabId = null;
    if (targetId) {
      const parsed = this._parseTargetId(targetId);
      if (!parsed) throw new Error(`Invalid targetId: ${targetId}`);
      client = this._resolveClientById(parsed.clientId);
      tabId = parsed.tabId;
    } else {
      client = this._resolveClient(profile);
      if (!client && this.extClients.size > 0) {
        await this.probe();
        client = this._resolveClient(profile);
      }
    }
    if (!client) return { ok: false, err: `No connected Chrome Relay profile for "${profile}"` };
    const res = await this._extRpc(client, "open_tab", { url: safeUrl, tabId, active }, 25_000);
    if (!res?.ok) return { ok: false, profile: client.profile, ...res };
    return {
      ok: true,
      backend: "extension",
      profile: client.profile,
      targetId: `ext:${client.id}:${res.tabId}`,
      url: res.url,
      title: res.title,
    };
  }

  async browserDom({ targetId, maxElements = 120 } = {}) {
    const parsed = this._parseTargetId(targetId);
    if (!parsed) throw new Error(`Invalid targetId: ${targetId}`);
    const c = this._resolveClientById(parsed.clientId);
    if (!c) throw new Error(`Extension client disconnected: ${parsed.clientId}`);
    return await this._extRpc(c, "compact_dom", { tabId: parsed.tabId, maxElements }, 15_000);
  }

  async browserAct({
    targetId,
    op,
    idx = null,
    selector = null,
    text = "",
    key = "",
    deltaY = 600,
    waitMs = 300,
    filePath = null,
  } = {}) {
    const parsed = this._parseTargetId(targetId);
    if (!parsed) throw new Error(`Invalid targetId: ${targetId}`);
    const c = this._resolveClientById(parsed.clientId);
    if (!c) throw new Error(`Extension client disconnected: ${parsed.clientId}`);
    let fileToken = null;
    if (op === "upload") {
      if (!filePath) throw new Error("filePath is required for op='upload'");
      const abs = path.resolve(filePath);
      const st = fs.statSync(abs);
      if (!st.isFile()) throw new Error(`Not a regular file: ${abs}`);
      if (st.size > 20 * 1024 * 1024) throw new Error(`File exceeds 20 MB limit: ${abs}`);
      const ext = path.extname(abs).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
        throw new Error(`Unsupported upload extension "${ext}" (allowed: .png, .jpg, .jpeg, .webp)`);
      }
      const nonce = crypto.randomBytes(16).toString("hex");
      this.allowedFileTokens.set(nonce, { filePath: abs, expiresAt: Date.now() + 30_000 });
      fileToken = { nonce, name: path.basename(abs), mime: guessMime(abs) };
    }
    return await this._extRpc(
      c,
      "act",
      { tabId: parsed.tabId, op, idx, selector, text, key, deltaY, waitMs, fileToken },
      25_000,
    );
  }

  async browserRead({ targetId, maxChars = 12_000 } = {}) {
    const parsed = this._parseTargetId(targetId);
    if (!parsed) throw new Error(`Invalid targetId: ${targetId}`);
    const c = this._resolveClientById(parsed.clientId);
    if (!c) throw new Error(`Extension client disconnected: ${parsed.clientId}`);
    return await this._extRpc(c, "read_page", { tabId: parsed.tabId, maxChars }, 15_000);
  }

  async browserScreenshot({ targetId, destPath, quality = 85 } = {}) {
    const parsed = this._parseTargetId(targetId);
    if (!parsed) throw new Error(`Invalid targetId: ${targetId}`);
    const c = this._resolveClientById(parsed.clientId);
    if (!c) throw new Error(`Extension client disconnected: ${parsed.clientId}`);
    const uploadNonce = crypto.randomBytes(16).toString("hex");
    this.allowedUploadTokens.set(uploadNonce, {
      destPath: path.resolve(destPath),
      targetId,
      profile: c.profile,
      expiresAt: Date.now() + 30_000,
    });
    try {
      const res = await this._extRpc(c, "screenshot", { tabId: parsed.tabId, uploadNonce, quality }, 20_000);
      return { backend: "extension", targetId, ...res };
    } finally {
      this.allowedUploadTokens.delete(uploadNonce);
    }
  }

  async closeOwned({ targetIds = null } = {}) {
    const closed = [];
    const byClient = new Map();
    if (targetIds) {
      for (const tid of targetIds) {
        const p = this._parseTargetId(tid);
        if (p) {
          if (!byClient.has(p.clientId)) byClient.set(p.clientId, []);
          byClient.get(p.clientId).push(p.tabId);
        }
      }
    } else {
      for (const c of this.extClients.values()) byClient.set(c.id, null);
    }
    for (const [cid, tabIds] of byClient.entries()) {
      const c = this._resolveClientById(cid);
      if (!c) continue;
      try {
        const r = await this._extRpc(c, "close_owned", { tabIds }, 8000);
        for (const id of r?.closed || []) closed.push(`ext:${cid}:${id}`);
      } catch {}
    }
    return { ok: true, closed, remainingOwned: 0 };
  }

  async start() {
    this.server = http.createServer((req, res) => this._handleHttp(req, res));

    this.server.on("upgrade", (req, socket, head) => {
      const u = new URL(req.url || "/", "http://127.0.0.1");
      if (u.pathname !== "/ext") {
        socket.destroy();
        return;
      }
      if ((u.searchParams.get("token") || "") !== this.token) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      const ws = upgradeWebSocket(req, socket, head, { maxPayload: 16 * 1024 * 1024 });
      if (ws) this._attachExtSocket(ws);
    });

    this._reapTimer = setInterval(() => {
      const now = Date.now();
      for (const [cid, c] of this.extClients.entries()) {
        if (now - c.lastSeenAt > this.reapTimeoutMs) {
          this._rememberAlias(cid, c);
          c.ws.terminate();
          this.extClients.delete(cid);
        } else if (c.ws.readyState === 1) {
          c.ws.ping();
          c.ws.send(JSON.stringify({ type: "hub_ping", at: now }));
        }
      }
    }, this.reapIntervalMs);
    this._reapTimer.unref?.();

    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(this.port, "127.0.0.1", () => {
        this.port = this.server.address().port;
        resolve();
      });
    });

    writeExtConfig(this.extConfigFile, this.port, this.token);

    if (this.stateFile) {
      fs.writeFileSync(
        this.stateFile,
        JSON.stringify(
          { pid: process.pid, port: this.port, token: this.token, startedAt: this.startedAt, hub: "chrome-relay" },
          null,
          2,
        ) + "\n",
        { mode: 0o600 },
      );
    }
    return { pid: process.pid, port: this.port, token: this.token };
  }

  async stop() {
    if (this._reapTimer) clearInterval(this._reapTimer);
    for (const c of this.extClients.values()) c.ws.terminate();
    this.extClients.clear();
    if (this.server) await new Promise((r) => this.server.close(r));
    if (this.stateFile && fs.existsSync(this.stateFile)) {
      try {
        const cur = JSON.parse(fs.readFileSync(this.stateFile, "utf8"));
        if (cur.pid === process.pid) fs.unlinkSync(this.stateFile);
      } catch {}
    }
  }

  async _handleHttp(req, res) {
    const sendJson = (code, obj) => {
      res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(obj));
    };
    if ((req.headers.authorization || "") !== `Bearer ${this.token}`) {
      return sendJson(401, { ok: false, err: "unauthorized" });
    }
    const u = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && u.pathname === "/ext-file") {
      const nonce = u.searchParams.get("nonce") || "";
      const rec = this.allowedFileTokens.get(nonce);
      if (!rec || Date.now() > rec.expiresAt) {
        this.allowedFileTokens.delete(nonce);
        return sendJson(403, { ok: false, err: "invalid_or_expired_file_token" });
      }
      this.allowedFileTokens.delete(nonce);
      res.writeHead(200, { "content-type": guessMime(rec.filePath) });
      return res.end(fs.readFileSync(rec.filePath));
    }

    if (req.method === "POST" && u.pathname === "/ext-upload") {
      const nonce = u.searchParams.get("nonce") || "";
      const rec = this.allowedUploadTokens.get(nonce);
      if (!rec || Date.now() > rec.expiresAt) {
        this.allowedUploadTokens.delete(nonce);
        return sendJson(403, { ok: false, err: "invalid_or_expired_upload_token" });
      }
      this.allowedUploadTokens.delete(nonce);
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const buf = Buffer.concat(chunks);
      if (buf.length < 16) return sendJson(400, { ok: false, err: "empty_image_body" });
      const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isWebp =
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP";
      if (!isJpeg && !isPng && !isWebp) {
        return sendJson(422, { ok: false, err: "non_image_payload_rejected", bytes: buf.length });
      }
      fs.mkdirSync(path.dirname(rec.destPath), { recursive: true });
      fs.writeFileSync(rec.destPath, buf);
      return sendJson(200, {
        ok: true,
        destPath: rec.destPath,
        profile: rec.profile,
        bytes: buf.length,
        sha256: sha256File(rec.destPath),
      });
    }

    let body = {};
    if (req.method === "POST") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(400, { ok: false, err: "invalid_json" });
        }
      }
    }

    try {
      if (req.method === "GET" && u.pathname === "/health") {
        return sendJson(200, {
          ok: true,
          hub: "chrome-relay",
          pid: process.pid,
          port: this.port,
          startedAt: this.startedAt,
          backend: this.extClients.size > 0 ? "extension" : "waiting_for_extension",
          cdpConnected: false,
          allowedHosts: Array.from(this.allowedHosts),
          extensionClients: Array.from(this.extClients.values()).map((c) => ({
            id: c.id,
            profile: c.profile,
            instanceId: c.instanceId,
            extensionId: c.extensionId,
            connectedAt: c.connectedAt,
            lastSeenAgeMs: Date.now() - c.lastSeenAt,
          })),
        });
      }
      if (req.method === "POST" && u.pathname === "/probe") return sendJson(200, await this.probe());
      if (req.method === "POST" && u.pathname === "/browser/tabs") return sendJson(200, await this.browserListTabs(body));
      if (req.method === "POST" && u.pathname === "/browser/open") return sendJson(200, await this.browserOpen(body));
      if (req.method === "POST" && u.pathname === "/browser/dom") return sendJson(200, await this.browserDom(body));
      if (req.method === "POST" && u.pathname === "/browser/act") return sendJson(200, await this.browserAct(body));
      if (req.method === "POST" && u.pathname === "/browser/read") return sendJson(200, await this.browserRead(body));
      if (req.method === "POST" && u.pathname === "/browser/screenshot") return sendJson(200, await this.browserScreenshot(body));
      if (req.method === "POST" && u.pathname === "/close-owned") return sendJson(200, await this.closeOwned(body));
      if (req.method === "POST" && u.pathname === "/ext-reload") {
        const reloaded = [];
        for (const c of Array.from(this.extClients.values())) {
          try {
            await this._extRpc(c, "reload_self", {}, 3000);
            reloaded.push(c.profile || c.id);
          } catch {}
        }
        return sendJson(200, { ok: true, reloaded });
      }
      if (req.method === "POST" && u.pathname === "/shutdown") {
        sendJson(200, { ok: true, shuttingDown: true });
        setTimeout(() => this.stop().then(() => process.exit(0)), 50);
        return;
      }
      return sendJson(404, { ok: false, err: "not_found" });
    } catch (err) {
      return sendJson(500, { ok: false, err: err.message });
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--port");
  const port = idx >= 0 && args[idx + 1] ? Number(args[idx + 1]) : undefined;
  const hub = new ChromeRelayHub({ port });
  const info = await hub.start();
  process.stdout.write(
    JSON.stringify({ ok: true, listening: true, pid: info.pid, port: info.port, allowedHosts: Array.from(hub.allowedHosts) }) + "\n",
  );
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => hub.stop().finally(() => process.exit(0)));
  }
}
