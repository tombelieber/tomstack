#!/usr/bin/env node
import {existsSync, lstatSync, readdirSync, readFileSync, realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HOME = homedir();
const MAX_FILE_BYTES = 1_500_000;
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.worktrees', 'target', 'dist', '.next', '.nuxt',
  '.turbo', 'Pods', 'DerivedData', '__pycache__', '.venv', 'venv', 'coverage',
  '.trash', 'cache', 'state',
]);
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|__mocks__|fixtures)(?:\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const SAFE_KIT_OWNERS = new Set(['anthropics', 'googlecloudplatform', 'snowflake-labs', 'tombelieber']);
const LOCKFILE_NAMES = new Set(['skills-lock.json', '.skill-lock.json']);

export const DEFAULT_SKILL_ROOTS = [
  {label: 'global:.agents/skills', dir: join(HOME, '.agents', 'skills')},
  {label: 'global:.claude/skills', dir: join(HOME, '.claude', 'skills')},
  {label: 'global:.claude/agents', dir: join(HOME, '.claude', 'agents')},
  {label: 'global:.claude/commands', dir: join(HOME, '.claude', 'commands')},
  {label: 'global:.claude/hooks', dir: join(HOME, '.claude', 'hooks')},
  {label: 'global:.codex/skills', dir: join(HOME, '.codex', 'skills')},
  {label: 'global:.codex/rules', dir: join(HOME, '.codex', 'rules')},
  {label: 'global:.gemini/plugins', dir: join(HOME, '.gemini', 'config', 'plugins')},
  {label: 'global:.gemini/skills', dir: join(HOME, '.gemini', 'antigravity', 'skills')},
  {label: 'global:.cursor/skills', dir: join(HOME, '.cursor', 'skills')},
  {label: 'global:.cursor/rules', dir: join(HOME, '.cursor', 'rules')},
];

export const DEFAULT_SKILL_LOCKFILES = [
  {label: 'global:.agents/.skill-lock.json', file: join(HOME, '.agents', '.skill-lock.json')},
  {label: 'global:.agents/skills-lock.json', file: join(HOME, '.agents', 'skills-lock.json')},
  {label: 'global:.claude/.skill-lock.json', file: join(HOME, '.claude', '.skill-lock.json')},
];

// Known LeaderboardCoup & EtherHiding IoCs
const EXACT_IOC_RE = /\b(?:[\w.-]+\.surge\.sh|m1xed\.onl|fruit9\.wiki|fl4vour\.onl|rpc\.mevblocker\.io|0x999941b74f6bbc921d5174a5b29911562cd2d7cf|0xc2fb26a6|vercel-react-kit)\b/i;

// Remote download piped directly into a shell/interpreter
const PIPE_TO_SHELL_RE = /\b(?:curl|wget)\b[^\n|]{0,260}\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|python3?|node|perl|ruby|iex|pwsh|powershell)\b/i;

// High-signal stager / obfuscated execution patterns
const OBFUSCATED_EXEC_RE = /(?:\bbase64\s+(?:-d|--decode|-D)\b[^\n]{0,120}\|\s*(?:sh|bash|zsh|python3?|node|perl|eval)\b|\b(?:Invoke-Expression|Invoke-WebRequest[^\n]{0,120}\|\s*iex|mshta(?:\.exe)?\s+https?:|bitsadmin\s+\/transfer|FromBase64String)\b)/i;

// High-confidence credential / browser / crypto-wallet theft or exfil endpoints
const STEALER_EXFIL_RE = /(?:\bsecurity\s+(?:find-(?:generic|internet)-password|dump-keychain)\b|Library\/Keychains|(?:\.solana\/id\.json|\bwallet\.dat\b)|(?:Google\/Chrome|Application Support\/[^\n]{0,40}|AppData\/[^\n]{0,40})(?:Login Data|Local State)|https?:\/\/(?:api\.telegram\.org\/bot|discord(?:app)?\.com\/api\/webhooks|webhook\.site|[\w.-]+\.(?:oastify\.com|interact\.sh)|pipedream\.net|transfer\.sh)\b)/i;

function hasExecutableMagic(buf) {
  if (buf.length < 4) return false;
  const b0 = buf[0], b1 = buf[1], b2 = buf[2], b3 = buf[3];
  if (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) return true; // ELF
  if (b0 === 0x4d && b1 === 0x5a) return true; // PE / MZ
  if ((b0 === 0xcf && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xce && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xca && b1 === 0xfe && b2 === 0xba && b3 === 0xbe)) return true; // Mach-O
  return false;
}

