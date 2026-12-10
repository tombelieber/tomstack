import assert from "node:assert/strict";
import { test } from "node:test";
import { planVerification } from "../tools/verify-affected.mts";

const testScripts = [
  "test:auto-pilot",
  "test:claude-clean-reborn",
  "test:harness",
  "test:impact-aware-qa",
  "test:orphan-reaper",
  "test:product-demo-studio",
];
const pluginGates = ["npm run check:plugin", "npm run pack:dry"];

test("documentation changes only need the static gate", () => {
  const files = [
    "README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "CHANGELOG.md",
    "docs/deep/example.md",
    ".changeset/example.md",
  ];
  assert.deepEqual(planVerification(files), {
    changedFiles: files,
    scopes: ["docs"],
    runTypecheck: false,
    runAllTests: false,
    testScripts: [],
    requiredGates: [],
  });
});

for (const [path, scope] of [
  ["skills/engineering/impact-aware-qa/scripts/validate-receipt.mjs", "impact-aware-qa"],
  ["skills/productivity/claude-clean-reborn/tests/test_audit.py", "claude-clean-reborn"],
  ["skills/productivity/product-demo-studio/assets/starter/render.mjs", "product-demo-studio"],
  ["orphan-reaper/cli.sh", "orphan-reaper"],
  ["skills/productivity/cleanup/references/usage.md", "orphan-reaper"],
  ["legacy/auto-pilot/scripts/history.mjs", "auto-pilot"],
]) {
  test(path + " selects only its suite", () => {
    assert.deepEqual(planVerification([path]), {
      changedFiles: [path],
      scopes: [scope],
      runTypecheck: false,
      runAllTests: false,
      testScripts: ["test:" + scope],
      requiredGates: [],
    });
  });
}

test("harness files and root tooling config run harness tests and typecheck", () => {
  for (const path of [
    "tools/lint/doc-freshness.mts",
    "test/arch-lint.test.mts",
    ".githooks/pre-commit",
    "tsconfig.json",
    "biome.json",
    ".nvmrc",
  ]) {
    const plan = planVerification([path]);
    assert.deepEqual(plan.scopes, ["harness"]);
    assert.equal(plan.runTypecheck, true);
    assert.equal(plan.runAllTests, false);
    assert.deepEqual(plan.testScripts, ["test:harness"]);
    assert.deepEqual(plan.requiredGates, []);
  }
});

test("shared entry points and package.json run all six suites", () => {
  for (const path of ["package.json", "tools/arch-lint.mts", "tools/run-checks.mts"]) {
    const plan = planVerification([path]);
    assert.deepEqual(plan.scopes, ["harness"]);
    assert.equal(plan.runTypecheck, true);
    assert.equal(plan.runAllTests, true);
    assert.deepEqual(plan.testScripts, testScripts);
  }
});

test("script edits select harness tests, with independent typecheck and packaging rules", () => {
  for (const path of [
    "scripts/check-repo.mjs",
    "scripts/sync-plugin-version.mjs",
    "scripts/example.mts",
    "scripts/link-skills.sh",
  ]) {
    const plan = planVerification([path]);
    assert.deepEqual(plan.scopes, ["scripts"]);
    assert.deepEqual(plan.testScripts, ["test:harness"]);
    assert.equal(plan.runTypecheck, path.endsWith(".mts"));
    assert.deepEqual(
      plan.requiredGates,
      ["scripts/check-repo.mjs", "scripts/sync-plugin-version.mjs"].includes(path)
        ? ["npm run pack:dry"]
        : [],
    );
  }
});

test("release entry point changes require the release dry-run gate", () => {
  const path = "scripts/local-release.mts";
  assert.deepEqual(planVerification([path]), {
    changedFiles: [path],
    scopes: ["scripts"],
    runTypecheck: true,
    runAllTests: false,
    testScripts: ["test:harness"],
    requiredGates: ["npm run ship -- --dry-run"],
  });
});

test("plugin metadata requires strict validation and packaging, in addition to any selected suite", () => {
  for (const path of [
    ".claude-plugin/plugin.json",
    ".agents/plugins/marketplace.json",
    "skills/misc/sample/SKILL.md",
    "skills/misc/sample/agents/openai.yaml",
  ]) {
    const plan = planVerification([path]);
    assert.deepEqual(plan.scopes, ["plugin"]);
    assert.deepEqual(plan.requiredGates, pluginGates);
    assert.deepEqual(plan.testScripts, []);
  }
  const mixed = planVerification([
    ".claude-plugin/plugin.json",
    "scripts/check-repo.mjs",
    "skills/productivity/cleanup/SKILL.md",
    "skills/productivity/cleanup/agents/openai.yaml",
    "orphan-reaper/cli.sh",
    "README.md",
  ]);
  assert.deepEqual(mixed.scopes, ["docs", "orphan-reaper", "plugin", "scripts"]);
  assert.deepEqual(mixed.testScripts, ["test:harness", "test:orphan-reaper"]);
  assert.deepEqual(mixed.requiredGates, pluginGates);
});
