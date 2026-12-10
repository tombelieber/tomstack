import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

if (import.meta.main) {
  const { values } = parseArgs({ options: { "allow-missing": { type: "boolean" } } });
  const root = fileURLToPath(new URL("../", import.meta.url));
  const result = spawnSync("claude", ["plugin", "validate", ".", "--strict"], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.error && "code" in result.error && result.error.code === "ENOENT") {
    console.error(
      values["allow-missing"]
        ? "Claude CLI is missing from PATH. Skipping plugin validation because --allow-missing was passed."
        : "Claude CLI is missing from PATH. Install Claude Code to run strict plugin validation.",
    );
    process.exitCode = values["allow-missing"] ? 0 : 1;
  } else {
    if (result.error) console.error(result.error.message);
    process.exitCode = result.status ?? 1;
  }
}
