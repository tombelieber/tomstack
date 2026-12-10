import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { walkFiles } from "./files.mts";
import type { ArchViolation } from "./types.mts";

const parsePython = [
  "import ast, json, sys",
  "errors = []",
  "for path in sys.argv[1:]:",
  "    try:",
  "        with open(path, 'rb') as source:",
  "            ast.parse(source.read(), filename=path)",
  "    except (OSError, SyntaxError, ValueError) as error:",
  "        errors.append([path, str(error)])",
  "print(json.dumps(errors))",
].join("\n");

export function checkScriptSyntax(root: string, violations: ArchViolation[]): void {
  function fail(file: string, message: string, fix: string): void {
    violations.push({ rule: "script-syntax", file, message, fix });
  }

  const skip = (path: string) => basename(path) === "node_modules";
  const shellFiles = ["scripts", "orphan-reaper"]
    .flatMap((dir) => walkFiles(root, dir, { skip }))
    .filter((file) => file.endsWith(".sh"));
  for (const file of shellFiles) {
    const result = spawnSync("bash", ["-n", "--", file], { cwd: root, encoding: "utf8" });
    if (result.status !== 0) {
      fail(
        file,
        result.error?.message ?? (result.stderr.trim() || "bash -n failed."),
        "Check Bash availability and fix the reported syntax error.",
      );
    }
  }

  const pythonFiles = ["skills", "legacy"]
    .flatMap((dir) => walkFiles(root, dir, { skip }))
    .filter((file) => file.endsWith(".py"));
  if (pythonFiles.length === 0) return;
  const result = spawnSync("python3", ["-B", "-c", parsePython, ...pythonFiles], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail(
      "skills/, legacy/",
      result.error?.message ?? (result.stderr.trim() || "Python AST check failed."),
      "Check python3 availability and resolve the reported error.",
    );
    return;
  }
  const errors: [file: string, message: string][] = JSON.parse(result.stdout);
  for (const [file, message] of errors) fail(file, message, "Fix the Python syntax error.");
}
