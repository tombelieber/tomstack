import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ArchViolation } from "./types.mts";

const configPath = "tools/size-ratchet.json";
const codeExtensions = /\.(?:mjs|mts|ts|tsx|js|py|sh)$/;

export function checkSizeRatchet(root: string, files: string[], violations: ArchViolation[]): void {
  function fail(file: string, message: string, fix: string): void {
    violations.push({ rule: "size-ratchet", file, message, fix });
  }

  let maxLines: number;
  let baselines: Record<string, unknown>;
  try {
    const config = JSON.parse(readFileSync(join(root, configPath), "utf8"));
    maxLines = config.maxLines;
    baselines = config.legacyBaselines;
    if (
      !Number.isInteger(maxLines) ||
      maxLines < 1 ||
      !baselines ||
      typeof baselines !== "object" ||
      Array.isArray(baselines)
    ) {
      throw new Error("Expected a positive maxLines and a legacyBaselines object.");
    }
  } catch (error) {
    fail(
      configPath,
      `Cannot load size ratchet: ${error}`,
      "Restore the size ratchet configuration.",
    );
    return;
  }

  const lineCounts = new Map<string, number>();
  for (const file of files) {
    if (!codeExtensions.test(file) || file.startsWith("test/") || file.includes("/tests/"))
      continue;
    const content = readFileSync(join(root, file), "utf8");
    const lines = content ? content.split("\n").length - Number(content.endsWith("\n")) : 0;
    lineCounts.set(file, lines);

    const baseline = Object.hasOwn(baselines, file) ? baselines[file] : undefined;
    if (typeof baseline === "number" && Number.isInteger(baseline) && baseline > 0) {
      if (lines > baseline) {
        fail(
          file,
          `Legacy module grew to ${lines} lines (baseline ${baseline}).`,
          "Extract logic into a smaller module.",
        );
      }
    } else if (lines > maxLines) {
      fail(
        file,
        `Module has ${lines} lines (maximum ${maxLines}).`,
        "Split the module along responsibility boundaries.",
      );
    }
  }

  for (const [file, baseline] of Object.entries(baselines)) {
    const lines = lineCounts.get(file);
    if (
      lines === undefined ||
      (typeof baseline === "number" && lines <= maxLines && lines <= baseline)
    ) {
      fail(configPath, `Stale baseline for "${file}".`, `Remove the baseline for ${file}.`);
    } else if (typeof baseline !== "number" || !Number.isInteger(baseline) || baseline < 1) {
      fail(
        configPath,
        `Invalid baseline for "${file}".`,
        "Use a positive integer for the legacy line count.",
      );
    }
  }
}
