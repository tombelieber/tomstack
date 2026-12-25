# Skill source map

Tomstack is the canonical source for the reusable skill contracts below. The
former repositories redirect skill users here and remain available only where
they also ship a CLI, hooks, tracking infrastructure, or an existing public
install path.

| Skill | Canonical Tomstack path | Former or compatibility source |
|---|---|---|
| `auto-pilot` | `skills/engineering/auto-pilot` | [`tombelieber/codex-auto-pilot`](https://github.com/tombelieber/codex-auto-pilot) owns the installer, optional legacy history/receipts, and standalone Codex plugin; the active skill is guidance only |
| `batch-grill-me` | `skills/engineering/batch-grill-me` | Bundled decision-clarification dependency, also distributed by `codex-auto-pilot` |
| `chrome-relay` | `skills/engineering/chrome-relay` | Zero-dependency local MV3 Chrome Extension Hub, Stdio MCP server, and CLI under `tools/chrome-relay/` |
| `impact-aware-qa` | `skills/engineering/impact-aware-qa` | [`tombelieber/impact-aware-qa`](https://github.com/tombelieber/impact-aware-qa) is a frozen historical distribution that redirects here |
| `local-first-agent-harness` | `skills/engineering/local-first-agent-harness` | Promoted from the local agent skill library with Pillar 8 anti-decay budgets & $0 telemetry |
| `low-latency-game-engine` | `skills/engineering/low-latency-game-engine` | New canonical playbook for zero-copy binary views, Transferable Workers, GPU sub-range uploads, SoA loops, and raw input latency |
| `oss-readme-video` | `skills/engineering/oss-readme-video` | New canonical de-facto README studio combining Hypit-grade landing-page READMEs with auto-captured non-slop product demo videos and bespoke non-canned audio |
| `sota-pwa-product-craft` | `skills/engineering/sota-pwa-product-craft` | Promoted cross-repo PWA UI/UX craft playbook distilled from Corner Club & starter iterations |
| `ui-mr-visual-review` | `skills/engineering/ui-mr-visual-review` | Promoted from the previously local-only Codex and Claude skill |
| `backup` | `skills/productivity/backup` | [`tombelieber/claude-backup`](https://github.com/tombelieber/claude-backup) still owns the CLI, scheduler, npm package, and standalone Claude plugin |
| `chatgpt-share-dump` | `skills/productivity/chatgpt-share-dump` | [`tombelieber/chatgpt-share-dump`](https://github.com/tombelieber/chatgpt-share-dump) still owns the CLI, tracked installer, and archive implementation |
| `claude-clean-reborn` | `skills/productivity/claude-clean-reborn` | New canonical skill; guided cleanup and metadata-only audit, informed by primary vendor documentation and observed browser partition failures |
| `cleanup` | `skills/productivity/cleanup` | `orphan-reaper/skills/cleanup` remains a product-plugin compatibility snapshot until the CLI is extracted from this repository |
| `first-principles-xy-problems` | `skills/productivity/first-principles-xy-problems` | Migrated from the former local-only Codex skill |
| `pain-point-mining` | `skills/productivity/pain-point-mining` | [`tombelieber/pain-point-mining-agent`](https://github.com/tombelieber/pain-point-mining-agent) still owns its CLI installer and tracked distribution |
| `product-demo-studio` | `skills/productivity/product-demo-studio` | New canonical skill; optional upstream video tools are pinned and loaded on demand |

Edit reusable decision logic in Tomstack first. Product repositories own
runtime implementation and may keep narrowly adapted skill snapshots while
their legacy install paths remain supported. Do not replace those snapshots
with symlinks: plugin packaging and GitHub installs must preserve real files.

## Independently maintained products

[App Canvas](https://github.com/tombelieber/app-canvas) owns its canonical
`skills/app-canvas` skill, references, CLI, marketplace and releases together.
It is not a Tomstack skill or compatibility snapshot. This repository retains
only its discovery listing and [migration guide](engineering/app-canvas.md).
Edit and release App Canvas in its own repository without a paired Tomstack release.

[Ferret](https://github.com/tombelieber/ferret) owns its canonical
`skills/ferret` skill, native Rust CLI, `llms.txt`, Homebrew Formula,
marketplace, and GitHub releases together. This repository retains only its
discovery listing so agents and users can install `ferret@tomstack` or install
the macOS binary directly from `tombelieber/ferret`.
