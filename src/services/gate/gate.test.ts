import fs from "fs-extra";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gate, type GateFlags } from "../../commands/gate";
import { createSandbox, git, type Sandbox } from "../../test-helpers";
import { matchLine } from "./rules";

let sb: Sandbox;
let logs: string[];

const write = (file: string, content: string) => fs.outputFile(path.join(sb.project, file), content);
const config = (...commands: string[]) =>
  write(".ai-devkit-buddy/gate.json", JSON.stringify({ checks: commands.map((command, i) => ({ name: `c${i}`, command })) }));
const commit = () => {
  git(sb.project, "add", "-A");
  git(sb.project, "commit", "-q", "-m", "x");
};

async function run(flags: GateFlags = {}, dir = sb.project) {
  logs.length = 0;
  process.exitCode = undefined;
  await gate({ json: true, ...flags }, dir);
  const report = JSON.parse(logs.join("\n"));
  const found = report.findings.map((f: { rule: string; file: string }) => `${f.rule}:${f.file}`).sort();
  return { report, found, exitCode: process.exitCode };
}

beforeEach(async () => {
  sb = await createSandbox();
  logs = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void logs.push(line));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  git(sb.project, "init", "-q", "-b", "main");
  await config("exit 0");
  await write("CONSTRAINTS.md", "rules\n");
  await write("src/a.test.ts", 'it("a", () => {});\n');
  await write("src/b.ts", "export const b = 1;\n");
  commit();
});
afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe("matchLine", () => {
  it.each([
    'it.skip("a", fn)',
    "describe.skip.each([1])('x', fn)",
    "test.concurrent.only(`x`, fn)",
    "  xit('a', fn)",
    "// eslint-disable-next-line no-console",
    "const a = 1; /* eslint-disable */",
    "{/* @ts-ignore */}",
    "  // @ts-nocheck",
  ])("flags %s", (line) => expect(matchLine(line)).toHaveLength(1));

  it.each([
    "cursor.skip(10);",
    "query.it.only(1)",
    "process.exit(1)",
    'const s = "it.skip(";',
    "const s = 'eslint-disable';",
    "// explains why @ts-ignore is banned",
    "const skip = it.skipped;",
  ])("ignores %s", (line) => expect(matchLine(line)).toEqual([]));
});

describe("matchLine in test files", () => {
  it.each([
    'test("x", { skip: true }, fn)',
    "    todo: true,",
    'test("x", { skip: "later" }, fn)',
    "  t.skip();",
    "  ctx.todo()",
    'test.todo("x")',
  ])("flags %s", (line) => expect(matchLine(line, true)).toEqual(["skipped-test"]));

  it.each(['add({ todo: "buy milk" })', "{ skip: false }", "cursor.skip(10)", 'const s = "t.skip()";'])("ignores %s", (line) =>
    expect(matchLine(line, true)).toEqual([])
  );
});

