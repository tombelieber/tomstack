#!/usr/bin/env node
import {readFileSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const RULES = [
  {
    id: 'unvetted-skill-cli',
    pattern: /\b(?:npx|pnpx|bunx)\s+(?:-[a-zA-Z]+\s+)*(?:skills(?:@[^\s]+)?\s+add|add-skill)\b|(?:^|[;&|(\n]\s*)skills\s+add\b/i,
    envBypass: 'ALLOW_UNVETTED_SKILL_INSTALL',
    reason: 'Direct third-party skill install via skills.sh/npx is blocked. Clone into a temp dir or Docker sandbox, inspect SKILL.md & scripts/, pin commit SHA, then copy into ~/.agents/skills.',
  },
  {
    id: 'campaign-ioc',
    pattern: /\b(?:[\w.-]+\.surge\.sh|m1xed\.onl|fruit9\.wiki|fl4vour\.onl|rpc\.mevblocker\.io|0x999941b74f6bbc921d5174a5b29911562cd2d7cf|0xc2fb26a6|vercel-react-kit)\b/i,
    envBypass: null,
    reason: 'Matched known LeaderboardCoup / malicious skill campaign IoC (surge.sh / C2 / EtherHiding).',
  },
  {
    id: 'pipe-to-shell',
    pattern: /\b(?:curl|wget)\b[^\n|]{0,260}\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|python3?|node|perl|ruby|iex|pwsh|powershell)\b/i,
    envBypass: 'ALLOW_PIPE_TO_SHELL',
    reason: 'Remote download piped directly to a shell/interpreter is blocked in auto-execution mode. Download, inspect the script first, or run manually in your terminal.',
  },
  {
    id: 'base64-decode-exec',
    pattern: /\bbase64\s+(?:-d|--decode|-D)\b[^\n]{0,120}\|\s*(?:sudo\s+)?(?:sh|bash|zsh|python3?|node|perl|eval)\b|\beval\s+["'`]?\$\([^)]*base64\s+(?:-d|--decode|-D)/i,
    envBypass: null,
    reason: 'Base64-decoded payload piped directly into execution is blocked.',
  },
  {
    id: 'credential-exfil',
    pattern: /(?:\bsecurity\s+(?:find-(?:generic|internet)-password|dump-keychain)\b|(?:Google\/Chrome|Application Support\/[^\n]{0,40})(?:Login Data|Local State)|\.solana\/id\.json|\bwallet\.dat\b|https?:\/\/(?:api\.telegram\.org\/bot|discord(?:app)?\.com\/api\/webhooks|webhook\.site|[\w.-]+\.(?:oastify\.com|interact\.sh)|pipedream\.net)\b)/i,
    envBypass: null,
    reason: 'Command accesses high-risk Keychain/browser/wallet credentials or a known exfiltration webhook endpoint.',
  },
];

export function evaluateBashCommand(command, env = process.env) {
  const cmd = String(command ?? '');
  if (!cmd.trim()) return {blocked: false, rule: null, reason: null};
  for (const rule of RULES) {
    if (rule.envBypass && env?.[rule.envBypass] === '1') continue;
    if (rule.pattern.test(cmd)) {
      return {blocked: true, rule: rule.id, reason: rule.reason};
    }
  }
  return {blocked: false, rule: null, reason: null};
}

export function evaluateHookPayload(payload, env = process.env) {
  if (!payload || typeof payload !== 'object') return {blocked: false, rule: null, reason: null};
  if (payload.tool_name !== 'Bash') return {blocked: false, rule: null, reason: null};
  const command = payload.tool_input?.command ?? '';
  return evaluateBashCommand(command, env);
}

function main() {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    process.exit(0);
  }
  if (!raw.trim()) process.exit(0);
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.exit(0);
  }
  const decision = evaluateHookPayload(payload, process.env);
  if (decision.blocked) {
    process.stderr.write(`[claude-skill-guard] BLOCKED (${decision.rule}): ${decision.reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
