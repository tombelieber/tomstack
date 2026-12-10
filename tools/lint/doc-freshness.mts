import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { walkFiles } from "./files.mts";
import type { ArchViolation } from "./types.mts";

const rootDocs = ["AGENTS.md", "README.md", "CONTRIBUTING.md"];
const inlineLink = /\]\(\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))+))(?=\s|\))/g;
const referenceLink = /^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^<>\n]*)>|(\S+))/gm;
const codeSpan = /(`+)([^`\n]+)\1(?!`)/g;
const repoPrefix =
  /^(?:skills|docs|scripts|tools|test|legacy|orphan-reaper|\.agents|\.claude|\.claude-plugin|\.githooks|\.changeset)\//;
const plainPath =
  /(?:^|[\s("'=])((?:skills|docs|scripts|tools|test|legacy|orphan-reaper|\.agents|\.claude|\.claude-plugin|\.githooks|\.changeset)\/[^\s)"'|]+)/g;

function blank(source: string): string {
  return source.replace(/[^\n]/g, " ");
}

function markdownProse(content: string): string {
  let fence: string | undefined;
  return content
    .replace(/<!--[\s\S]*?-->/g, blank)
    .split("\n")
    .map((line) => {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (fence !== undefined) {
        if (marker?.[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
        return blank(line);
      }
      if (marker) {
        fence = marker[1];
        return blank(line);
      }
      return line;
    })
    .join("\n");
}

function isFileOrDirectory(path: string): boolean {
  const info = statSync(path, { throwIfNoEntry: false });
  return Boolean(info?.isFile() || info?.isDirectory());
}

export function checkDocFreshness(root: string, violations: ArchViolation[]): void {
  const docs = [
    ...rootDocs.filter((file) => statSync(join(root, file), { throwIfNoEntry: false })?.isFile()),
    ...walkFiles(root, "docs", { skip: (path) => path === "docs/plans" }).filter((file) =>
      file.endsWith(".md"),
    ),
  ];
  const bucketReadmes = walkFiles(root, "skills", {
    skip: (path) => path.split("/").length > 3,
  }).filter((file) => /^skills\/[^/]+\/README\.md$/.test(file));

  let scripts: Record<string, string>;
  try {
    scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
  } catch (error) {
    violations.push({
      rule: "doc-freshness",
      file: "package.json",
      message: "Cannot load npm scripts for the documentation check: " + error,
      fix: "Restore a valid root package.json.",
    });
    return;
  }

  for (const file of [...docs, ...bucketReadmes]) {
    const content = markdownProse(readFileSync(join(root, file), "utf8"));
    function fail(index: number, message: string, fix: string): void {
      const line = content.slice(0, index).split("\n").length;
      violations.push({ rule: "doc-freshness", file: file + ":" + line, message, fix });
    }

    const prose = content.replace(codeSpan, blank);
    for (const pattern of [inlineLink, referenceLink]) {
      for (const match of prose.matchAll(pattern)) {
        const target = (match[1] ?? match[2]).replace(/\\([\\()[\]<>])/g, "$1");
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
        const path = target.split(/[?#]/, 1)[0];
        if (!path) continue;
        let decoded: string;
        try {
          decoded = decodeURIComponent(path);
        } catch {
          fail(
            match.index,
            'Invalid URL encoding in local link "' + target + '".',
            "Fix the link destination.",
          );
          continue;
        }
        const absolute = decoded.startsWith("/")
          ? resolve(root, "." + decoded)
          : resolve(root, dirname(file), decoded);
        if (!isFileOrDirectory(absolute)) {
          fail(
            match.index,
            'Broken local documentation link "' + target + '".',
            "Update the link to a file or directory that exists.",
          );
        }
      }
    }

    function checkRepoPath(candidate: string, index: number): void {
      const path = candidate.replace(/[.,;:]+$/, "");
      if (repoPrefix.test(path) && !/[*<[{]/.test(path) && !isFileOrDirectory(join(root, path))) {
        fail(
          index,
          'Referenced repository path "' + path + '" does not exist.',
          "Update the path to match the repository layout.",
        );
      }
    }

    for (const match of content.matchAll(codeSpan)) {
      const value = match[2].trim();
      const script = value.match(/^npm\s+run\s+([a-z\d:_.-]+)(?=\s|$)/i)?.[1];
      if (!file.startsWith("skills/") && script && !Object.hasOwn(scripts, script)) {
        fail(
          match.index,
          'Documented command "npm run ' + script + '" is missing from package.json.',
          "Update the command or define the script.",
        );
      }
      if (file === "AGENTS.md") checkRepoPath(value, match.index);
    }

    if (file === "AGENTS.md") {
      const text = prose.replace(inlineLink, blank).replace(referenceLink, blank);
      for (const match of text.matchAll(plainPath)) checkRepoPath(match[1], match.index);
    }
  }
}
