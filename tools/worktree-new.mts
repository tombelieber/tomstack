import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = fileURLToPath(new URL("../", import.meta.url));
const usage = "Usage: npm run worktree:new -- <branch> [base-ref] [--dir <path>] [--base <ref>] [--existing] [--dry-run] [--json] [--no-install]";

export interface WorktreePlan {
  branch: string;
  baseRef: string;
  targetDir: string;
  existing: boolean;
  dryRun: boolean;
  json: boolean;
  skipInstall: boolean;
  gitArgs: string[];
  npmArgs: string[];
}

export function slugifyBranch(branch: unknown): string {
  const cleaned = String(branch ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) throw new Error("Branch name is required.");
  return cleaned;
}

export function planWorktree(args: string[], root = defaultRoot): WorktreePlan {
  let branch: string | undefined;
  let baseRef: string | undefined;
  let customDir: string | undefined;
  let existing = false;
  let dryRun = false;
  let json = false;
  let skipInstall = false;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--dir" || arg === "--base") {
      const value = args[++index];
      if (!value || value.startsWith("-")) {
        throw new Error(`Missing value for ${arg}.\n${usage}`);
      }
      if (arg === "--dir") {
        customDir = value;
      } else {
        if (baseRef !== undefined) throw new Error(`Specify one base ref.\n${usage}`);
        baseRef = value;
      }
    } else if (arg === "--existing") existing = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--json") json = true;
    else if (arg === "--no-install") skipInstall = true;
    else if (!arg.startsWith("-") && branch === undefined) branch = arg;
    else if (arg && !arg.startsWith("-") && baseRef === undefined) baseRef = arg;
    else throw new Error(`Unexpected argument "${arg}".\n${usage}`);
  }

  if (branch === undefined) throw new Error(`Branch name is required.\n${usage}`);
  const slug = slugifyBranch(branch);
  baseRef ??= "HEAD";

  const repoDir = resolve(root);
  const repoPrefix = basename(repoDir).replace(/[^A-Za-z0-9_-]+/g, "-");
  const targetDir = customDir ? resolve(repoDir, customDir) : join(dirname(repoDir), `${repoPrefix}-${slug}`);
  const gitArgs = existing
    ? ["worktree", "add", targetDir, branch]
    : ["worktree", "add", "-b", branch, targetDir, baseRef];
  const npmArgs = ["ci", "--prefer-offline", "--no-audit", "--no-fund"];

  return { branch, baseRef, targetDir, existing, dryRun, json, skipInstall, gitArgs, npmArgs };
}

function shellQuote(value: string): string {
  return /^[A-Za-z0-9_./@-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

function main(args: string[]): void {
  const plan = planWorktree(args);
  if (existsSync(plan.targetDir)) {
    throw new Error(`Target worktree directory already exists: ${plan.targetDir}`);
  }

  if (!plan.dryRun) {
    const stdio = plan.json ? "pipe" : "inherit";
    execFileSync("git", plan.gitArgs, { cwd: defaultRoot, stdio });
    if (!plan.skipInstall) {
      execFileSync("npm", plan.npmArgs, { cwd: plan.targetDir, stdio });
    }
  }

  if (plan.json) {
    console.log(JSON.stringify({
      dryRun: plan.dryRun,
      branch: plan.branch,
      baseRef: plan.baseRef,
      targetDir: plan.targetDir,
      gitCommand: ["git", ...plan.gitArgs].map(shellQuote).join(" "),
      installCommand: plan.skipInstall ? null : ["npm", ...plan.npmArgs].join(" "),
    }));
  } else {
    console.log(`${plan.dryRun ? "[dry-run] " : ""}Worktree ready:`);
    console.log(`  DIR=${plan.targetDir}`);
    console.log(`  BRANCH=${plan.branch}`);
    console.log(`  NEXT=cd ${shellQuote(plan.targetDir)} && npm run check:fast`);
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
