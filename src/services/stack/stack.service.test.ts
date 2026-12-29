import fs from "fs-extra";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stackInit } from "../../commands/stack";
import { createSandbox, type Sandbox } from "../../test-helpers";
import { STACK_BLOCK_END, STACK_BLOCK_START } from "./types";
import { stackInitProject } from "./stack.service";

let sb: Sandbox;
let templates: string;

async function makeTemplates(dir: string, rule = "Rule body.\n") {
  await fs.outputFile(path.join(dir, "rule.md"), rule);
  await fs.outputFile(path.join(dir, "policy/SKILL.md"), "---\nname: stack-policy\n---\npolicy\n");
  await fs.outputFile(path.join(dir, "policy/references/a.md"), "ref a\n");
  await fs.outputFile(path.join(dir, "adapters/claude-code.md"), "claude adapter\n");
  await fs.outputFile(path.join(dir, "adapters/cursor.md"), "cursor adapter\n");
  await fs.outputFile(path.join(dir, "capabilities.json"), '{"fixture":true}\n');
  await fs.outputFile(path.join(dir, "CONSTRAINTS.md"), "constraints\n");
}

const run = (harnesses: ("claude-code" | "cursor")[], dryRun = false) =>
  stackInitProject({ projectDir: sb.project, harnesses, dryRun, templatesDir: templates });
const read = (p: string) => fs.readFile(path.join(sb.project, p), "utf8");

beforeEach(async () => {
  sb = await createSandbox();
  templates = path.join(sb.root, "templates");
  await makeTemplates(templates);
});
afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe("stackInitProject", () => {
  it("claude only", async () => {
    const report = await run(["claude-code"]);
    expect(report.items.map((i) => i.action)).toEqual(["created", "created", "created", "created"]);
    expect(await read(".ai-devkit-buddy/stack/adapters/claude-code.md")).toBe("claude adapter\n");
    const claude = await read("CLAUDE.md");
    expect(claude).toBe(
      `${STACK_BLOCK_START}\nRule body.\n\nHarness adapter: read .ai-devkit-buddy/stack/adapters/claude-code.md\n${STACK_BLOCK_END}\n`
    );
    expect(await read(".claude/skills/stack-policy/references/a.md")).toBe("ref a\n");
    expect(await fs.pathExists(path.join(sb.project, ".cursor"))).toBe(false);
  });

  it("copies capabilities.json into the project once, whatever the harness count", async () => {
    await run(["claude-code", "cursor"]);
    expect(await read(".ai-devkit-buddy/stack/capabilities.json")).toBe('{"fixture":true}\n');
    const dry = await run(["cursor"], true);
    expect(dry.items.filter((i) => i.kind === "capabilities")).toHaveLength(1);
  });

  it("cursor only", async () => {
    await run(["cursor"]);
    const rule = await read(".cursor/rules/stack-policy.mdc");
    expect(rule).toMatch(/^---\ndescription: .+\nalwaysApply: true\n---\n\nRule body\./);
    expect(rule).toContain("adapters/cursor.md");
    expect(await read(".cursor/skills/stack-policy/SKILL.md")).toContain("stack-policy");
    expect(await fs.pathExists(path.join(sb.project, "CLAUDE.md"))).toBe(false);
  });

  it("both", async () => {
    const report = await run(["claude-code", "cursor"]);
    expect(report.items).toHaveLength(7);
  });

  it("appends to CLAUDE.md preserving content, with and without trailing newline", async () => {
    await fs.writeFile(path.join(sb.project, "CLAUDE.md"), "# Mine\nkeep");
    await run(["claude-code"]);
    const out = await read("CLAUDE.md");
    expect(out.startsWith("# Mine\nkeep\n\n" + STACK_BLOCK_START)).toBe(true);
    await fs.writeFile(path.join(sb.project, "CLAUDE.md"), "# Mine\n");
    await run(["claude-code"]);
    expect((await read("CLAUDE.md")).startsWith("# Mine\n\n" + STACK_BLOCK_START)).toBe(true);
  });

  it("replaces the block in place", async () => {
    const before = "top\n\n";
    const after = "\n\nbottom\n";
    await fs.writeFile(path.join(sb.project, "CLAUDE.md"), `${before}${STACK_BLOCK_START}\nold\n${STACK_BLOCK_END}${after}`);
    const report = await run(["claude-code"]);
    expect(report.items.find((i) => i.kind === "rule")!.action).toBe("updated");
    const out = await read("CLAUDE.md");
    expect(out.startsWith(before + STACK_BLOCK_START)).toBe(true);
    expect(out.endsWith(STACK_BLOCK_END + after)).toBe(true);
    expect(out).not.toContain("old");
  });

  it("is idempotent", async () => {
    await fs.writeFile(path.join(sb.project, "CLAUDE.md"), "# Mine\n");
    await run(["claude-code", "cursor"]);
    const files = [
      "CLAUDE.md",
      ".cursor/rules/stack-policy.mdc",
      ".claude/skills/stack-policy/SKILL.md",
      ".ai-devkit-buddy/stack/adapters/cursor.md",
    ];
    const first = await Promise.all(files.map(read));
    const report = await run(["claude-code", "cursor"]);
    expect(report.items.every((i) => i.action === "unchanged")).toBe(true);
    expect(await Promise.all(files.map(read))).toEqual(first);
  });

  it("dry run writes nothing but reports", async () => {
    const report = await run(["claude-code", "cursor"], true);
    expect(report.dryRun).toBe(true);
    expect(report.items.every((i) => i.action === "created")).toBe(true);
    expect(await fs.readdir(sb.project)).toEqual([]);
  });

  it("copies the policy skill as a real directory", async () => {
    await run(["claude-code"]);
    const dir = path.join(sb.project, ".claude/skills/stack-policy");
    expect((await fs.lstat(dir)).isSymbolicLink()).toBe(false);
    expect((await fs.lstat(dir)).isDirectory()).toBe(true);
    expect((await fs.lstat(path.join(dir, "SKILL.md"))).isSymbolicLink()).toBe(false);
  });

  it("replaces a symlinked policy skill with a copy", async () => {
    const elsewhere = path.join(sb.root, "elsewhere");
    await fs.copy(path.join(templates, "policy"), elsewhere);
    await fs.ensureDir(path.join(sb.project, ".claude/skills"));
    await fs.symlink(elsewhere, path.join(sb.project, ".claude/skills/stack-policy"));
    const report = await run(["claude-code"]);
    expect(report.items.find((i) => i.kind === "skill")!.action).toBe("updated");
    expect((await fs.lstat(path.join(sb.project, ".claude/skills/stack-policy"))).isSymbolicLink()).toBe(false);
  });

  it("picks up changed templates and reports updated", async () => {
    await run(["claude-code", "cursor"]);
    await makeTemplates(templates, "New rule.\n");
    await fs.outputFile(path.join(templates, "policy/SKILL.md"), "changed\n");
    await fs.outputFile(path.join(templates, "adapters/cursor.md"), "cursor v2\n");
    const report = await run(["claude-code", "cursor"]);
    const actions = report.items.map((i) => `${i.harness}:${i.kind}:${i.action}`);
    expect(actions).toEqual([
      "all:capabilities:unchanged",
      "claude-code:adapter:unchanged",
      "claude-code:rule:updated",
      "claude-code:skill:updated",
      "cursor:adapter:updated",
      "cursor:rule:updated",
      "cursor:skill:updated",
    ]);
    expect(await read("CLAUDE.md")).toContain("New rule.");
    expect(await read(".cursor/skills/stack-policy/SKILL.md")).toBe("changed\n");
  });
});

