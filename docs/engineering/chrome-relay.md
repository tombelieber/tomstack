# Chrome Relay

Fast, zero-popup Chrome browser automation across signed-in Chrome profiles using a zero-dependency local MV3 extension hub, Stdio MCP server, and CLI.

## Why use it

- Eliminates Chrome's `"Allow remote debugging?"` popups by avoiding `chrome.debugger` / CDP attachment.
- Keeps multiple already signed-in Chrome profiles (`personal`, `work`, ...) persistently connected through an MV3 Offscreen WebSocket bridge.
- Returns compact indexed interactive elements (`data-relay-idx`, ~10× smaller than full accessibility snapshots) to cut agent token overhead.
- Enforces fail-closed domain allowlisting (`relay.config.json`) and strict owned-tab isolation so user tabs are never touched.

## Files

- Skill contract: [SKILL.md](../../skills/engineering/chrome-relay/SKILL.md)
- Zero-dependency runtime & MV3 extension: [tools/chrome-relay/README.md](../../tools/chrome-relay/README.md)

## Quick test

```bash
node --test tools/chrome-relay/chrome-relay.test.mjs
```
