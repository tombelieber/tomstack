import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ArchViolation } from "./types.mts";

const cliPath = "orphan-reaper/cli.sh";
const skillPath = "orphan-reaper/skills/cleanup/SKILL.md";
const packagePath = "orphan-reaper/package.json";
const pluginPath = "orphan-reaper/.claude-plugin/plugin.json";

export function checkOrphanReaperContract(root: string, violations: ArchViolation[]): void {
  function fail(file: string, message: string, fix: string): void {
    violations.push({ rule: "orphan-reaper-contract", file, message, fix });
  }

  function read(file: string): string | undefined {
    const path = join(root, file);
    if (statSync(path, { throwIfNoEntry: false })?.isFile()) {
      return readFileSync(path, "utf8");
    }
    fail(file, "Missing Orphan Reaper contract file.", `Restore ${file}.`);
  }

  function readVersion(file: string): string | undefined {
    const source = read(file);
    if (source === undefined) return;
    try {
      const version: unknown = JSON.parse(source)?.version;
      if (typeof version === "string" && version.trim()) return version;
      fail(file, "Missing or invalid version.", "Set the manifest version to match cli.sh.");
    } catch {
      fail(file, "Invalid JSON manifest.", "Fix the JSON and match the cli.sh version.");
    }
  }

  const cli = read(cliPath);
  const skill = read(skillPath);
  const cliVersion = cli?.match(/^VERSION="([^"\r\n]+)"[ \t]*\r?$/m)?.[1];
  const packageVersion = readVersion(packagePath);
  const pluginVersion = readVersion(pluginPath);

  if (cli !== undefined && !cliVersion) {
    fail(cliPath, "Missing VERSION assignment.", 'Declare the version as VERSION="...".');
  }
  if (skill !== undefined) {
    for (const token of ["scan", "kill", "patterns", "add", "version", "--json", "--quiet"]) {
      if (!new RegExp(`(?<![\\w-])${token}(?![\\w-])`).test(skill)) {
        fail(
          skillPath,
          `Missing documented CLI token "${token}".`,
          `Document ${token} in the cleanup skill.`,
        );
      }
    }
  }
  if (
    cliVersion &&
    packageVersion &&
    pluginVersion &&
    new Set([cliVersion, packageVersion, pluginVersion]).size > 1
  ) {
    fail(
      cliPath,
      `Version drift (cli.sh=${cliVersion}, package.json=${packageVersion}, plugin.json=${pluginVersion}).`,
      "Use the same version in cli.sh and both Orphan Reaper manifests.",
    );
  }
}
