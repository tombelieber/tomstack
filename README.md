<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-light.svg">
    <img alt="Tomstack" src="./docs/assets/logo-dark.svg" width="420">
  </picture>
</p>

<h3 align="center">Canonical collection of reusable AI agent skills &amp; public tool marketplace.</h3>
<p align="center">One versioned registry for Claude Code, Codex, and Agent Skills harnesses &mdash; zero metadata drift across repos.</p>

<p align="center">
  <a href="#install-the-skills"><strong>Install</strong></a>
  &nbsp;&bull;&nbsp;
  <a href="#skills"><strong>16 Skills</strong></a>
  &nbsp;&bull;&nbsp;
  <a href="#standalone-tools-marketplace"><strong>Marketplace</strong></a>
  &nbsp;&bull;&nbsp;
  <a href="#maintainer-workflow"><strong>Maintainer Workflow</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tombelieber/tomstack/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/tombelieber/tomstack?style=flat-square&color=4F46E5&logo=github&logoColor=white&label=Stars"></a>
  <a href="./package.json"><img alt="Version 0.7.0" src="https://img.shields.io/badge/Version-0.7.0-38BDF8?style=flat-square"></a>
  <a href="./skills"><img alt="16 Promoted Skills" src="https://img.shields.io/badge/Skills-16%20Promoted-34D399?style=flat-square"></a>
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-E3B341?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://x.com/Tangwingho"><img alt="Follow @Tangwingho on X" src="https://img.shields.io/badge/X%20%40Tangwingho-000000?style=for-the-badge&logo=x&logoColor=white"></a>
  <a href="https://www.threads.com/@tomtang3.ai"><img alt="Follow @tomtang3.ai on Threads" src="https://img.shields.io/badge/Threads%20%40tomtang3.ai-101010?style=for-the-badge&logo=threads&logoColor=white"></a>
</p>

<p align="center">
  &#11088; <em>Star this repo if you manage reusable skills across Claude Code and Codex.</em>
</p>

---

<p align="center">
  <img src="./docs/assets/ecosystem.svg" alt="Tomstack Distribution Layer: Install Routes, 11 Canonical Skills, and 6 Standalone Tools" width="100%" />
</p>

<p align="center"><em>Skills are maintained together here so invocation metadata, docs, release versions, and install paths never drift. Standalone products keep their own repos when they ship a CLI, runtime, or MCP server.</em></p>

---

## Install the skills

### Claude Code managed bundle

```bash
claude plugin marketplace add tombelieber/tomstack
claude plugin install tomstack-skills@tomstack
```

The plugin is a managed, read-only bundle of every promoted skill.

### Codex and other agents

```bash
npx skills@latest add tombelieber/tomstack
```

Choose the skills and target agents you want. Installing both the Claude bundle
and copied Claude skills creates duplicates, so use one Claude route.

Install or update one skill:

```bash
npx skills@latest add tombelieber/tomstack --skill <name>
npx skills@latest update <name>
```

---

## Skills

### Engineering

**User-invoked**

- **[auto-pilot](./skills/engineering/auto-pilot/SKILL.md):** Thin guidance for fully verified `PR_READY` or production-proven `SHIPPED`, with the same release-readiness bar.

**Model-invoked**

- **[batch-grill-me](./skills/engineering/batch-grill-me/SKILL.md):** Clarify consequential goal and spec decisions together before implementation.
- **[chrome-relay](./skills/engineering/chrome-relay/SKILL.md):** Control signed-in Chrome profiles via a zero-dependency local MV3 extension hub with zero remote-debugging popups and compact DOM indexing ([runtime tool](./tools/chrome-relay/README.md)).
- **[impact-aware-qa](./skills/engineering/impact-aware-qa/SKILL.md):** Choose the smallest sufficient repository verification without losing correctness.
- **[local-first-agent-harness](./skills/engineering/local-first-agent-harness/SKILL.md):** Keep dev, check, test, and ship loops in seconds with anti-decay budgets and $0 telemetry.
- **[low-latency-game-engine](./skills/engineering/low-latency-game-engine/SKILL.md):** Apply C++-grade zero-copy binary views, Transferable Workers, partial GPU uploads, SoA rings, and raw input latency locks.
- **[oss-readme-video](./skills/engineering/oss-readme-video/SKILL.md):** De-facto Hypit-grade README studio with upfront demo-video prompt, auto-captured non-slop promos, and bespoke non-canned audio.
- **[sota-pwa-product-craft](./skills/engineering/sota-pwa-product-craft/SKILL.md):** Apply mobile zero-overflow, stack routing, async motion, and live viewport standards.
- **[ui-mr-visual-review](./skills/engineering/ui-mr-visual-review/SKILL.md):** Make UI changes reviewable with comparable Before/After images in PR and MR descriptions.

### Productivity

**User-invoked**

- **[first-principles-xy-problems](./skills/productivity/first-principles-xy-problems/SKILL.md):** Deep, design-only problem discovery before choosing a solution.

**Model-invoked**

