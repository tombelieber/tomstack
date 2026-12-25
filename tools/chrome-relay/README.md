# Zero-Popup Chrome Relay (Local MV3 Extension + MCP + CLI)

Control your existing **signed-in Chrome profiles** from Claude Code, Codex, or Antigravity with **zero `"Allow remote debugging?"` popups**, **zero npm dependencies**, and **~10× smaller DOM payloads** than full accessibility snapshots.

## Why this exists

`chrome-devtools` MCP and CDP-attached browsers are great for WebGL profiling, Lighthouse, and heap snapshots — but painful for daily signed-in web workflows:

| Pain point | `chrome-devtools` / CDP | `chrome-relay` (MV3 Extension Hub) |
| :--- | :--- | :--- |
| **"Allow remote debugging?" popup** | Fires repeatedly on attached Chrome profiles | **Zero** (never calls `chrome.debugger`) |
| **Signed-in sessions & multi-profile** | Often starts a clean logged-out profile or single target | Connects any number of already signed-in Chrome profiles (`personal`, `work`, ...) |
| **DOM token footprint** | Full accessibility tree (`take_snapshot`) | Compact indexed interactive elements (`data-relay-idx`, ~10× smaller) |
| **Safety boundary** | Full DevTools access across every tab | **Fail-closed domain allowlist** + strict **owned-tab isolation** (never touches your tabs) |
| **Dependencies** | Headless binary / packages | **Zero npm dependencies** (pure Node.js `>=20` built-ins) |

## 30-Second Quickstart

### 1. Start the local hub (auto-generates a 24-byte Bearer token)

```bash
cp tools/chrome-relay/relay.config.example.json tools/chrome-relay/relay.config.json
node tools/chrome-relay/hub.mjs
```

On first run, `hub.mjs` writes a random localhost token into `tools/chrome-relay/chrome-extension/config.json` (`0600`) and `.relay-daemon.json` (`0600`).

### 2. Load the unpacked MV3 extension in each Chrome profile you want to connect

1. Open `chrome://extensions` in your signed-in Chrome profile.
2. Enable **Developer mode** → click **Load unpacked** → select `tools/chrome-relay/chrome-extension`.
3. Click the **Chrome Relay** toolbar icon, set a profile alias (e.g. `personal` or `work`), and click **Save Alias & Reconnect**.

### 3. Verify from CLI or wire into MCP

**CLI:**

```bash
node tools/chrome-relay/cli.mjs probe
node tools/chrome-relay/cli.mjs open --profile personal --url https://github.com/tombelieber
node tools/chrome-relay/cli.mjs dom --target <targetId>
node tools/chrome-relay/cli.mjs act --target <targetId> --op click --idx 1
node tools/chrome-relay/cli.mjs screenshot --target <targetId> --out /tmp/shot.jpg
node tools/chrome-relay/cli.mjs close
```

**MCP config** (Claude Code `~/.claude.json`, Codex `~/.codex/config.toml`, or Antigravity `mcp_config.json`):

```json
{
  "mcpServers": {
    "chrome-relay": {
      "command": "node",
      "args": ["/absolute/path/to/tomstack/tools/chrome-relay/mcp-server.mjs"]
    }
  }
}
```

## Security Model (Fail-Closed by Default)

- **Localhost-only:** Listens strictly on `127.0.0.1` with a random 48-hex-char Bearer token (`0600`).
- **Explicit host allowlist:** Only domains listed in `relay.config.json` `allowedHosts` can be opened. `chrome://`, `file://`, plain HTTP outside `localhost`/`127.0.0.1`, banking sites, and email domains fail closed by default.
- **Owned-tab isolation:** The service worker persists `ownedTabIds` in `chrome.storage.session` and refuses `dom`, `act`, `read`, `screenshot`, or `close` on any tab you opened manually.
- **One-time upload/screenshot nonces:** Local image transfers use 16-byte single-use nonces with 30-second expiry and image magic-byte validation.

## Verify tests

```bash
node --test tools/chrome-relay/chrome-relay.test.mjs
```

---

*Part of Tom's AI-Native Mac Toolkit: [ferret](https://github.com/tombelieber/ferret) · [tomstack](https://github.com/tombelieber/tomstack) · [skill-guard](../skill-guard/)*
