import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const usage = "Usage: local-release.mts check [--json] | ship [--dry-run] [--push] [--json]";

export interface ReleaseArgs {
  mode: "check" | "ship";
  dryRun: boolean;
  push: boolean;
  json: boolean;
}

interface ReleaseState {
  branch: string;
  clean: boolean;
  pendingChangesets: string[];
}

interface Command {
  argv: readonly [string, ...string[]];
  label?: string;
}

const fullCheck: Command = { argv: [process.execPath, "tools/run-checks.mts"] };
const pluginCheck: Command = { argv: [process.execPath, "tools/check-plugin.mts"] };
const releasePaths = [
  "package.json",
  "package-lock.json",
  ".claude-plugin/plugin.json",
  "CHANGELOG.md",
  ".changeset",
];
const commit: Command = { argv: ["git", "commit", "-m", "chore: version skills"] };
const tag: Command = { argv: ["npx", "changeset", "tag"] };
const push: Command = { argv: ["git", "push", "origin", "main", "--follow-tags"] };
const localRelease: Command[] = [
  { argv: ["npm", "run", "version"] },
  { ...fullCheck, label: "npm run check" },
  { argv: ["git", "add", "-A", "--", ...releasePaths] },
  commit,
  tag,
];

export function parseReleaseArgs(args: readonly string[]): ReleaseArgs {
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      push: { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  const [mode] = positionals;
  const dryRun = values["dry-run"] ?? false;
  const push = values.push ?? false;
  if (
    positionals.length !== 1 ||
    (mode !== "check" && mode !== "ship") ||
    (mode === "check" && (dryRun || push))
  ) {
    throw new Error(usage);
  }
  return { mode, dryRun, push, json: values.json ?? false };
}

export function listPendingChangesets(repoRoot = root): string[] {
  const directory = join(repoRoot, ".changeset");
  if (!statSync(directory, { throwIfNoEntry: false })) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) =>
      entry.isFile() && entry.name.endsWith(".md") &&
      !entry.name.startsWith(".") && !/^readme\.md$/i.test(entry.name)
    )
    .map(({ name }) => name)
    .sort();
}

export function planRelease(options: ReleaseArgs, state: ReleaseState) {
  const allowMissing = options.mode === "check" || options.dryRun;
  const checks: Command[] = [
    fullCheck,
    allowMissing ? { argv: [...pluginCheck.argv, "--allow-missing"] } : pluginCheck,
  ];
  if (options.mode === "check") {
    checks.push({ argv: [process.execPath, "scripts/sync-plugin-version.mjs", "--check"] });
    return { checks, steps: [] };
  }
  if (!options.dryRun) {
    if (!state.clean) throw new Error("Ship requires a clean working tree.");
    if (state.branch !== "main") throw new Error("Ship requires the main branch.");
    if (!state.pendingChangesets.length) {
      throw new Error("Ship requires at least one pending changeset.");
    }
  }
  return { checks, steps: options.push ? [...localRelease, push] : [...localRelease] };
}

function git(...args: string[]): string {
  return execFileSync("git", ["--no-optional-locks", ...args], { cwd: root, encoding: "utf8" });
}

function readState(): ReleaseState {
  return {
    branch: git("branch", "--show-current").trim() || "(detached HEAD)",
    clean: !git("status", "--porcelain", "--untracked-files=all"),
    pendingChangesets: listPendingChangesets(),
  };
}

function display({ argv: [command, ...args], label }: Command): string {
  if (label) return label;
  return [command === process.execPath ? "node" : command, ...args]
    .map((arg) => /\s/.test(arg) ? JSON.stringify(arg) : arg)
    .join(" ");
}

function run({ argv: [command, ...args] }: Command, json: boolean): void {
  execFileSync(command, args, { cwd: root, stdio: json ? ["inherit", 2, 2] : "inherit" });
}

function verifyReleaseTag(): void {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const ref = "refs/tags/v" + version;
  git("rev-parse", "--verify", ref + "^{tag}");
  if (git("rev-parse", "--verify", ref + "^{commit}") !== git("rev-parse", "HEAD")) {
    throw new Error(`Release tag v${version} must point to the version commit.`);
  }
}

function main(options: ReleaseArgs): void {
  const shipping = options.mode === "ship" && !options.dryRun;
  const revision = shipping ? git("rev-parse", "HEAD") : undefined;
  const state = readState();
  const { checks, steps } = planRelease(options, state);
  for (const command of checks) run(command, options.json);

  if (shipping) {
    const current = readState();
    if (git("rev-parse", "HEAD") !== revision || current.branch !== state.branch || !current.clean) {
      throw new Error("The checkout changed during qualification. Run ship again from clean main.");
    }
    for (const command of steps) {
      if (command === commit) {
        if (
          git("rev-parse", "HEAD") !== revision ||
          git("branch", "--show-current").trim() !== "main"
        ) {
          throw new Error("The checkout changed during versioning. Review the generated release files.");
        }
        const staged = git("diff", "--cached", "--name-only", "--no-renames", "-z")
          .split("\0")
          .filter(Boolean);
        if (staged.some((file) => !releasePaths.includes(file) && !file.startsWith(".changeset/"))) {
          throw new Error("The index contains changes outside the release paths.");
        }
      }
      run(command, options.json);
      if (command === tag) verifyReleaseTag();
    }
  }

  const report = {
    ...options,
    ...(shipping ? readState() : state),
    checks: checks.map(display),
    steps: steps.map(display),
  };
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const status = shipping
      ? "Release complete"
      : options.dryRun ? "Release dry-run" : "Local checks passed";
    console.log(`${status} on ${report.branch} (${report.clean ? "clean" : "dirty"} worktree).`);
    console.log("Pending changesets: " + (report.pendingChangesets.join(", ") || "(none)"));
    if (options.dryRun) for (const step of report.steps) console.log("  " + step);
  }
}

if (import.meta.main) {
  try {
    main(parseReleaseArgs(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