describe("stackInitProject safety", () => {
  it("edits the file a symlinked CLAUDE.md points to and keeps the link", async () => {
    await fs.outputFile(path.join(sb.project, "AGENTS.md"), "my notes\n");
    await fs.symlink("AGENTS.md", path.join(sb.project, "CLAUDE.md"));
    await run(["claude-code"]);
    expect((await fs.lstat(path.join(sb.project, "CLAUDE.md"))).isSymbolicLink()).toBe(true);
    const agents = await read("AGENTS.md");
    expect(agents.startsWith("my notes\n\n")).toBe(true);
    expect(agents).toContain(STACK_BLOCK_START);
  });

  it("refuses a CLAUDE.md symlink that points outside the project", async () => {
    const outside = path.join(sb.root, "outside.md");
    await fs.outputFile(outside, "private\n");
    await fs.symlink(outside, path.join(sb.project, "CLAUDE.md"));
    await expect(run(["claude-code"])).rejects.toThrow(/outside the project/);
    expect(await fs.readFile(outside, "utf8")).toBe("private\n");
  });

  it("refuses a symlinked rules folder that points outside the project", async () => {
    const outside = path.join(sb.root, "outside-cursor");
    await fs.ensureDir(outside);
    await fs.symlink(outside, path.join(sb.project, ".cursor"));
    await expect(run(["cursor"])).rejects.toThrow(/outside the project/);
    expect(await fs.readdir(outside)).toEqual([]);
  });

  it("stops on a start marker with no end marker and leaves the file alone", async () => {
    const text = `intro\n${STACK_BLOCK_START}\nmy own text after the orphan marker\n`;
    await fs.outputFile(path.join(sb.project, "CLAUDE.md"), text);
    await expect(run(["claude-code"])).rejects.toThrow(/no end marker/);
    expect(await read("CLAUDE.md")).toBe(text);
  });

  it("writes CRLF blocks into a CRLF file and stays idempotent", async () => {
    await fs.outputFile(path.join(sb.project, "CLAUDE.md"), "# Mine\r\n");
    await run(["claude-code"]);
    const first = await read("CLAUDE.md");
    expect(first.replace(/\r\n/g, "")).not.toContain("\n");
    const report = await run(["claude-code"]);
    expect(report.items.find((i) => i.kind === "rule")!.action).toBe("unchanged");
    expect(await read("CLAUDE.md")).toBe(first);
  });
});

