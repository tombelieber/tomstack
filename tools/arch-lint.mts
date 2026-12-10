import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkRepoContract } from "../scripts/check-repo.mjs";
import { checkDocFreshness } from "./lint/doc-freshness.mts";
import { walkFiles } from "./lint/files.mts";
import { checkLocalCiPolicy } from "./lint/local-ci-policy.mts";
import { checkOrphanReaperContract } from "./lint/orphan-reaper-contract.mts";
import { checkScriptSyntax } from "./lint/script-syntax.mts";
import { checkSizeRatchet } from "./lint/size-ratchet.mts";
import { checkStaticImports } from "./lint/static-imports.mts";
import type { ArchViolation } from "./lint/types.mts";

const defaultRoot = fileURLToPath(new URL("../", import.meta.url));
const starter = "skills/productivity/product-demo-studio/assets/starter";

export interface LintArchitectureOptions {
  runDocFreshness?: boolean;
  runSizeRatchet?: boolean;
  runScriptSyntax?: boolean;
  runLocalCiPolicy?: boolean;
}

export interface LintArchitectureResult {
  filesChecked: number;
  promotedCount: number;
  totalCount: number;
  violations: ArchViolation[];
}

export function lintArchitecture(
  root = defaultRoot,
  {
    runDocFreshness = true,
    runSizeRatchet = true,
    runScriptSyntax = true,
    runLocalCiPolicy = true,
  }: LintArchitectureOptions = {},
): LintArchitectureResult {
  const violations: ArchViolation[] = [];
  let promotedCount = 0;
  let totalCount = 0;
  const reportSkillContract = (message: string): void => {
    violations.push({
      rule: "skill-contract",
      file: "scripts/check-repo.mjs",
      message,
      fix: "Resolve the published skill contract mismatch reported by scripts/check-repo.mjs.",
    });
  };
  try {
    const contract = checkRepoContract(root);
    ({ promotedCount, totalCount } = contract);
    for (const error of contract.errors) reportSkillContract(error);
  } catch (error) {
    reportSkillContract(error instanceof Error ? error.message : String(error));
  }

  checkOrphanReaperContract(root, violations);
  const skip = (path: string) => ["node_modules", ".tmp"].includes(basename(path));
  const onSymlink = (path: string): void => {
    violations.push({
      rule: "no-symlink-snapshot",
      file: path,
      message: "Distribution snapshots must contain real files and directories.",
      fix: "Replace the symlink with a real file or directory.",
    });
  };
  const isSource = (path: string) =>
    !path.split("/").some((part) => part === "node_modules" || part === ".tmp");
  const skills = walkFiles(root, "skills", { onSymlink }).filter(isSource);
  const orphanReaper = walkFiles(root, "orphan-reaper", { onSymlink }).filter(isSource);
  for (const dir of [".claude-plugin", ".agents"]) walkFiles(root, dir, { onSymlink });

  const tools = walkFiles(root, "tools", { skip });
  const scripts = walkFiles(root, "scripts", { skip });
  const modules = [...tools, ...scripts, ...walkFiles(root, "test", { skip }), ...skills].filter(
    (file) => /\.(?:js|mjs|mts)$/.test(file) && !file.startsWith(starter + "/"),
  );
  checkStaticImports(root, modules, violations);

  if (runDocFreshness) checkDocFreshness(root, violations);
  if (runSizeRatchet) {
    checkSizeRatchet(
      root,
      [...tools, ...scripts, ...skills, ...orphanReaper, ...walkFiles(root, "legacy", { skip })],
      violations,
    );
  }
  if (runScriptSyntax) checkScriptSyntax(root, violations);
  if (runLocalCiPolicy) checkLocalCiPolicy(root, violations);
  return { filesChecked: modules.length, promotedCount, totalCount, violations };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { json: { type: "boolean" } } });
  const result = lintArchitecture();
  if (values.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.violations.length) {
    for (const { rule, file, message, fix } of result.violations) {
      console.error("[" + rule + "] " + file + ": " + message + " " + fix);
    }
    console.error("Architecture lint failed (" + result.violations.length + " violations).");
  } else {
    console.log(
      "Architecture lint passed (" +
        result.promotedCount +
        " promoted skills, " +
        result.filesChecked +
        " JS/TS modules).",
    );
  }
  process.exitCode = Number(result.violations.length > 0);
}