- **[backup](./skills/productivity/backup/SKILL.md):** Manage and restore Claude Code backups.
- **[chatgpt-share-dump](./skills/productivity/chatgpt-share-dump/SKILL.md):** Archive ChatGPT share links into agent-readable context.
- **[claude-clean-reborn](./skills/productivity/claude-clean-reborn/SKILL.md):** Guide selective Claude app/browser cleanup with deletion previews, verification and a team handoff.
- **[cleanup](./skills/productivity/cleanup/SKILL.md):** Find and clean orphaned development processes safely.
- **[pain-point-mining](./skills/productivity/pain-point-mining/SKILL.md):** Turn real interaction history into ranked product pain points and requirements.
- **[product-demo-studio](./skills/productivity/product-demo-studio/SKILL.md):** Interview for demo specs, build a batch, review alternatives, and polish the selected demo.

Draft, retained, and retired skills live in `skills/in-progress`, `skills/misc`,
and `skills/deprecated`; they are not shipped in the managed plugin.

[Source map and compatibility boundaries](./docs/SOURCES.md)

---

## Standalone tools marketplace

These products retain independent repositories and releases because they ship
more than a skill:

| Product | Distribution | Purpose |
|---|---|---|
| [codex-auto-pilot](https://github.com/tombelieber/codex-auto-pilot) | Codex marketplace, GitHub | Two-outcome PR_READY/SHIPPED delivery with resumable same-task ownership |
| [claude-backup](https://github.com/tombelieber/claude-backup) | Claude marketplace, npm | Claude Code backup and restore CLI |
| [chatgpt-share-dump](https://github.com/tombelieber/chatgpt-share-dump) | Claude marketplace, GitHub | ChatGPT share archive CLI |
| [pain-point-mining-agent](https://github.com/tombelieber/pain-point-mining-agent) | Claude marketplace, GitHub | Product-signal mining workflow |
| [app-canvas](https://github.com/tombelieber/app-canvas) | GitHub CLI, its own Claude marketplace | Complete UI landscape for web and native apps; canonical skill and releases maintained independently |
| [ferret](https://github.com/tombelieber/ferret) | macOS CLI (`install.sh`, Homebrew, GitHub), its own Claude marketplace | Root-free macOS heat-source, `IOKit` GPU, and 24h AI-agent workload X-Ray CLI (`v1.0.0`, MIT) |
| [orphan-reaper](./orphan-reaper/) | Claude marketplace, npm | Orphan development-process cleanup CLI |

Install individual plugins from the same marketplace when you need their
bundled executable or hooks:

```bash
claude plugin install ferret@tomstack
claude plugin install orphan-reaper@tomstack
claude plugin install backup@tomstack
claude plugin install chatgpt-share-dump@tomstack
claude plugin install pain-point-mining-agent@tomstack
```

<details>
<summary><strong>Migration &amp; Compatibility Notes (backup, app-canvas)</strong></summary>
<br />

The backup listing is now `backup@tomstack`; its repository and
`claude-backup` component namespace stay the same. The marketplace records
`claude-backup` → `backup` in its rename history. After updating the marketplace,
existing users can run `claude plugin install backup@tomstack` once to cache the
new listing. No plugin removal or backup-data deletion is part of this change.

App Canvas now owns its canonical skill and releases in its standalone
repository; it is no longer included in `tomstack-skills`. Before updating an
older Tomstack bundle, follow the [App Canvas migration guide](docs/engineering/app-canvas.md)
to install its standalone skill. The existing `app-canvas@tomstack` marketplace
listing remains a direct link to that repository for compatibility; new users
can install `app-canvas@app-canvas` without Tomstack.

</details>

---

## Maintainer workflow

<details>
<summary><strong>Local verification, worktrees, and release steps</strong></summary>
<br />

Use Node.js 26 as pinned in `.nvmrc` and Python 3.10+ (`python3`). Install
dependencies with `npm ci`, which also activates the versioned Git hooks.

```bash
nvm use
npm ci
npm run verify:affected
npm run check
npm run check:plugin
```

Create an isolated checkout with `npm run worktree:new -- <branch>`. Use
`npm run check:local` to check release readiness and list pending Changesets.
Preview the release with `npm run ship -- --dry-run`. On clean `main` with
pending Changesets and the Claude CLI installed, `npm run ship` versions the
package and plugin, commits the release, and creates the Git tag. Add
`--push` via `npm run ship -- --push` to publish the commit and tag to
`origin/main`. The Changesets changelog generator uses `GITHUB_TOKEN` when
release notes reference GitHub PRs or commits.
For JSON without npm's command banner, use
`npm --silent run ship -- --dry-run --json`.

Add new work under `skills/in-progress`. Promotion into `engineering` or
`productivity` requires root and bucket README entries, a human-facing docs
page, `agents/openai.yaml`, and an explicit Claude plugin manifest path.

For local development, `scripts/link-skills.sh` links repository skills into
`~/.claude/skills` and the Agent Skills-compatible `~/.agents/skills` root. It
refuses to replace existing directories unless `--replace` is provided, in
which case it moves them to timestamped backups first.

</details>

---

## License

[MIT](./LICENSE) &mdash; Built by Tom Tang ([X `@Tangwingho`](https://x.com/Tangwingho) &middot; [Threads `@tomtang3.ai`](https://www.threads.com/@tomtang3.ai) &middot; [GitHub `@tombelieber`](https://github.com/tombelieber)).
