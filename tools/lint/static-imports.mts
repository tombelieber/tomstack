import { readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ArchViolation } from "./types.mts";

interface Token {
  type: "id" | "str" | "punc";
  value: string;
  line: number;
}

const REGEX_PRECEDERS = new Set([
  "(",
  ",",
  "=",
  ":",
  "[",
  "!",
  "&",
  "|",
  "?",
  "{",
  "}",
  ";",
  "return",
  "case",
  "throw",
  "of",
  "in",
  "=>",
]);

function decodeString(raw: string): string {
  const controls: Record<string, string> = {
    n: "\n",
    r: "\r",
    t: "\t",
    b: "\b",
    f: "\f",
    v: "\v",
    "0": "\0",
  };
  return raw.replace(
    /\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|u\{([\da-fA-F]+)\}|(\r\n|[\s\S]))/g,
    (sequence: string, hex?: string, unicode?: string, point?: string, character?: string) => {
      const code = hex ?? unicode ?? point;
      if (code !== undefined) {
        const value = Number.parseInt(code, 16);
        return value <= 0x10ffff ? String.fromCodePoint(value) : sequence;
      }
      if (!character || /^[\r\n\u2028\u2029]/.test(character)) return "";
      return Object.hasOwn(controls, character) ? controls[character] : character;
    },
  );
}

/**
 * Lightweight JS/TS lexer that skips comments, regex literals, and literal
 * text while retaining expressions inside template strings.
 */
