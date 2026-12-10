import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { checkRepoContract } from "../scripts/check-repo.mjs";
import { lintArchitecture } from "../tools/arch-lint.mts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "tomstack-arch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  function write(path: string, source: string): void {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }

  write(
    "package.json",
    JSON.stringify({
      version: "1.0.0",
      engines: { node: ">=26.0.0" },
      scripts: { check: "node tools/arch-lint.mts" },
    }),
  );
  write(".nvmrc", "26\n");
  for (const [file, command] of [
    [".githooks/pre-commit", "npm run check:fast"],
    [".githooks/pre-push", "npm run check"],
  ]) {
    write(file, "#!/usr/bin/env sh\nset -eu\n" + command + "\n");
    chmodSync(join(root, file), 0o755);
  }
  write(".claude-plugin/plugin.json", JSON.stringify({ version: "1.0.0", skills: [] }));
  write(
    ".claude-plugin/marketplace.json",
    JSON.stringify({
      renames: { "claude-backup": "backup" },
      plugins: [
        { name: "tomstack-skills", source: "./" },
        { name: "backup", source: { repo: "tombelieber/claude-backup" } },
      ],
    }),
  );
  write(
    ".agents/plugins/marketplace.json",
    JSON.stringify({
      plugins: [
        {
          name: "codex-auto-pilot",
          source: { ref: "v1.0.0" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Productivity",
        },
      ],
    }),
  );
  for (const path of [
    "AGENTS.md",
    "README.md",
    "CONTRIBUTING.md",
    "LICENSE",
    "CHANGELOG.md",
    "docs/SOURCES.md",
  ]) {
    write(path, "");
  }
  write(".claude/CLAUDE.md", "@../AGENTS.md\n");
  for (const bucket of ["engineering", "productivity", "in-progress", "misc", "deprecated"]) {
    write("skills/" + bucket + "/README.md", "");
  }
  write("orphan-reaper/cli.sh", '#!/usr/bin/env bash\nVERSION="1.0.0"\n');
  write("orphan-reaper/skills/cleanup/SKILL.md", "scan kill patterns add version --json --quiet\n");
  write("orphan-reaper/package.json", '{"version":"1.0.0"}');
  write("orphan-reaper/.claude-plugin/plugin.json", '{"version":"1.0.0"}');
  write("tools/size-ratchet.json", '{"maxLines":600,"legacyBaselines":{}}');

  return { root, write };
}

test("Tomstack passes architecture lint", () => {
  const result = lintArchitecture();
  assert.deepEqual(result.violations, []);
  assert.ok(result.filesChecked > 0);
  assert.ok(result.promotedCount > 0);
  assert.ok(result.totalCount >= result.promotedCount);
});

test("local CI policy rejects GitHub workflows and Lefthook config", (t) => {
  const { root, write } = fixture(t);
  const files = [".github/workflows/ci.yml", ".github/workflows/nested/release.yaml", "lefthook.yml"];
  for (const path of [...files, ".github/workflows/README.md"]) write(path, "");
  assert.deepEqual(
    lintArchitecture(root).violations.map(({ rule, file }) => [rule, file]),
    files.map((file) => ["local-ci-policy", file]),
  );
  assert.deepEqual(lintArchitecture(root, { runLocalCiPolicy: false }).violations, []);
});

test("local CI policy requires both hooks to exist and be executable", (t) => {
  const { root } = fixture(t);
  rmSync(join(root, ".githooks/pre-commit"));
  chmodSync(join(root, ".githooks/pre-push"), 0o644);
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [".githooks/pre-commit", ".githooks/pre-push"].map((file) => ["local-ci-policy", file]),
  );
  assert.match(violations[0].message, /missing/);
  assert.match(violations[1].message, /not executable/);
});

test("local CI policy rejects comments and different npm scripts as hook commands", (t) => {
  const { root, write } = fixture(t);
  write(".githooks/pre-commit", "# npm run check:fast\nnpm run check\n");
  write(".githooks/pre-push", "npm run check:fast\nnpm run check:plugin -- --allow-missing\n");
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [".githooks/pre-commit", ".githooks/pre-push"].map((file) => ["local-ci-policy", file]),
  );
  assert.match(violations[0].message, /npm run check:fast/);
  assert.match(violations[1].message, /npm run check"/);
});

test("local CI policy requires a Node pin matching engines.node", (t) => {
  const { root, write } = fixture(t);
  write(".nvmrc", "v26.15.0\n");
  assert.deepEqual(lintArchitecture(root).violations, []);

  write(".nvmrc", "24\n");
  const { violations } = lintArchitecture(root);
  assert.deepEqual(violations.map(({ rule, file }) => [rule, file]), [["local-ci-policy", ".nvmrc"]]);
  assert.match(violations[0].message, /24.*engines\.node.*>=26\.0\.0/);

  rmSync(join(root, ".nvmrc"));
  assert.match(lintArchitecture(root).violations[0].message, /missing/);
});

