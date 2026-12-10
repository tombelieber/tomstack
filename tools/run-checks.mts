import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

interface Task {
  name: string;
  command: string;
  args: string[];
}

interface TaskResult {
  name: string;
  durationMs: number;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout?: string;
  stderr?: string;
}

interface RunResult {
  passed: boolean;
  durationMs: number;
  tasks: TaskResult[];
}

interface Stage {
  tasks: readonly Task[];
  failFast?: boolean;
}

export const staticTasks: readonly Task[] = [
  { name: "check:arch", command: process.execPath, args: ["tools/arch-lint.mts"] },
  { name: "lint", command: "./node_modules/.bin/biome", args: ["check", "."] },
];
export const typecheckTask: Task = {
  name: "typecheck",
  command: "./node_modules/.bin/tsc",
  args: ["-p", "tsconfig.json", "--noEmit"],
};
export const testTasks = {
  "test:harness": { command: process.execPath, args: ["--test", "test/*.test.mts"] },
  "test:impact-aware-qa": {
    command: process.execPath,
    args: ["--test", "skills/engineering/impact-aware-qa/tests/receipt-v2.test.mjs"],
  },
  "test:claude-clean-reborn": {
    command: "python3",
    args: [
      "-B",
      "-m",
      "unittest",
      "discover",
      "-s",
      "skills/productivity/claude-clean-reborn/tests",
      "-v",
    ],
  },
  "test:product-demo-studio": {
    command: "python3",
    args: [
      "-B",
      "-m",
      "unittest",
      "discover",
      "-s",
      "skills/productivity/product-demo-studio/tests",
      "-v",
    ],
  },
  "test:orphan-reaper": { command: "bash", args: ["orphan-reaper/test/skill-sync.sh"] },
  "test:auto-pilot": {
    command: process.execPath,
    args: ["--test", "legacy/auto-pilot/tests/receipt-validator.test.mjs"],
  },
} satisfies Record<string, Omit<Task, "name">>;
export type TestScript = keyof typeof testTasks;
export const allTestScripts = Object.keys(testTasks) as TestScript[];

export function tasksForTests(scripts: readonly TestScript[]): Task[] {
  return scripts.map((name) => ({ name, ...testTasks[name] }));
}

function startTask(root: string, task: Task) {
  const start = performance.now();
  const child = spawn(task.command, task.args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  const result = new Promise<TaskResult>((resolve) => {
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.once("error", (error) => {
      stderr += error.message + "\n";
    });
    child.once("close", (exitCode, signal) => {
      const timing = {
        name: task.name,
        durationMs: Math.round(performance.now() - start),
        exitCode,
        signal,
      };
      resolve(exitCode === 0 ? timing : { ...timing, stdout, stderr });
    });
  });
  return { child, result };
}

export async function runStages(root: string, stages: Stage[]): Promise<RunResult> {
  const start = performance.now();
  const tasks: TaskResult[] = [];
  let passed = true;
  for (const stage of stages) {
    const running = stage.tasks.map((task) => startTask(root, task));
    const results = await Promise.all(
      running.map(async ({ child, result }) => {
        const completed = await result;
        if (stage.failFast && completed.exitCode !== 0) {
          for (const peer of running) {
            if (
              peer.child !== child &&
              peer.child.exitCode === null &&
              peer.child.signalCode === null
            )
              peer.child.kill();
          }
        }
        return completed;
      }),
    );
    tasks.push(...results);
    if (results.some((result) => result.exitCode !== 0)) {
      passed = false;
      break;
    }
  }
  return { passed, durationMs: Math.round(performance.now() - start), tasks };
}

export function printRun(result: RunResult): void {
  for (const task of result.tasks) {
    const status = task.exitCode === 0 ? "PASS" : "FAIL";
    const signal = task.signal ? " (" + task.signal + ")" : "";
    console.log(status + " " + task.name + " (" + task.durationMs + " ms)" + signal);
    if (task.stdout) console.error(task.stdout.trimEnd());
    if (task.stderr) console.error(task.stderr.trimEnd());
  }
  console.log("Total " + (result.durationMs / 1000).toFixed(3) + " s");
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { "tests-only": { type: "boolean" }, json: { type: "boolean" } },
  });
  const root = fileURLToPath(new URL("../", import.meta.url));
  const tests = tasksForTests(allTestScripts);
  const packTask: Task = {
    name: "pack:dry",
    command: "npm",
    args: ["pack", "--dry-run", "--json"],
  };
  const stages = values["tests-only"]
    ? [{ tasks: tests }]
    : [{ tasks: staticTasks, failFast: true }, { tasks: [typecheckTask, ...tests, packTask] }];
  const result = await runStages(root, stages);
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else printRun(result);
  process.exitCode = Number(!result.passed);
}