function tokenizeJs(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;
  const templateBraces: number[] = [];
  if (source.startsWith("#!")) {
    const end = source.indexOf("\n");
    i = end === -1 ? n : end;
  }

  function readTemplateChunk() {
    while (i < n) {
      const c = source[i++];
      if (c === "\\") {
        if (source[i++] === "\n") line++;
      } else if (c === "\n") line++;
      else if (c === "`") break;
      else if (c === "$" && source[i] === "{") {
        i++;
        templateBraces.push(0);
        tokens.push({ type: "punc", value: "{", line });
        return;
      }
    }
    tokens.push({ type: "str", value: "", line });
  }

  while (i < n) {
    const ch = source[i];
    if (ch === "\n") {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === "/" && source[i + 1] === "/") {
      i += 2;
      while (i < n && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const startLine = line;
      const quote = ch;
      i++;
      const start = i;
      while (i < n && source[i] !== quote) {
        if (source[i] === "\\" && i + 1 < n) {
          if (source[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (source[i] === "\n") line++;
        i++;
      }
      const value = decodeString(source.slice(start, i));
      i++;
      tokens.push({ type: "str", value, line: startLine });
      continue;
    }
    if (ch === "`") {
      i++;
      readTemplateChunk();
      continue;
    }
    if (ch === "/") {
      const prev = tokens.at(-1);
      if (
        !prev ||
        ((prev.type === "punc" || prev.type === "id") && REGEX_PRECEDERS.has(prev.value))
      ) {
        i++;
        let inClass = false;
        while (i < n) {
          const c = source[i];
          if (c === "\\") {
            i += 2;
            continue;
          }
          if (c === "\n") {
            line++;
            i++;
            break;
          }
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            i++;
            while (i < n && /[a-z]/i.test(source[i])) i++;
            break;
          }
          i++;
        }
        tokens.push({ type: "punc", value: "REGEX", line });
        continue;
      }
    }
    if (ch === "=" && source[i + 1] === ">") {
      tokens.push({ type: "punc", value: "=>", line });
      i += 2;
      continue;
    }
    if (/[$_\p{ID_Start}]/u.test(ch)) {
      const start = i;
      const startLine = line;
      while (i < n && /[$\p{ID_Continue}]/u.test(source[i])) i++;
      tokens.push({ type: "id", value: source.slice(start, i), line: startLine });
      continue;
    }
    if (templateBraces.length) {
      const depth = templateBraces.length - 1;
      if (ch === "{") templateBraces[depth]++;
      if (ch === "}" && templateBraces[depth]-- === 0) {
        templateBraces.pop();
        i++;
        readTemplateChunk();
        continue;
      }
    }
    tokens.push({ type: "punc", value: ch, line });
    i++;
  }
  return tokens;
}

function staticSpecifiers(source: string): Token[] {
  const tokens = tokenizeJs(source);
  const specifiers: Token[] = [];
  for (const [i, token] of tokens.entries()) {
    if (token.type !== "id" || (token.value !== "import" && token.value !== "export")) continue;
    if (tokens[i - 1]?.type === "punc" && tokens[i - 1].value === ".") continue;

    const isImport = token.value === "import";
    let index = i + 1;
    if (isImport && tokens[index]?.type === "str" && tokens[index].value) {
      specifiers.push(tokens[index]);
      continue;
    }
    if (tokens[index]?.value === "type" && !["from", ","].includes(tokens[index + 1]?.value))
      index++;
    if (isImport && tokens[index]?.type === "id") {
      index++;
      if (tokens[index]?.value === ",") index++;
    }

    if (tokens[index]?.type === "punc" && tokens[index].value === "{") {
      do {
        index++;
      } while (tokens[index] && !(tokens[index].type === "punc" && tokens[index].value === "}"));
      index++;
    } else if (tokens[index]?.type === "punc" && tokens[index].value === "*") {
      index += tokens[index + 1]?.value === "as" ? 3 : 1;
    } else if (!isImport) continue;

    if (
      tokens[index]?.type === "id" &&
      tokens[index].value === "from" &&
      tokens[index + 1]?.type === "str"
    ) {
      specifiers.push(tokens[index + 1]);
    }
  }
  return specifiers;
}

function detectCycles(graph: Map<string, Set<string>>, violations: ArchViolation[]): void {
  const seen = new Set<string>();
  const active = new Set<string>();
  const stack: string[] = [];

  function visit(file: string): void {
    seen.add(file);
    active.add(file);
    stack.push(file);
    for (const dependency of graph.get(file) ?? []) {
      if (active.has(dependency)) {
        const cycle = [...stack.slice(stack.indexOf(dependency)), dependency];
        violations.push({
          rule: "no-circular-deps",
          file,
          message: "Circular module dependency: " + cycle.join(" -> "),
          fix: "Move shared logic into a lower-level module or remove the circular import.",
        });
      } else if (!seen.has(dependency) && graph.has(dependency)) {
        visit(dependency);
      }
    }
    stack.pop();
    active.delete(file);
  }

  for (const file of graph.keys()) {
    if (!seen.has(file)) visit(file);
  }
}

function skillOwner(file: string): string | undefined {
  return file.match(/^skills\/[^/]+\/[^/]+(?=\/)/)?.[0];
}

export function checkStaticImports(
  root: string,
  files: string[],
  violations: ArchViolation[],
): void {
  const graph = new Map<string, Set<string>>();
  for (const file of files) {
    const source = join(root, file);
    const deps = new Set<string>();
    graph.set(file, deps);
    const owner = skillOwner(file);
    for (const { value: specifier, line } of staticSpecifiers(readFileSync(source, "utf8"))) {
      if (!/^\.{1,2}(?:\/|$)/.test(specifier)) continue;
      let target: string | undefined;
      try {
        target = fileURLToPath(new URL(specifier, pathToFileURL(source)));
      } catch {
        // An invalid file URL cannot resolve to a file.
      }
      const destination =
        target === undefined ? undefined : relative(root, target).replaceAll("\\", "/");
      const targetOwner = destination && skillOwner(destination);
      if (owner && (destination?.startsWith("legacy/") || (targetOwner && targetOwner !== owner))) {
        violations.push({
          rule: "skill-boundary",
          file: file + ":" + line,
          message: 'Skill "' + owner + '" imports "' + destination + '".',
          fix: "Keep the skill's runtime self-contained.",
        });
      }
      if (!target || !statSync(target, { throwIfNoEntry: false })?.isFile()) {
        violations.push({
          rule: "unresolved-import",
          file: file + ":" + line,
          message: 'Cannot resolve relative import "' + specifier + '" to a file.',
          fix: "Correct the relative import, including the file extension.",
        });
      } else if (destination !== undefined) {
        deps.add(destination);
      }
    }
  }
  detectCycles(graph, violations);
}