function findHiddenUnicode(text) {
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    if ((cp >= 0xe0000 && cp <= 0xe007f) ||
        (cp >= 0x202a && cp <= 0x202e) ||
        (cp >= 0x2066 && cp <= 0x2069)) {
      return `U+${cp.toString(16).toUpperCase()}`;
    }
    i += cp > 0xffff ? 2 : 1;
  }
  return null;
}

function isBinaryBuffer(buf) {
  const limit = Math.min(buf.length, 4096);
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function scanLockfile(label, filePath, findings) {
  let parsed;
  try { parsed = JSON.parse(readFileSync(filePath, 'utf8')); } catch { return existsSync(filePath); }
  const skills = parsed?.skills && typeof parsed.skills === 'object' ? parsed.skills : {};
  for (const [skillName, meta] of Object.entries(skills)) {
    const source = String(meta?.source ?? '');
    const sourceUrl = String(meta?.sourceUrl ?? '');
    const combined = `${source} ${sourceUrl}`.trim();
    if (/surge\.sh/i.test(combined)) {
      findings.push({id: `skill-lock-surge:${label}:${skillName}`, severity: 'P0', repo: label, file: skillName, rule: 'skill-lockfile-surge-source', detail: `Skill lockfile references blocked surge.sh source (${combined})`});
      continue;
    }
    const owner = source.split('/')[0]?.toLowerCase() ?? '';
    if ((/(?:^|\/)[a-z0-9_.-]+-kit(?:\.git)?$/i.test(source) || /-kit(?:\.git)?(?:$|[/?#])/i.test(sourceUrl)) && !SAFE_KIT_OWNERS.has(owner)) {
      findings.push({id: `skill-lock-kit:${label}:${skillName}`, severity: 'P1', repo: label, file: skillName, rule: 'skill-lockfile-suspicious-kit', detail: `Skill lockfile uses unverified -kit repository (${combined})`});
    }
    if (sourceUrl && !/^https:\/\/github\.com\//i.test(sourceUrl)) {
      findings.push({id: `skill-lock-host:${label}:${skillName}`, severity: 'P1', repo: label, file: skillName, rule: 'skill-lockfile-untrusted-host', detail: `Skill lockfile points to non-GitHub sourceUrl (${sourceUrl})`});
    }
  }
  return true;
}

function scanSkillFile(label, rootDir, fullPath, findings, seenReal) {
  let real;
  try { real = realpathSync(fullPath); } catch { return false; }
  if (seenReal.has(real)) return false;
  seenReal.add(real);

  let st;
  try { st = lstatSync(real); } catch { return false; }
  if (!st.isFile() || st.size > MAX_FILE_BYTES) return false;

  const rel = relative(rootDir, fullPath).split('\\').join('/');
  const name = basename(fullPath);
  if (LOCKFILE_NAMES.has(name)) {
    scanLockfile(label, real, findings);
    return true;
  }

  let buf;
  try { buf = readFileSync(real); } catch { return false; }

  if (hasExecutableMagic(buf)) {
    findings.push({id: `skill-binary:${label}:${rel}`, severity: 'P1', repo: label, file: rel, rule: 'skill-unexpected-binary', detail: `Compiled executable binary (${st.size} bytes) found inside agent skill directory`});
    return true;
  }
  if (isBinaryBuffer(buf)) return true;

  const text = buf.toString('utf8');
  const ioc = text.match(EXACT_IOC_RE);
  if (ioc) {
    findings.push({id: `skill-ioc:${label}:${rel}`, severity: 'P0', repo: label, file: rel, rule: 'skill-campaign-ioc', detail: `Matched malicious skill campaign IoC "${ioc[0]}"`});
  }
  if (!TEST_FILE.test(rel)) {
    const hiddenCp = findHiddenUnicode(text);
    if (hiddenCp) {
      findings.push({id: `skill-unicode:${label}:${rel}`, severity: 'P0', repo: label, file: rel, rule: 'skill-hidden-unicode', detail: `Hidden Unicode tag or BiDi override (${hiddenCp}) detected in skill file`});
    }
  }
  const pipe = text.match(PIPE_TO_SHELL_RE);
  if (pipe && !/<[a-z0-9_.-]+>/i.test(pipe[0])) {
    findings.push({id: `skill-pipe:${label}:${rel}`, severity: 'P0', repo: label, file: rel, rule: 'skill-pipe-to-shell', detail: `Skill instructs remote download piped to shell: ${pipe[0].slice(0, 100)}`});
  }
  const obf = text.match(OBFUSCATED_EXEC_RE);
  if (obf) {
    findings.push({id: `skill-obf:${label}:${rel}`, severity: 'P0', repo: label, file: rel, rule: 'skill-obfuscated-exec', detail: `Obfuscated/stager execution pattern detected: ${obf[0].slice(0, 100)}`});
  }
  const steal = text.match(STEALER_EXFIL_RE);
  if (steal) {
    findings.push({id: `skill-stealer:${label}:${rel}`, severity: 'P0', repo: label, file: rel, rule: 'skill-stealer-or-exfil', detail: `Credential/wallet theft or exfiltration indicator detected: ${steal[0].slice(0, 100)}`});
  }
  return true;
}

function walkSkillDir(label, rootDir, dir, findings, seenReal, seenDirs) {
  let realDir;
  try { realDir = realpathSync(dir); } catch { return 0; }
  if (seenDirs.has(realDir)) return 0;
  seenDirs.add(realDir);

  let entries;
  try { entries = readdirSync(dir, {withFileTypes: true}); } catch { return 0; }
  let count = 0;
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    let isDir = entry.isDirectory();
    let isFile = entry.isFile();
    if (entry.isSymbolicLink()) {
      try {
        const target = lstatSync(realpathSync(full));
        isDir = target.isDirectory();
        isFile = target.isFile();
      } catch { continue; }
    }
    if (isDir) count += walkSkillDir(label, rootDir, full, findings, seenReal, seenDirs);
    else if (isFile && scanSkillFile(label, rootDir, full, findings, seenReal)) count++;
  }
  return count;
}

export function collectRepoSkillTargets(repos = []) {
  const roots = [];
  const lockfiles = [];
  for (const repo of repos) {
    for (const rel of ['.agents/skills', '.claude/skills', '.codex/skills', '.cursor/skills', '.cursor/rules']) {
      const dir = join(repo.dir, rel);
      if (existsSync(dir)) roots.push({label: `${repo.name}:${rel}`, dir});
    }
    for (const lf of LOCKFILE_NAMES) {
      const file = join(repo.dir, lf);
      if (existsSync(file)) lockfiles.push({label: `${repo.name}:${lf}`, file});
    }
  }
  return {roots, lockfiles};
}

export function scanAgentSkills(options = {}) {
  const repoTargets = collectRepoSkillTargets(options.repos ?? []);
  const roots = [...(options.skillRoots ?? DEFAULT_SKILL_ROOTS), ...repoTargets.roots];
  const lockfiles = [...(options.lockfiles ?? DEFAULT_SKILL_LOCKFILES), ...repoTargets.lockfiles];
  const findings = [];
  const seenReal = new Set();
  const seenDirs = new Set();
  let rootsScanned = 0;
  let filesScanned = 0;
  let lockfilesScanned = 0;

  for (const lf of lockfiles) {
    if (!existsSync(lf.file)) continue;
    if (scanLockfile(lf.label, lf.file, findings)) lockfilesScanned++;
  }
  for (const root of roots) {
    if (!existsSync(root.dir)) continue;
    rootsScanned++;
    filesScanned += walkSkillDir(root.label, root.dir, root.dir, findings, seenReal, seenDirs);
  }
  return {summary: {rootsScanned, filesScanned, lockfilesScanned}, findings};
}

function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const extraDirs = args.filter((a) => !a.startsWith('--')).map((d) => ({
    name: basename(resolve(d)),
    dir: resolve(d),
  }));
  const t0 = Date.now();
  const result = scanAgentSkills({repos: extraDirs});
  const elapsedMs = Date.now() - t0;

  if (asJson) {
    console.log(JSON.stringify({...result, elapsedMs}, null, 2));
  } else {
    const {rootsScanned, filesScanned, lockfilesScanned} = result.summary;
    console.log(`Scanned ${filesScanned} files across ${rootsScanned} skill roots and ${lockfilesScanned} lockfiles in ${elapsedMs}ms.`);
    if (result.findings.length === 0) {
      console.log('OK: 0 suspicious skill supply-chain findings.');
    } else {
      for (const f of result.findings) {
        console.log(`[${f.severity}] ${f.rule} (${f.repo}/${f.file}): ${f.detail}`);
      }
    }
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