test("the exported skill contract requires each promoted name in the source map", (t) => {
  const { root, write } = fixture(t);
  const skill = "skills/engineering/sample";
  write(
    skill + "/SKILL.md",
    "---\nname: sample\ndescription: A skill for testing the repository contract.\n---\n",
  );
  write(
    skill + "/agents/openai.yaml",
    [
      'display_name: "Sample"',
      'short_description: "An example skill for repository contract tests"',
      'default_prompt: "Run $sample"',
    ].join("\n"),
  );
  write("skills/engineering/README.md", "[Sample](./sample/SKILL.md)");
  write("README.md", "[Sample](./" + skill + "/SKILL.md)");
  write("docs/engineering/sample.md", "# Sample");
  write(".claude-plugin/plugin.json", JSON.stringify({ version: "1.0.0", skills: ["./" + skill] }));
  write("docs/SOURCES.md", "sample");

  assert.deepEqual(checkRepoContract(root), {
    promotedCount: 1,
    totalCount: 1,
    promotedNames: ["sample"],
    errors: ["docs/SOURCES.md does not list promoted skill sample"],
  });
  assert.deepEqual(
    lintArchitecture(root).violations.map(({ rule }) => rule),
    ["skill-contract"],
  );
  write("docs/SOURCES.md", "`sample`");
  assert.deepEqual(checkRepoContract(root).errors, []);
});

test("documentation checks detect broken links, unknown commands, and missing steering paths", (t) => {
  const { root, write } = fixture(t);
  write(
    "AGENTS.md",
    [
      "See [guide](docs/deep/guide.md#intro).",
      "`npm run nonexistent:script -- --flag`",
      "`tools/missing.mts`",
      "Edit scripts/missing.sh.",
      "`tools/*.mts` `docs/<bucket>/guide.md` `tools/[name].mts` `docs/{old,new}.md`",
      "`npm run check` `tools/size-ratchet.json`",
    ].join("\n"),
  );
  write("docs/deep/guide.md", "[missing](./missing.md)\n[reference]: ./unknown.md#intro\n");
  write("CONTRIBUTING.md", "`npm run missing-contrib`");
  write("skills/misc/README.md", "[missing directory](./missing/)\n`npm run child-script`");
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [
      ["doc-freshness", "AGENTS.md:2"],
      ["doc-freshness", "AGENTS.md:3"],
      ["doc-freshness", "AGENTS.md:4"],
      ["doc-freshness", "CONTRIBUTING.md:1"],
      ["doc-freshness", "docs/deep/guide.md:1"],
      ["doc-freshness", "docs/deep/guide.md:2"],
      ["doc-freshness", "skills/misc/README.md:1"],
    ],
  );
  assert.deepEqual(lintArchitecture(root, { runDocFreshness: false }).violations, []);
});

test("documentation accepts valid links and skips plans and code examples", (t) => {
  const { root, write } = fixture(t);
  write("docs/linked file (v2).md", "# Intro\n");
  write(
    "docs/guide.md",
    [
      "[relative](<linked file (v2).md#intro>)",
      '[encoded](linked%20file%20%28v2%29.md?mode=read#intro "Link title")',
      "[directory](/skills/engineering/)",
      "[anchor](#intro)",
      "[remote](https://example.com/remote)",
      "[reference][local]",
      "[local]: ../README.md",
      "<!-- [example](./ignored.md) -->",
      "```md",
      "[example](./ignored.md)",
      "```",
    ].join("\n"),
  );
  write("docs/plans/draft.md", "[missing](./ignore-me.md)\n`npm run unknown`");
  assert.deepEqual(lintArchitecture(root).violations, []);
});

test("snapshots reject both directory and dangling file symlinks", (t) => {
  const { root } = fixture(t);
  symlinkSync("../engineering", join(root, "skills/misc/linked-skill"), "dir");
  symlinkSync("missing.md", join(root, ".agents/missing.md"), "file");

  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.filter(({ rule }) => rule === "no-symlink-snapshot").map(({ file }) => file),
    ["skills/misc/linked-skill", ".agents/missing.md"],
  );
});

