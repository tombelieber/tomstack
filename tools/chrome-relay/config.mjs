/**
 * Configuration, fail-closed URL allowlisting, and token helpers for Chrome Relay.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATE_FILE = path.join(__dirname, ".relay-daemon.json");
export const DEFAULT_EXT_CONFIG_FILE = path.join(__dirname, "chrome-extension", "config.json");
export const DEFAULT_RELAY_CONFIG_FILE = path.join(__dirname, "relay.config.json");

export const DEFAULT_ALLOWED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "github.com",
  "x.com",
  "twitter.com",
  "threads.com",
  "www.threads.com",
  "threads.net",
  "www.threads.net",
];

export function loadRelayConfig(
  configPath = process.env.CHROME_RELAY_CONFIG || DEFAULT_RELAY_CONFIG_FILE,
) {
  let fileCfg = {};
  if (configPath && fs.existsSync(configPath)) {
    fileCfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
  }
  const hosts =
    Array.isArray(fileCfg.allowedHosts) && fileCfg.allowedHosts.length > 0
      ? fileCfg.allowedHosts
      : DEFAULT_ALLOWED_HOSTS;
  return {
    port: Number(fileCfg.port || 47922),
    defaultProfile: String(fileCfg.defaultProfile || "personal").toLowerCase(),
    allowedHosts: new Set(hosts.map((h) => String(h).trim().toLowerCase()).filter(Boolean)),
  };
}

export function assertAllowedUrl(rawUrl, allowedHosts = new Set(DEFAULT_ALLOWED_HOSTS)) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (!["http:", "https:"].includes(u.protocol)) {
    throw new Error(`Disallowed URL scheme "${u.protocol}" (only http/https)`);
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol === "http:" && host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Plain HTTP allowed only on localhost/127.0.0.1 (got ${host})`);
  }
  if (!allowedHosts.has(host)) {
    throw new Error(
      `Domain "${host}" is not in Chrome Relay allowlist. Add it to relay.config.json allowedHosts to authorize.`,
    );
  }
  return u.toString();
}

export function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

export function guessMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

export function writeExtConfig(extConfigFile, port, token) {
  if (!extConfigFile || !port) return;
  fs.mkdirSync(path.dirname(extConfigFile), { recursive: true });
  fs.writeFileSync(
    extConfigFile,
    JSON.stringify(
      {
        wsUrl: `ws://127.0.0.1:${port}/ext`,
        httpBase: `http://127.0.0.1:${port}`,
        token,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
}

export function loadOrCreateToken(extConfigFile, port) {
  if (extConfigFile && fs.existsSync(extConfigFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(extConfigFile, "utf8"));
      if (parsed.token && parsed.token.length >= 24) return parsed.token;
    } catch {}
  }
  const token = crypto.randomBytes(24).toString("hex");
  writeExtConfig(extConfigFile, port, token);
  return token;
}
