import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listPendingChangesets, parseReleaseArgs, planRelease } from "../scripts/local-release.mts";

const ready = { branch: "main", clean: true, pendingChangesets: ["new-skill.md"] };
const unready = { branch: "feature", clean: false, pendingChangesets: [] };
const fullCheck = [process.execPath, "tools/run-checks.mts"];
const pluginCheck = [process.execPath, "tools/check-plugin.mts"];
const push = ["git", "push", "origin", "main", "--follow-tags"];

test("parseReleaseArgs accepts check and ship with their supported flags", () => {
  assert.deepEqual(parseReleaseArgs(["check", "--json"]), {
    mode: "check",
    dryRun: false,
    push: false,
    json: true,
  });
  assert.deepEqual(parseReleaseArgs(["ship", "--dry-run", "--push", "--json"]), {
    mode: "ship",
    dryRun: true,
    push: true,
    json: true,
  });
  for (const args of [
    [],
    ["publish"],
    ["ship", "main"],
    ["check", "--dry-run"],
    ["check", "--push"],
  ]) {
    assert.throws(() => parseReleaseArgs(args), /Usage/);
  }
  assert.throws(() => parseReleaseArgs(["ship", "--unknown"]), /unknown/i);
});

test("listPendingChangesets lists only Changesets markdown files in sorted order", (t) => {
  const root = mkdtempSync(join(tmpdir(), "tomstack-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(listPendingChangesets(root), []);

  const changesets = join(root, ".changeset");
  mkdirSync(changesets);
  mkdirSync(join(changesets, "nested.md"));
  for (const file of [
    "README.md",
    "config.json",
    "z-last.md",
    "a-first.md",
    ".hidden.md",
    "nested.md/child.md",
  ]) {
    writeFileSync(join(changesets, file), "");
  }
  assert.deepEqual(listPendingChangesets(root), ["a-first.md", "z-last.md"]);
});

test("check plans only read-only checks even if a release is not ready", () => {
  const plan = planRelease(parseReleaseArgs(["check"]), unready);
  assert.deepEqual(plan.checks.map(({ argv }) => argv), [
    fullCheck,
    [...pluginCheck, "--allow-missing"],
    [process.execPath, "scripts/sync-plugin-version.mjs", "--check"],
  ]);
  assert.deepEqual(plan.steps, []);
});

test("dry-run previews the real release steps without requiring release readiness", () => {
  const preview = planRelease(parseReleaseArgs(["ship", "--dry-run", "--push"]), unready);
  const localShip = planRelease(parseReleaseArgs(["ship"]), ready);
  const remoteShip = planRelease(parseReleaseArgs(["ship", "--push"]), ready);
  assert.deepEqual(preview.checks.map(({ argv }) => argv), [
    fullCheck,
    [...pluginCheck, "--allow-missing"],
  ]);
  assert.deepEqual(localShip.checks.map(({ argv }) => argv), [fullCheck, pluginCheck]);
  assert.deepEqual(preview.steps, remoteShip.steps);
  assert.deepEqual(remoteShip.steps.map(({ argv }) => argv), [
    ["npm", "run", "version"],
    fullCheck,
    [
      "git", "add", "-A", "--",
      "package.json", "package-lock.json", ".claude-plugin/plugin.json", "CHANGELOG.md", ".changeset",
    ],
    ["git", "commit", "-m", "chore: version skills"],
    ["npx", "changeset", "tag"],
    push,
  ]);
  assert.deepEqual(localShip.steps, remoteShip.steps.slice(0, -1));
});

test("ship rejects a dirty tree, a branch other than main, and no pending changesets", () => {
  const options = parseReleaseArgs(["ship"]);
  assert.throws(() => planRelease(options, { ...ready, clean: false }), /clean working tree/);
  assert.throws(() => planRelease(options, { ...ready, branch: "feature" }), /main branch/);
  assert.throws(() => planRelease(options, { ...ready, pendingChangesets: [] }), /pending changeset/);
});

test("pack dry-run preserves Git config while explicit prepare installs the hooks", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "tomstack-pack-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cwd = join(temp, "checkout");
  mkdirSync(join(cwd, ".githooks"), { recursive: true });
  mkdirSync(join(cwd, "tools"));
  copyFileSync(
    new URL("../tools/setup-hooks.mts", import.meta.url),
    join(cwd, "tools", "setup-hooks.mts"),
  );
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({
      name: "tomstack-hook-fixture",
      version: "1.0.0",
      scripts: { prepare: "node tools/setup-hooks.mts" },
    }),
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    npm_config_cache: join(temp, "npm-cache"),
    npm_config_ignore_scripts: "false",
  };
  const gitVariables = execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" });
  for (const name of gitVariables.trim().split("\n")) delete env[name];
  execFileSync("git", ["init", "--quiet"], { cwd, env });
  const config = join(cwd, ".git", "config");
  const initialConfig = readFileSync(config, "utf8");

  execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd, env });
  assert.equal(readFileSync(config, "utf8"), initialConfig);

  execFileSync("npm", ["run", "prepare"], { cwd, env });
  const installed = execFileSync("git", ["config", "--local", "--get", "core.hooksPath"], {
    cwd,
    env,
    encoding: "utf8",
  });
  assert.equal(installed.trim(), ".githooks");
});
