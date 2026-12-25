/**
 * Persistent WebSocket bridge inside an MV3 Offscreen Document.
 * Keeps one long-lived localhost connection to Chrome Relay Hub with
 * exponential backoff auto-reconnect and zero chrome.debugger popups.
 */
let ws = null;
let cfg = null;
let reconnectTimer = null;
let backoffMs = 1000;
let pingTimer = null;
let swKeepaliveTimer = null;

async function loadConfig() {
  if (cfg) return cfg;
  const res = await fetch(chrome.runtime.getURL("config.json"));
  cfg = await res.json();
  return cfg;
}

function sendToSw(msg) {
  chrome.runtime.sendMessage(msg).catch(() => {});
}

function sendWs(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
    return true;
  }
  return false;
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, backoffMs);
  backoffMs = Math.min(5000, Math.round(backoffMs * 1.5));
}

async function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  try {
    const c = await loadConfig();
    const url = `${c.wsUrl}?token=${encodeURIComponent(c.token)}`;
    ws = new WebSocket(url);

    ws.addEventListener("open", () => {
      backoffMs = 1000;
      sendToSw({ type: "ws_status", connected: true });
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        sendWs({ type: "ping", at: Date.now() });
      }, 15_000);
      if (swKeepaliveTimer) clearInterval(swKeepaliveTimer);
      swKeepaliveTimer = setInterval(() => {
        sendToSw({ type: "sw_keepalive" });
      }, 20_000);
    });

    ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "pong") return;
        if (msg.type === "hub_ping") {
          sendWs({ type: "ping", at: Date.now() });
          return;
        }
        sendToSw({ type: "hub_command", payload: msg });
      } catch {}
    });

    ws.addEventListener("close", () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (swKeepaliveTimer) {
        clearInterval(swKeepaliveTimer);
        swKeepaliveTimer = null;
      }
      ws = null;
      sendToSw({ type: "ws_status", connected: false });
      scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      try {
        ws?.close();
      } catch {}
    });
  } catch {
    scheduleReconnect();
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "ws_send") {
    const ok = sendWs(msg.payload);
    sendResponse({ ok });
    return false;
  }
  if (msg?.type === "ws_ensure") {
    connect();
    sendResponse({ connected: !!(ws && ws.readyState === WebSocket.OPEN) });
    return false;
  }
  return false;
});

connect();