describe("stackInit command", () => {
  it("skips codex with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    await stackInit({ environment: "claude,codex" }, sb.project, templates);
    expect(warn.mock.calls.join("\n")).toContain("codex");
    expect(await fs.pathExists(path.join(sb.project, "CLAUDE.md"))).toBe(true);
  });

  it("errors when only codex", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(stackInit({ environment: "codex" }, sb.project)).rejects.toThrow(/No supported environment/);
  });

  it("errors with no -e and no config", async () => {
    await expect(stackInit({}, sb.project)).rejects.toThrow(/ai-devkit-buddy init/);
  });

  it("uses environments from the project config", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), { environments: ["cursor"], skills: [] });
    await stackInit({ dryRun: true }, sb.project, templates);
    expect(await fs.pathExists(path.join(sb.project, ".cursor"))).toBe(false);
  });
});


describe("stack init --gates", () => {
  const runGates = (dryRun = false) =>
    stackInitProject({ projectDir: sb.project, harnesses: ["claude-code"], gates: true, dryRun, templatesDir: templates });
  const checks = async () => JSON.parse(await read(".ai-devkit-buddy/gate.json")).checks;

  it("writes CONSTRAINTS.md and prefills gate.json from the scripts present", async () => {
    await fs.writeJson(path.join(sb.project, "package.json"), {
      scripts: { test: "vitest", build: "tsc", typecheck: "tsc --noEmit" },
    });
    await runGates();
    expect(await read("CONSTRAINTS.md")).toBe("constraints\n");
    expect(await checks()).toEqual([
      { name: "typecheck", command: "npm run typecheck" },
      { name: "test", command: "npm run test" },
    ]);
  });

  it("writes an empty list without package.json and skips the npm test placeholder", async () => {
    await runGates();
    expect(await checks()).toEqual([]);
    await fs.remove(path.join(sb.project, ".ai-devkit-buddy/gate.json"));
    await fs.writeJson(path.join(sb.project, "package.json"), {
      scripts: { test: 'echo "Error: no test specified" && exit 1' },
    });
    await runGates();
    expect(await checks()).toEqual([]);
  });

  it("never overwrites existing files", async () => {
    await fs.outputFile(path.join(sb.project, "CONSTRAINTS.md"), "mine\n");
    await fs.outputFile(path.join(sb.project, ".ai-devkit-buddy/gate.json"), "{}\n");
    const report = await runGates();
    expect(report.items.filter((i) => i.kind === "gate" || i.kind === "constraints").map((i) => i.action)).toEqual([
      "unchanged",
      "unchanged",
    ]);
    expect(await read("CONSTRAINTS.md")).toBe("mine\n");
    expect(await read(".ai-devkit-buddy/gate.json")).toBe("{}\n");
  });

  it("dry run writes nothing", async () => {
    const report = await runGates(true);
    expect(report.items.find((i) => i.kind === "gate")!.action).toBe("created");
    expect(await fs.readdir(sb.project)).toEqual([]);
  });

  it("does not write through a CONSTRAINTS.md symlink that dangles outside the project", async () => {
    const outside = path.join(sb.root, "outside.md");
    await fs.symlink(outside, path.join(sb.project, "CONSTRAINTS.md"));
    await runGates();
    expect(await fs.pathExists(outside)).toBe(false);
  });

  it("refuses a .ai-devkit-buddy folder that points outside the project", async () => {
    const outside = path.join(sb.root, "outside-buddy");
    await fs.ensureDir(outside);
    await fs.symlink(outside, path.join(sb.project, ".ai-devkit-buddy"));
    await expect(runGates()).rejects.toThrow(/outside the project/);
    expect(await fs.readdir(outside)).toEqual([]);
  });

  it("stops on a broken package.json before writing anything", async () => {
    await fs.writeFile(path.join(sb.project, "package.json"), "{");
    await expect(runGates()).rejects.toThrow(/package\.json/);
    expect(await fs.readdir(sb.project)).toEqual(["package.json"]);
  });

  it("is passed through by the command, with the real template", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await stackInit({ environment: "claude", gates: true }, sb.project);
    expect(await read("CONSTRAINTS.md")).toContain("npx ai-devkit-buddy gate");
  });
});
