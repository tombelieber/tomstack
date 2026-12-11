---
name: local-first-agent-harness
description: Onboard, audit, or optimize any repository onto Tom's SOTA local-first agent SDLC standard so dev, check, merge, and ship complete in seconds rather than minutes. Use when onboarding an ongoing repo, trimming slow CI/GitHub Actions, speeding up tests/checks, adding worktree isolation, or upgrading a repo's agent harness and toolchain.
---

# Local-First Agent SDLC Standard

Optimize every ongoing repository so agent-driven `dev`, `check`, `merge`, and `ship` loops run in **seconds, not minutes**, using local compute first and deterministic code guardrails instead of slow remote CI or long prose rules.

## Speed Budgets (Target Bar)

Measure before and after in concrete seconds; trim anything that breaks these budgets without adding real safety:

| Loop | Target | How to Hit It |
| --- | --- | --- |
| Fast static + architecture gate (`pre-commit`) | `< 1s` | Fast linter (Biome/oXLint) + zero-dep architectural/boundary/cycle/dep-parity check |
| Diff-aware cross-layer check (`verify:affected`) | `2–15s` | Route only affected workspaces/layers from `git diff` (`--e2e` for targeted browser specs) |
| Full local quality gate (`check` / `pre-push`) | `< 15–30s` | Parallel typecheck + fast unit tests + fail-closed git-fingerprint receipt |
| Browser E2E / integration fixtures | `< 45–60s` | Shared stateless test cluster + fine-grained parallel Playwright workers + isolated cluster only for stateful global assertions |
| Worktree creation (`worktree:new`) | `< 10s` | Offline-first dependency install (`npm ci --prefer-offline` / Bun cache) + dynamic ports |

## 8-Pillar SOTA Checklist

1. **Cross-Layer Contract Source of Truth:** Derive or share one typed contract across frontend, backend, and non-JS runtimes (e.g. `@contracts/*`, Hono route types, `ts-rs`). Changing one field must surface every caller via typecheck.
2. **Deterministic Guardrails Over Prose:** Encode recurring agent mistakes as fast executable checks (import boundary lint, zero circular deps, workspace `dep-parity`, `doc-freshness`, 600-line `size-ratchet`, local-CI policy) rather than bloating `AGENTS.md`.
3. **Diff-Aware Verification Router (`verify:affected`):** One root command tells the agent exactly what the current diff touches and which checks, follow-up gates, and E2E shards (`--e2e`) are required.
4. **Multi-Agent Worktree Isolation:** Never hardcode fixed dev/test ports or kill global processes on startup. Allocate dynamic per-worktree ports, isolated test databases/registries, and expose agent-observable `--json` + persistent log paths.
5. **Local-First CI/CD (Trim Cloud GitHub Actions):** Prefer `.githooks/pre-commit` + `.githooks/pre-push` + local release verification over cloud GitHub Actions. Keep remote CI **only** when a genuine local constraint exists (e.g. multi-OS native binaries, notarization/signing, external webhooks/deploy secrets unavailable locally).
6. **Strict End-to-End Type Safety & Minimal Build Friction:** Prefer native TypeScript execution (Node 26 type-stripping / Bun / Wrangler esbuild with `erasableSyntaxOnly: true`) and zero unnecessary build/bundler layers. Keep `strict: true` and `0` `@ts-ignore` escapes.
7. **Pinned Latest Stable Toolchains:** Pin Node/Bun/Rust/Swift versions deterministically (`.nvmrc`, `rust-toolchain.toml`, `engines`, lockfile) so every worktree and agent resolves identically.
8. **Anti-Decay Speed Budget Ratchet & $0 Local Telemetry:** Prevent harness creep as the codebase grows by committing explicit numeric budgets (`tools/speed-budgets.json`), appending $0 JSONL timings per run to `<git-common-dir>/<repo>-perf-log.jsonl` (`perf:stats` for P50/P95 & regression warnings), enforcing a deterministic `harness-budget` lint check (e.g. banning uncached repeated package builds in test files + asserting E2E shard parity), caching Vite/Worker builds by input content hash, and reusing short-TTL fail-closed git-fingerprint check receipts across `check` -> `pre-push` -> `ship`.

## Audit-First & Trim-First Procedure

1. **Read-Only Audit First:** Inspect actual `package.json`, workspace configs, `AGENTS.md`, git hooks, `.github/workflows/`, dev/test scripts, and live timings. Never guess.
2. **Score Against the 8 Pillars + Speed Budgets:** Produce a compact scorecard (`Current -> Bottleneck/Gap -> Target Seconds`) and rank the top 3–5 highest-ROI trims/upgrades.
3. **Respect Native Stack:** Borrow the *harness principles*, not unnecessary rewrites. Keep Bun/Turbo/Cargo/iOS where it already fits; do not swap package managers or add bundlers/task runners without measured build duplication.
4. **Confirm Scope Before Mutating CI/Deps:** Get explicit sign-off on removing/trimming GitHub Actions workflows or upgrading major runtimes, then execute in small, independently revertible atomic commits.
5. **Prove Speed & Correctness:** Record real before/after wall-clock timings (`check:fast`, `check`, E2E shards, ship dry-run) and verify all gates pass before committing and pushing.
