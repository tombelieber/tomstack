/**
 * Chrome Relay — MV3 Service Worker.
 *
 * Runs inside any number of signed-in Chrome profiles with ZERO
 * chrome.debugger usage and ZERO "Allow remote debugging?" popups.
 *
 * Isolation guarantee:
 * - Only operates on tabs created by the relay (`ownedTabIds` persisted in
 *   chrome.storage.session) — never clicks, mutates, or closes user tabs.
 */
const KEEPALIVE_ALARM = "chrome-relay-keepalive";
const OWNED_KEY = "chromeRelayOwnedTabsV1";
let configCache = null;
let wsConnected = false;
let cachedInstanceId = "";
let cachedProfile = "";
let ownedLoadedPromise = null;
const ownedTabIds = new Set();

async function getInstanceId() {
  if (cachedInstanceId) return cachedInstanceId;
  try {
    const stored = await chrome.storage.local.get(["relayInstanceId"]);
    if (stored.relayInstanceId) {
      cachedInstanceId = String(stored.relayInstanceId);
      return cachedInstanceId;
    }
    const raw = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`)
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 12);
    cachedInstanceId = `inst_${raw}`;
    await chrome.storage.local.set({ relayInstanceId: cachedInstanceId });
    return cachedInstanceId;
  } catch {
    return "";
  }
}

async function getProfileAlias() {
  if (cachedProfile) return cachedProfile;
  try {
    const stored = await chrome.storage.local.get(["relayProfileAlias"]);
    cachedProfile = String(stored.relayProfileAlias || "personal").trim().toLowerCase() || "personal";
  } catch {
    cachedProfile = "personal";
  }
  return cachedProfile;
}

async function setProfileAlias(alias) {
  cachedProfile = String(alias || "personal").trim().toLowerCase() || "personal";
  try {
    await chrome.storage.local.set({ relayProfileAlias: cachedProfile });
  } catch {}
  return cachedProfile;
}

async function persistOwned() {
  try {
    await chrome.storage.session?.set({ [OWNED_KEY]: Array.from(ownedTabIds) });
  } catch {}
}

function ensureOwnedLoaded() {
  if (ownedLoadedPromise) return ownedLoadedPromise;
  ownedLoadedPromise = (async () => {
    try {
      const stored = await chrome.storage.session?.get([OWNED_KEY]);
      const ids = Array.isArray(stored?.[OWNED_KEY]) ? stored[OWNED_KEY] : [];
      let pruned = false;
      for (const rawId of ids) {
        const tid = Number(rawId);
        if (!Number.isFinite(tid)) continue;
        try {
          await chrome.tabs.get(tid);
          ownedTabIds.add(tid);
        } catch {
          pruned = true;
        }
      }
      if (pruned) await persistOwned();
    } catch {}
  })();
  return ownedLoadedPromise;
}

async function getConfig() {
  if (configCache) return configCache;
  const res = await fetch(chrome.runtime.getURL("config.json"));
  configCache = await res.json();
  return configCache;
}

async function ensureOffscreen() {
  const existing = await chrome.offscreen.hasDocument?.().catch(() => false);
  if (!existing) {
    try {
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: ["WORKERS"],
        justification: "Maintain persistent localhost WebSocket to Chrome Relay Hub",
      });
    } catch {}
  }
  chrome.runtime.sendMessage({ type: "ws_ensure" }).catch(() => {});
}

function sendToHub(payload) {
  return chrome.runtime.sendMessage({ type: "ws_send", payload }).catch(() => ({ ok: false }));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function execInTab(tabId, func, args = [], world = "MAIN") {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world,
    func,
    args,
  });
  return results?.[0]?.result;
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await ensureOwnedLoaded();
  if (ownedTabIds.delete(tabId)) await persistOwned();
});

async function handleCommand(cmd) {
  const { id, action, params = {} } = cmd;
  try {
    await ensureOwnedLoaded();

    if (action === "probe") {
      const [allTabs, profile] = await Promise.all([chrome.tabs.query({}), getProfileAlias()]);
      return sendToHub({
        type: "rpc_result",
        id,
        result: {
          ok: true,
          profile,
          totalTabs: allTabs.length,
          ownedTabIds: Array.from(ownedTabIds).map(String),
        },
      });
    }

    if (action === "list_tabs") {
      const tabs = await chrome.tabs.query({});
      return sendToHub({
        type: "rpc_result",
        id,
        result: {
          ok: true,
          count: tabs.length,
          tabs: tabs.map((t) => ({
            tabId: String(t.id),
            url: t.url || "",
            title: (t.title || "").slice(0, 120),
            active: !!t.active,
            owned: ownedTabIds.has(t.id),
          })),
        },
      });
    }

    if (action === "open_tab") {
      const url = params.url;
      let tab;
      if (params.tabId) {
        const tid = Number(params.tabId);
        if (!ownedTabIds.has(tid)) throw new Error(`Tab ${tid} not owned by relay`);
        tab = await chrome.tabs.update(tid, { url, active: params.active !== false });
      } else {
        tab = await chrome.tabs.create({ url, active: params.active !== false });
        ownedTabIds.add(tab.id);
        await persistOwned();
      }
      const deadline = Date.now() + 15_000;
      let latest = tab;
      while (Date.now() < deadline) {
        latest = await chrome.tabs.get(tab.id).catch(() => latest);
        if (latest.status === "complete") break;
        await sleep(150);
      }
      return sendToHub({
        type: "rpc_result",
        id,
        result: { ok: true, tabId: String(tab.id), url: latest.url || url, title: latest.title || "" },
      });
    }

    if (action === "compact_dom") {
      const tabId = Number(params.tabId);
      if (!ownedTabIds.has(tabId)) throw new Error(`Tab ${tabId} not owned by relay`);
      const maxElements = Number(params.maxElements || 120);
      const dom = await execInTab(
        tabId,
        (maxN) => {
          const sel =
            'a[href], button, input, textarea, select, [role="button"], [role="link"], [role="textbox"], [role="menuitem"], [role="tab"], [contenteditable="true"]';
          const out = [];
          let idx = 1;
          for (const el of document.querySelectorAll(sel)) {
            if (out.length >= maxN) break;
            const r = el.getBoundingClientRect();
            if (r.width < 4 || r.height < 4) continue;
            if (r.bottom < 0 || r.top > window.innerHeight * 2) continue;
            const st = getComputedStyle(el);
            if (st.visibility === "hidden" || st.display === "none" || Number(st.opacity) === 0) continue;
            el.setAttribute("data-relay-idx", String(idx));
            out.push({
              idx,
              tag: el.tagName.toLowerCase(),
              role: el.getAttribute("role") || undefined,
              type: el.getAttribute("type") || undefined,
              aria: (el.getAttribute("aria-label") || "").slice(0, 80) || undefined,
              placeholder: (el.getAttribute("placeholder") || "").slice(0, 60) || undefined,
              text: (el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 80) || undefined,
              href: el.tagName === "A" ? (el.getAttribute("href") || "").slice(0, 120) : undefined,
              rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
            });
            idx++;
          }
          return {
            ok: true,
            url: location.href,
            title: document.title,
            viewport: [window.innerWidth, window.innerHeight],
            count: out.length,
            elements: out,
          };
        },
        [maxElements],
      );
      return sendToHub({ type: "rpc_result", id, result: dom });
    }

    if (action === "act") {
      const tabId = Number(params.tabId);
      if (!ownedTabIds.has(tabId)) throw new Error(`Tab ${tabId} not owned by relay`);
      if (params.op === "upload" && params.fileToken) {
        const cfg = await getConfig();
        const ft = params.fileToken;
        const resp = await fetch(`${cfg.httpBase}/ext-file?nonce=${encodeURIComponent(ft.nonce)}`, {
          headers: { authorization: `Bearer ${cfg.token}` },
        });
        if (!resp.ok) throw new Error(`Failed to fetch upload ${ft.name} (${resp.status})`);
        const bytes = new Uint8Array(await resp.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) {
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        const filePayload = { name: ft.name, mime: ft.mime, b64: btoa(bin) };
        const res = await execInTab(
          tabId,
          async ({ item, selector }) => {
            const raw = atob(item.b64);
            const arr = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
            const file = new File([arr], item.name, { type: item.mime || "image/png" });
            const inputs = selector
              ? Array.from(document.querySelectorAll(selector))
              : Array.from(document.querySelectorAll('input[type="file"]'));
            for (const inp of inputs) {
              try {
                const dt = new DataTransfer();
                dt.items.add(file);
                inp.files = dt.files;
                inp.dispatchEvent(new Event("input", { bubbles: true }));
                inp.dispatchEvent(new Event("change", { bubbles: true }));
                return { ok: true, op: "upload", method: "input_file_direct", name: item.name, size: file.size };
              } catch {}
            }
            return { ok: false, err: "no_file_input", inputCount: inputs.length };
          },
          [{ item: filePayload, selector: params.selector || null }],
        );
        return sendToHub({ type: "rpc_result", id, result: res });
      }
      const res = await execInTab(
        tabId,
        async ({ op, idx, selector, text, key, deltaY, waitMs }) => {
          if (op === "wait") {
            await new Promise((r) => setTimeout(r, Math.min(10_000, Number(waitMs || 300))));
            return { ok: true, op, url: location.href };
          }
          if (op === "scroll") {
            window.scrollBy(0, Number(deltaY || 600));
            return { ok: true, op, scrollY: Math.round(window.scrollY), url: location.href };
          }
          const el =
            idx !== null && idx !== undefined
              ? document.querySelector(`[data-relay-idx="${idx}"]`)
              : selector
                ? document.querySelector(selector)
                : document.activeElement;
          if (!el) return { ok: false, err: "element_not_found", idx, selector };
          const r = el.getBoundingClientRect?.();
          if (r && (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth)) {
            el.scrollIntoView?.({ block: "center", inline: "center" });
          }
          if (op === "click") {
            el.focus?.();
            el.click();
            return { ok: true, op, tag: el.tagName.toLowerCase(), url: location.href };
          }
          if (op === "type") {
            el.focus?.();
            if ("value" in el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
              const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
              const lastVal = el.value;
              if (setter) setter.call(el, text);
              else el.value = text;
              el._valueTracker?.setValue(lastVal);
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
            } else {
              document.execCommand("selectAll", false, null);
              document.execCommand("insertText", false, text);
              el.dispatchEvent(new Event("input", { bubbles: true }));
            }
            return { ok: true, op, len: String(text || "").length, url: location.href };
          }
          if (op === "select") {
            el.focus?.();
            const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
            const lastVal = el.value;
            if (setter) setter.call(el, text);
            else el.value = text;
            el._valueTracker?.setValue(lastVal);
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            return { ok: true, op, value: el.value, url: location.href };
          }
          if (op === "press") {
            const k = key || "Enter";
            el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
            el.dispatchEvent(new KeyboardEvent("keyup", { key: k, bubbles: true, cancelable: true }));
            return { ok: true, op, key: k, url: location.href };
          }
          return { ok: false, err: `unsupported_op_${op}` };
        },
        [params],
      );
      return sendToHub({ type: "rpc_result", id, result: res });
    }

    if (action === "read_page") {
      const tabId = Number(params.tabId);
      if (!ownedTabIds.has(tabId)) throw new Error(`Tab ${tabId} not owned by relay`);
      const maxChars = Number(params.maxChars || 12_000);
      const res = await execInTab(
        tabId,
        (limit) => {
          const text = (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();
          const headings = Array.from(document.querySelectorAll("h1,h2,h3"))
            .slice(0, 30)
            .map((h) => ({ tag: h.tagName.toLowerCase(), text: (h.innerText || "").trim().slice(0, 120) }))
            .filter((h) => h.text);
          return {
            ok: true,
            url: location.href,
            title: document.title,
            headings,
            truncated: text.length > limit,
            text: text.slice(0, limit),
          };
        },
        [maxChars],
      );
      return sendToHub({ type: "rpc_result", id, result: res });
    }

    if (action === "screenshot") {
      const tabId = Number(params.tabId);
      const uploadNonce = params.uploadNonce;
      if (!ownedTabIds.has(tabId)) throw new Error(`Tab ${tabId} not owned by relay`);
      const tab = await chrome.tabs.get(tabId);
      await chrome.tabs.update(tabId, { active: true });
      await sleep(120);
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: "jpeg",
        quality: Math.max(20, Math.min(100, Number(params.quality || 85))),
      });
      const imgBuf = await (await fetch(dataUrl)).arrayBuffer();
      const cfg = await getConfig();
      const upResp = await fetch(`${cfg.httpBase}/ext-upload?nonce=${encodeURIComponent(uploadNonce)}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${cfg.token}`,
          "content-type": "application/octet-stream",
        },
        body: imgBuf,
      });
      return sendToHub({ type: "rpc_result", id, result: await upResp.json() });
    }

    if (action === "reload_self") {
      await sendToHub({ type: "rpc_result", id, result: { ok: true, reloading: true } });
      setTimeout(() => chrome.runtime.reload(), 150);
      return;
    }

    if (action === "close_owned") {
      const ids = params.tabIds
        ? params.tabIds.map(Number).filter((t) => ownedTabIds.has(t))
        : Array.from(ownedTabIds);
      const closed = [];
      for (const tid of ids) {
        try {
          await chrome.tabs.remove(tid);
          closed.push(String(tid));
        } catch {}
        ownedTabIds.delete(tid);
      }
      await persistOwned();
      return sendToHub({
        type: "rpc_result",
        id,
        result: { ok: true, closed, remainingOwned: ownedTabIds.size },
      });
    }

    throw new Error(`Unknown extension command: ${action}`);
  } catch (err) {
    return sendToHub({
      type: "rpc_result",
      id,
      result: { ok: false, err: err?.message || String(err) },
    });
  }
}

async function announceHello() {
  await ensureOwnedLoaded();
  const [profile, instanceId] = await Promise.all([getProfileAlias(), getInstanceId()]);
  await sendToHub({
    type: "hello",
    profile,
    instanceId,
    extensionId: chrome.runtime.id,
    ownedCount: ownedTabIds.size,
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "sw_keepalive") return false;
  if (msg?.type === "ws_status") {
    wsConnected = !!msg.connected;
    if (wsConnected) announceHello();
    return false;
  }
  if (msg?.type === "hub_command") {
    handleCommand(msg.payload);
    return false;
  }
  if (msg?.type === "popup_status") {
    Promise.all([ensureOwnedLoaded(), getProfileAlias()]).then(([, profile]) => {
      sendResponse({ wsConnected, profile, ownedCount: ownedTabIds.size });
    });
    return true;
  }
  if (msg?.type === "popup_set_profile") {
    setProfileAlias(msg.profile)
      .then(() => ensureOffscreen())
      .then(() => announceHello())
      .then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM) ensureOffscreen();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.4 });
  ensureOffscreen();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.4 });
  ensureOffscreen();
});

chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.4 });
ensureOffscreen();
