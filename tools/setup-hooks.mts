import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
// npm pack invokes prepare even with --dry-run. Packing must leave Git config alone.
if (
  process.env.npm_command !== "pack" &&
  existsSync(join(root, ".git")) &&
  existsSync(join(root, ".githooks"))
) {
  try {
    execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: root, stdio: "ignore" });
  } catch {
    // The Git configuration may be read-only.
  }
}
