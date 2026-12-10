import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  allTestScripts,
  printRun,
  runStages,
  staticTasks,
  tasksForTests,
  type TestScript,
  typecheckTask,
} from "./run-checks.mts";

const defaultRoot = fileURLToPath(new URL("../", import.meta.url));
const suitePaths = [
  ["impact-aware-qa", "test:impact-aware-qa", ["skills/engineering/impact-aware-qa/"]],
  ["claude-clean-reborn", "test:claude-clean-reborn", ["skills/productivity/claude-clean-reborn/"]],
  ["product-demo-studio", "test:product-demo-studio", ["skills/productivity/product-demo-studio/"]],
  ["orphan-reaper", "test:orphan-reaper", ["orphan-reaper/", "skills/productivity/cleanup/"]],
  ["auto-pilot", "test:auto-pilot", ["legacy/auto-pilot/"]],
] as const;
const sharedHarness = new Set(["package.json", "tools/arch-lint.mts", "tools/run-checks.mts"]);
const harnessConfig = new Set(["tsconfig.json", "biome.json", ".nvmrc"]);
const packScripts = new Set(["scripts/check-repo.mjs", "scripts/sync-plugin-version.mjs"]);
const docNames = new Set(["README.md", "AGENTS.md", "CONTRIBUTING.md", "CHANGELOG.md"]);

export interface VerificationPlan {
  changedFiles: string[];
  scopes: string[];
  runTypecheck: boolean;
  runAllTests: boolean;
  testScripts: TestScript[];
  requiredGates: string[];
}

export function detectChangedFiles(root = defaultRoot, baseRef: string | null = null): string[] {
  const git = (args: string[]) =>
    execFileSync("git", ["--no-optional-locks", ...args], { cwd: root, encoding: "utf8" });
  const list = (args: string[]) => git(args).split("\0").filter(Boolean);
  const diffArgs = ["--name-only", "--no-renames", "-z"];
  const unique = (files: string[]) => [...new Set(files)].sort();
  if (baseRef !== null) {
    const commit = git(["rev-parse", "--verify", "--end-of-options", baseRef + "^{commit}"]).trim();
    return unique(list(["diff", ...diffArgs, commit + "...HEAD", "--"]));
  }

  const changed = unique([
    ...list(["diff", ...diffArgs, "--"]),
    ...list(["diff", ...diffArgs, "--cached", "--"]),
    ...list(["ls-files", "-z", "--others", "--exclude-standard"]),
  ]);
  if (changed.length) return changed;
  return unique(
    list(["diff-tree", ...diffArgs, "--root", "-m", "--no-commit-id", "-r", "HEAD", "--"]),
  );
}

export function planVerification(changedFiles: string[]): VerificationPlan {
  const scopes = new Set<string>();
  const tests = new Set<TestScript>();
  const requiredGates = new Set<string>();
  let runTypecheck = false;
  let runAllTests = false;
  for (const raw of changedFiles) {
    const file = raw.replaceAll("\\", "/");
    for (const [scope, script, prefixes] of suitePaths) {
      if (prefixes.some((prefix) => file.startsWith(prefix))) {
        scopes.add(scope);
        tests.add(script);
      }
    }

    if (
      file.startsWith("tools/") ||
      file.startsWith("test/") ||
      file.startsWith(".githooks/") ||
      harnessConfig.has(file) ||
      sharedHarness.has(file)
    ) {
      scopes.add("harness");
      tests.add("test:harness");
      runTypecheck = true;
      if (sharedHarness.has(file)) runAllTests = true;
    }
    if (file.startsWith("scripts/")) {
      scopes.add("scripts");
      tests.add("test:harness");
      if (file.endsWith(".mts")) runTypecheck = true;
      if (packScripts.has(file)) requiredGates.add("npm run pack:dry");
      if (file === "scripts/local-release.mts") requiredGates.add("npm run ship -- --dry-run");
    }
    if (
      file.startsWith(".claude-plugin/") ||
      file.startsWith(".agents/") ||
      /^skills\/.+\/(?:SKILL\.md|agents\/openai\.yaml)$/.test(file)
    ) {
      scopes.add("plugin");
      requiredGates.add("npm run check:plugin");
      requiredGates.add("npm run pack:dry");
    }
    if (file.startsWith("docs/") || file.startsWith(".changeset/") || docNames.has(file)) {
      scopes.add("docs");
    }
  }

  return {
    changedFiles,
    scopes: [...scopes].sort(),
    runTypecheck,
    runAllTests,
    testScripts: (runAllTests ? [...allTestScripts] : [...tests]).sort(),
    requiredGates: [...requiredGates].sort(),
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { plan: { type: "boolean" }, json: { type: "boolean" }, base: { type: "string" } },
  });
  const plan = planVerification(detectChangedFiles(defaultRoot, values.base));
  if (!values.json) {
    console.log(
      "Changed files (" + plan.changedFiles.length + "): " + plan.changedFiles.join(", "),
    );
    console.log("Scopes: " + (plan.scopes.join(", ") || "(none)"));
    console.log("Static checks: check:fast" + (plan.runTypecheck ? ", typecheck" : ""));
    console.log("Test suites: " + (plan.testScripts.join(", ") || "(none)"));
    if (plan.requiredGates.length)
      console.log("Required follow-up gates: " + plan.requiredGates.join(", "));
  }
  if (values.plan) {
    if (values.json) console.log(JSON.stringify(plan, null, 2));
  } else {
    const tasks = tasksForTests(plan.testScripts);
    if (plan.runTypecheck) tasks.unshift(typecheckTask);
    const result = await runStages(defaultRoot, [
      { tasks: staticTasks, failFast: true },
      { tasks },
    ]);
    if (values.json) console.log(JSON.stringify({ plan, result }, null, 2));
    else printRun(result);
    process.exitCode = Number(!result.passed);
  }
}
