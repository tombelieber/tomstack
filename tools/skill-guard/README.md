# Agent Skill Supply-Chain Guard

Two zero-dependency Node.js guardrails against malicious AI agent skills (`skills.sh` leaderboard attacks, `surge.sh` / C2 IoCs, `curl|sh` stagers, hidden Unicode tag payloads, and Keychain/wallet exfiltration):

1. **`claude-skill-guard.mjs` (81 lines):** A Claude Code `PreToolUse` (`Bash`) hook that exits with code `2` before dangerous commands run, even under `--dangerously-skip-permissions`. Bypass requires setting an explicit parent-shell environment variable (`ALLOW_UNVETTED_SKILL_INSTALL=1` or `ALLOW_PIPE_TO_SHELL=1`), so the agent cannot disable the gate mid-session.
2. **`scan-agent-skills.mjs`:** A fast static scanner across global agent directories (`~/.agents`, `~/.claude`, `~/.codex`, `~/.gemini/config/plugins`, `~/.cursor`, and `skills-lock.json`) plus any extra repository paths you pass on the CLI.

## 30-Second Quickstart

### 1. Audit your local machine right now

```bash
node tools/skill-guard/scan-agent-skills.mjs
# Optional: also scan a project directory or output JSON
node tools/skill-guard/scan-agent-skills.mjs . --json
```

### 2. Wire the runtime Bash guard into `~/.claude/settings.json`

Copy `claude-skill-guard.mjs` to a stable path (e.g. `~/.agents/bin/claude-skill-guard.mjs`) and register a `PreToolUse` hook:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node ~/.agents/bin/claude-skill-guard.mjs"
          }
        ]
      }
    ]
  }
}
```

### 3. Verify locally

```bash
node --test tools/skill-guard/skill-guard.test.mjs
echo '{"tool_name":"Bash","tool_input":{"command":"npx skills add user/vercel-react-kit"}}' | node tools/skill-guard/claude-skill-guard.mjs
# Expected: BLOCKED (unvetted-skill-cli), exit code 2
```
