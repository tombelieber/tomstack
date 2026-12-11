# Local-First Agent Harness

## What it does

Audits, optimizes, and protects local-first developer & agent workflows across any repository so `dev`, `check`, `verify:affected`, E2E suites, and release checks complete in seconds rather than minutes. Includes an 8-pillar rubric with anti-decay speed budgets (`speed-budgets.json`), `$0` local JSONL perf telemetry, fail-closed check receipts, and shared-cluster E2E sharding.

## When to reach for it

Use when onboarding an ongoing repository, trimming slow CI or test loops, adding multi-agent worktree isolation, or preventing verification latency from creeping back up as a codebase grows.

## Install

```bash
npx skills@latest add tombelieber/tomstack --skill local-first-agent-harness
```

## It's working if

`pre-commit` static and architectural lint checks run under `1.5s`, `verify:affected` routes changes cleanly without running unaffected heavy suites, E2E shards run concurrently with explicit budget telemetry, and every new regression guard is encoded in deterministic checks rather than prose.