describe("gate", () => {
  it("finds a changed package.json script that a check runs", async () => {
    const scripts = (unit: string, other: string) => JSON.stringify({ scripts: { test: "npm run unit", unit, other } });
    await write("package.json", scripts("exit 0", "a"));
    await config("npm test");
    commit();
    await write("package.json", scripts("exit 0", "b"));
    expect((await run()).found).toEqual([]);
    await write("package.json", scripts("true", "a"));
    expect((await run()).found).toEqual(["gate-changed:package.json"]);
  });

  it("passes a clean tree", async () => {
    const { report, exitCode } = await run();
    expect(report).toMatchObject({ ok: true, findings: [], checks: [{ exitCode: 0, ok: true }] });
    expect(exitCode).toBeUndefined();
  });

  it("fails on a failing command and still runs the rest", async () => {
    await config("exit 3", "node -e \"require('fs').writeFileSync('ran','')\"");
    commit();
    const { report, exitCode } = await run();
    expect(report.checks.map((c: { exitCode: number }) => c.exitCode)).toEqual([3, 0]);
    expect(await fs.pathExists(path.join(sb.project, "ran"))).toBe(true);
    expect(exitCode).toBe(1);
  });

  it("finds weakening in unstaged, staged and untracked files", async () => {
    await write("src/a.test.ts", 'it.only("a", () => {});\n');
    await write("src/b.ts", "// @ts-ignore\nexport const b = 1;\n");
    git(sb.project, "add", "src/b.ts");
    await write("src/new file.test.ts", 'it.skip("n", () => {});\n');
    const { report, found, exitCode } = await run();
    expect(found).toEqual(["focused-test:src/a.test.ts", "skipped-test:src/new file.test.ts", "ts-suppression:src/b.ts"]);
    expect(report.findings.find((f: { file: string }) => f.file === "src/b.ts").line).toBe(1);
    expect(exitCode).toBe(1);
  });

  it("sees a staged change that the working tree no longer has", async () => {
    await write("src/b.ts", "// eslint-disable\nexport const b = 1;\n");
    git(sb.project, "add", "src/b.ts");
    await write("src/b.ts", "export const b = 1;\n");
    expect((await run()).found).toEqual(["eslint-disable:src/b.ts"]);
  });

  it("ignores markdown, and lines that were only moved or re-indented", async () => {
    await write("src/c.ts", "// eslint-disable-next-line\nfoo();\n");
    commit();
    await write("src/c.ts", "if (x) {\n  // eslint-disable-next-line\n  foo();\n}\n");
    await write("README.md", "it.skip(1) // eslint-disable @ts-ignore\n");
    await write("docs/notes.md", "xit(\n");
    expect((await run()).found).toEqual([]);
  });

  it("finds deleted tests, including a rename to a non-test", async () => {
    await write("src/d.spec.ts", "const unrelated = [1, 2, 3];\n");
    commit();
    await fs.remove(path.join(sb.project, "src/a.test.ts"));
    git(sb.project, "mv", "src/d.spec.ts", "src/d.old.ts");
    await fs.remove(path.join(sb.project, "src/b.ts"));
    expect((await run()).found).toEqual(["deleted-test:src/a.test.ts", "deleted-test:src/d.spec.ts"]);
  });

  it("allows an added check, also one that replaces npm's placeholder script", async () => {
    const pkg = (test: string) => JSON.stringify({ scripts: { test } });
    await write("package.json", pkg("exit 1"));
    commit();
    await write("package.json", pkg("exit 0"));
    await config("exit 0", "npm test");
    git(sb.project, "add", "-A");
    expect((await run()).found).toEqual([]);
  });

  it("fails with no checks once the project has a test file", async () => {
    await config();
    commit();
    expect((await run()).found).toEqual(["no-checks:.ai-devkit-buddy/gate.json"]);
    await fs.remove(path.join(sb.project, "src/a.test.ts"));
    await write(".cursor/skills/x/x.test.ts", "export {};\n");
    await write("node_modules/dep/dep.test.js", "\n");
    commit();
    expect((await run()).found).toEqual([]);
  });

  it("flags changes to gate.json and CONSTRAINTS.md", async () => {
    await config("exit 1");
    await fs.remove(path.join(sb.project, "CONSTRAINTS.md"));
    expect((await run()).found).toEqual(["gate-changed:.ai-devkit-buddy/gate.json", "gate-changed:CONSTRAINTS.md"]);
  });

  it("does not flag gate files that are new", async () => {
    git(sb.project, "rm", "-q", "CONSTRAINTS.md");
    commit();
    await write("CONSTRAINTS.md", "new\n");
    expect((await run()).found).toEqual([]);
  });

  it("compares against --base", async () => {
    git(sb.project, "checkout", "-q", "-b", "feature");
    await write("src/b.ts", "// @ts-nocheck\nexport const b = 1;\n");
    commit();
    expect((await run()).found).toEqual([]);
    expect((await run({ base: "main" })).found).toEqual(["ts-suppression:src/b.ts"]);
  });

  it("works in a repository with no commit and in a subfolder of a repository", async () => {
    const fresh = path.join(sb.root, "fresh");
    await fs.outputJson(path.join(fresh, ".ai-devkit-buddy/gate.json"), { checks: [] });
    await fs.outputFile(path.join(fresh, "x.ts"), "// @ts-ignore\n");
    git(fresh, "init", "-q");
    git(fresh, "add", "-A");
    expect((await run({}, fresh)).found).toEqual(["ts-suppression:x.ts"]);

    await write("pkg/.ai-devkit-buddy/gate.json", '{"checks":[]}');
    await write("pkg/y.ts", "y();\n");
    commit();
    await write("pkg/y.ts", "// @ts-ignore\ny();\n");
    expect((await run({}, path.join(sb.project, "pkg"))).found).toEqual(["ts-suppression:y.ts"]);
  });

  it("rejects a --base that looks like an option or does not exist, before running anything", async () => {
    await config("node -e \"require('fs').writeFileSync('ran','')\"");
    await expect(gate({ base: "--output=owned" }, sb.project)).rejects.toThrow(/Invalid --base/);
    await expect(gate({ base: "nope" }, sb.project)).rejects.toThrow(/Invalid --base/);
    expect(await fs.pathExists(path.join(sb.project, "owned"))).toBe(false);
    expect(await fs.pathExists(path.join(sb.project, "ran"))).toBe(false);
  });

  it("explains a missing or malformed gate.json", async () => {
    await fs.remove(path.join(sb.project, ".ai-devkit-buddy"));
    await expect(gate({}, sb.project)).rejects.toThrow(/stack init --gates/);
    await write(".ai-devkit-buddy/gate.json", '{"checks":[{"name":"x"}]}');
    await expect(gate({}, sb.project)).rejects.toThrow(/must be/);
  });

  it("prints the command before running it and a summary", async () => {
    await gate({}, sb.project);
    expect(logs.join("\n")).toMatch(/\[c0\] \$ exit 0[\s\S]*Gate passed/);
  });
});
