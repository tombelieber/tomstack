import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { planWorktree, slugifyBranch } from "../tools/worktree-new.mts";

const root = "/repo/tomstack";
const cli = fileURLToPath(new URL("../tools/worktree-new.mts", import.meta.url));

test("slugifyBranch normalizes branch names for directory names", () => {
  assert.equal(slugifyBranch(" feat/phase-1.fix "), "feat-phase-1.fix");
  assert.throws(() => slugifyBranch("   "), /Branch name is required/);
});

test("planWorktree creates a branch at the positional base and plans an offline-first npm ci", () => {
  const plan = planWorktree(["feat/phase-1", "origin/main"], root);
  assert.equal(plan.targetDir, "/repo/tomstack-feat-phase-1");
  assert.equal(plan.existing, false);
  assert.deepEqual(plan.gitArgs, ["worktree", "add", "-b", "feat/phase-1", plan.targetDir, "origin/main"]);
  assert.deepEqual(plan.npmArgs, ["ci", "--prefer-offline", "--no-audit", "--no-fund"]);
});

test("planWorktree attaches an existing branch in a custom directory", () => {
  const plan = planWorktree(["fix/bug", "--existing", "--dir", "../custom worktree"], root);
  assert.equal(plan.targetDir, "/repo/custom worktree");
  assert.equal(plan.existing, true);
  assert.deepEqual(plan.gitArgs, ["worktree", "add", plan.targetDir, "fix/bug"]);
});

test("planWorktree defaults to HEAD and supports --base", () => {
  assert.equal(planWorktree(["feat/default"], root).baseRef, "HEAD");
  const plan = planWorktree(["feat/from-tag", "--base", "v0.7.0"], root);
  assert.equal(plan.gitArgs.at(-1), "v0.7.0");
  assert.throws(() => planWorktree(["feat/from-tag", "--base", "--dry-run"], root), /Missing value for --base/);
});

test("planWorktree captures --dry-run, --json, and --no-install", () => {
  const plan = planWorktree(["feat/smoke", "--dry-run", "--json", "--no-install"], root);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.json, true);
  assert.equal(plan.skipInstall, true);
});

test("planWorktree rejects a missing or empty branch", () => {
  assert.throws(() => planWorktree([], root), /Branch name is required/);
  assert.throws(() => planWorktree([""], root), /Branch name is required/);
});

test("CLI prints a JSON dry run without creating a worktree or planning an install", (context) => {
  const temp = mkdtempSync(join(tmpdir(), "tomstack-worktree-test-"));
  context.after(() => rmdirSync(temp));
  const targetDir = join(temp, "custom worktree");
  const output = execFileSync(process.execPath, [
    cli, "feat/smoke", "--dir", targetDir, "--dry-run", "--json", "--no-install",
  ], {
    encoding: "utf8",
    env: { ...process.env, GIT_DIR: join(temp, "missing-git-dir") },
  });

  assert.deepEqual(JSON.parse(output), {
    dryRun: true,
    branch: "feat/smoke",
    baseRef: "HEAD",
    targetDir,
    gitCommand: `git worktree add -b feat/smoke '${targetDir}' HEAD`,
    installCommand: null,
  });
  assert.equal(existsSync(targetDir), false);
});