test("size ratchet rejects ordinary overflow and legacy growth, and catches obsolete baselines", (t) => {
  const { root, write } = fixture(t);
  const longLegacy = "legacy/auto-pilot/large.py";
  const shortLegacy = "legacy/auto-pilot/short.py";
  write("tools/normal.js", "// padding\n".repeat(601));
  write("tools/within-limit.js", "// padding\n".repeat(600));
  write("skills/misc/sample/tests/large.js", "// padding\n".repeat(610));
  write("test/large.test.mts", "// padding\n".repeat(610));
  write(longLegacy, "# padding\n".repeat(604));
  write(shortLegacy, "# padding\n");
  write(
    "tools/size-ratchet.json",
    JSON.stringify({
      maxLines: 600,
      legacyBaselines: {
        [longLegacy]: 603,
        [shortLegacy]: 700,
        "legacy/auto-pilot/deleted.py": 610,
      },
    }),
  );
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [
      ["size-ratchet", "tools/normal.js"],
      ["size-ratchet", longLegacy],
      ["size-ratchet", "tools/size-ratchet.json"],
      ["size-ratchet", "tools/size-ratchet.json"],
    ],
  );
  assert.match(violations[2].message, /short\.py/);
  assert.match(violations[3].message, /deleted\.py/);
  assert.deepEqual(lintArchitecture(root, { runSizeRatchet: false }).violations, []);
});

test("static imports detect missing files, directories, and re-export cycles", (t) => {
  const { root, write } = fixture(t);
  write(
    "tools/a.mts",
    ["import {", "  b,", '} from "./b.mjs";', 'import "./missing.mts";', 'import "./subdir";'].join(
      "\n",
    ),
  );
  write("tools/b.mjs", 'export { a as b } from "./a.mts";\n');
  write("tools/subdir/exists.js", "export const x = 1;\n");

  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [
      ["unresolved-import", "tools/a.mts:4"],
      ["unresolved-import", "tools/a.mts:5"],
      ["no-circular-deps", "tools/b.mjs"],
    ],
  );
  assert.match(violations[2].message, /tools\/a\.mts -> tools\/b\.mjs -> tools\/a\.mts/);
});

test("static import checks ignore comments, literals, dynamic imports and template dependencies", (t) => {
  const { root, write } = fixture(t);
  write(
    "tools/check.mts",
    [
      '// import "./from-comment.mjs";',
      '/* export * from "./from-block.mjs"; */',
      "const text = \"import './from-string.mjs'\";",
      "const example = `export * from './from-template.mjs';`;",
      'const matcher = /import "..from-regexp.mjs"/;',
      'const dynamic = () => import("./from-dynamic.mjs");',
      'import "./real.mjs?resource#anchor";',
    ].join("\n"),
  );
  write("tools/real.mjs", "export const real = true;");
  for (const dir of [
    "tools/node_modules/pkg",
    "tools/.tmp",
    "skills/productivity/product-demo-studio/assets/starter",
  ]) {
    write(dir + "/index.mjs", 'export * from "./missing.mjs";\n');
  }
  assert.deepEqual(lintArchitecture(root).violations, []);
});

test("skill imports stay within the owning skill and cannot use legacy runtime", (t) => {
  const { root, write } = fixture(t);
  const file = "skills/engineering/first/scripts/index.mjs";
  write(
    file,
    [
      'import "./okay.mjs";',
      'export * from "../../second/scripts/index.mjs";',
      'import "../../../productivity/third/scripts/index.mjs";',
      'import "../../../../legacy/auto-pilot/read.mjs";',
    ].join("\n"),
  );
  for (const path of [
    "skills/engineering/first/scripts/okay.mjs",
    "skills/engineering/second/scripts/index.mjs",
    "skills/productivity/third/scripts/index.mjs",
    "legacy/auto-pilot/read.mjs",
  ]) {
    write(path, "export const okay = true;\n");
  }

  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file: location }) => [rule, location]),
    [2, 3, 4].map((line) => ["skill-boundary", file + ":" + line]),
  );
});

test("Orphan Reaper version drift and omitted flags fail the contract", (t) => {
  const { root, write } = fixture(t);
  write("orphan-reaper/package.json", '{"version":"1.0.1"}');
  write(
    "orphan-reaper/skills/cleanup/SKILL.md",
    "scan kill patterns add version --json --quietly\n",
  );
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule }) => rule),
    ["orphan-reaper-contract", "orphan-reaper-contract"],
  );
  assert.match(violations[0].message, /--quiet/);
  assert.match(
    violations[1].message,
    /cli\.sh=1\.0\.0, package\.json=1\.0\.1, plugin\.json=1\.0\.0/,
  );
});

test("script syntax detects Bash and both Python syntax errors in a single lint run", (t) => {
  const { root, write } = fixture(t);
  write("scripts/bad.sh", "if true; then\n");
  write("scripts/node_modules/ignored/bad.sh", "if true; then\n");
  write("skills/misc/sample/bad.py", "def bad(:\n");
  write("legacy/auto-pilot/bad.py", "if True\n");
  const { violations } = lintArchitecture(root);
  assert.deepEqual(
    violations.map(({ rule, file }) => [rule, file]),
    [
      ["script-syntax", "scripts/bad.sh"],
      ["script-syntax", "skills/misc/sample/bad.py"],
      ["script-syntax", "legacy/auto-pilot/bad.py"],
    ],
  );
  assert.deepEqual(lintArchitecture(root, { runScriptSyntax: false }).violations, []);
});
