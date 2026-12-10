import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { walkFiles } from "./files.mts";
import type { ArchViolation } from "./types.mts";

const workflows = ".github/workflows";
const hooks = [
  [".githooks/pre-commit", "check:fast"],
  [".githooks/pre-push", "check"],
] as const;

export function checkLocalCiPolicy(root: string, violations: ArchViolation[]): void {
  function fail(file: string, message: string, fix: string): void {
    violations.push({ rule: "local-ci-policy", file, message, fix });
  }

  const symlinks: string[] = [];
  const files = walkFiles(root, workflows, { onSymlink: (path) => symlinks.push(path) });
  for (const file of [...files, ...symlinks]) {
    if (file === workflows || /\.ya?ml$/i.test(file)) {
      fail(
        file,
        "Cloud GitHub Actions workflows are disallowed.",
        "Keep checks in the local Git hooks.",
      );
    }
  }
  if (lstatSync(join(root, "lefthook.yml"), { throwIfNoEntry: false })) {
    fail("lefthook.yml", "Lefthook configuration is disallowed.", "Use the hooks in .githooks.");
  }

  for (const [file, script] of hooks) {
    const path = join(root, file);
    const info = lstatSync(path, { throwIfNoEntry: false });
    const command = "npm run " + script;
    if (!info?.isFile()) {
      fail(
        file,
        "Required hook is missing or is not a regular file.",
        `Add an executable hook running "${command}".`,
      );
      continue;
    }
    if ((info.mode & 0o111) === 0) {
      fail(file, "Required hook is not executable.", `Run chmod +x ${file}.`);
    }
    const invocation = new RegExp(
      `^[ \\t]*npm[ \\t]+run[ \\t]+${script}(?:[ \\t]+#[^\\r\\n]*)?[ \\t]*\\r?$`,
      "m",
    );
    if (!invocation.test(readFileSync(path, "utf8"))) {
      fail(
        file,
        `Required hook does not run "${command}".`,
        `Invoke "${command}" inside the hook.`,
      );
    }
  }

  const pinPath = join(root, ".nvmrc");
  if (!lstatSync(pinPath, { throwIfNoEntry: false })?.isFile()) {
    fail(
      ".nvmrc",
      "Node version pin is missing or is not a regular file.",
      "Pin the Node major from package.json engines.node.",
    );
    return;
  }
  const pin = readFileSync(pinPath, "utf8").trim();
  let engine: unknown;
  try {
    engine = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))?.engines?.node;
  } catch {
    fail("package.json", "Cannot read engines.node.", "Restore a valid package.json.");
    return;
  }
  const pinnedMajor = pin.match(/^v?(\d+)(?:\.\d+){0,2}$/)?.[1];
  const engineMajor =
    typeof engine === "string"
      ? engine.trim().match(/^[<>=~^\s]*v?(\d+)(?=\.|\s|$)/)?.[1]
      : undefined;
  if (!pinnedMajor || pinnedMajor !== engineMajor) {
    fail(
      ".nvmrc",
      `Node pin "${pin}" must match the major in package.json engines.node ("${String(engine ?? "")}").`,
      "Align .nvmrc with the Node major declared in engines.node.",
    );
  }
}
