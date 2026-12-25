---
name: chrome-relay
description: Fast, zero-popup Chrome automation across signed-in Chrome profiles via a zero-dependency local MV3 Chrome Extension Hub (`chrome-relay` MCP server + CLI). Use when automating daily signed-in web workflows without `"Allow remote debugging?"` prompts; keep `chrome-devtools` MCP strictly for WebGL/GPU/Lighthouse/Heap debugging.
---

# Chrome Relay (`chrome-relay`)

Use the local zero-popup MV3 Chrome Extension Hub (`tools/chrome-relay/`) whenever an agent needs to drive already signed-in Chrome profiles (GitHub, X, Threads, localhost apps, dashboards) without triggering `chrome.debugger` / `"Allow remote debugging?"` dialogs.

## When to use `chrome-relay` vs `chrome-devtools`

- **Use `chrome-relay` (`chrome_*` MCP tools or `cli.mjs`) for:**
  - Signed-in daily web workflows across multiple Chrome profiles (`personal`, `work`, etc.).
  - Compact interactive DOM inspection (`chrome_dom` returns `data-relay-idx` elements, ~10× smaller than full accessibility trees).
  - Owned-tab automation (`chrome_open` → `chrome_dom` → `chrome_act` → `chrome_read` → `chrome_screenshot` → `chrome_close`) that never touches user-opened tabs.
- **Keep `chrome-devtools` MCP strictly for:**
  - WebGL2/WebGPU FPS profiling, Performance traces, CPU throttling, Heap snapshots, Lighthouse audits, or non-allowlisted debugging targets.

## Tool Surface

| MCP Tool | CLI Equivalent | Purpose |
| :--- | :--- | :--- |
| `chrome_probe` | `cli.mjs probe` | List connected Chrome profiles and allowlisted hosts |
| `chrome_list_tabs` | `cli.mjs tabs --profile all` | Read-only tab list across connected profiles |
| `chrome_open` | `cli.mjs open --profile personal --url <url>` | Open or navigate a relay-owned tab on an allowlisted host |
| `chrome_dom` | `cli.mjs dom --target <targetId>` | Compact indexed interactive elements (`data-relay-idx`) |
| `chrome_act` | `cli.mjs act --target <targetId> --op click\|type\|select\|press\|scroll\|wait\|upload` | Deterministic UI action by `idx` or CSS selector |
| `chrome_read` | `cli.mjs read --target <targetId>` | Clean visible page text and headings |
| `chrome_screenshot` | `cli.mjs screenshot --target <targetId> --out /abs/shot.jpg` | Capture visible owned tab JPEG to disk |
| `chrome_close` | `cli.mjs close [--target <targetId>]` | Close relay-owned temporary tabs only |

## Safety Invariants

1. **Fail-closed host allowlist:** Never open domains outside `relay.config.json` `allowedHosts`; never allow `chrome://`, `file://`, or non-localhost plain HTTP.
2. **Owned-tab isolation:** Only act on `targetId` values created by `chrome_open`; always call `chrome_close` when finished so temporary tabs never pile up.
3. **Zero remote-debugging flags:** Never ask the user to relaunch Chrome with `--remote-debugging-port` when `chrome-relay` is available.
