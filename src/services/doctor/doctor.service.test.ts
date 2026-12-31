import fs from "fs-extra";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { doctor } from "../../commands/doctor";
import { createSandbox, skillMarkdown, type Sandbox } from "../../test-helpers";
import { STACK_BLOCK_START } from "../stack/types";
import { runDoctor } from "./doctor.service";

let sb: Sandbox;
let capFile: string;

async function install(names: string[], opts: { description?: string; manual?: boolean; root?: string } = {}) {
  const root = opts.root ?? path.join(sb.project, ".claude/skills");
  for (const name of names) {
    const body = skillMarkdown(name, opts.description ?? `${name} skill.`);
    await fs.outputFile(
      path.join(root, name, "SKILL.md"),
      opts.manual ? body.replace("---\n\n", "disable-model-invocation: true\n---\n\n") : body
    );
  }
}

const codes = async (opts = {}) => (await runDoctor(sb.project, opts)).findings.map((f) => f.code);

const provision = (level: string) => ({ level, source: "inferred" });
const fixture = {
  schemaVersion: 1,
  pstack: { version: "1.2.3", commit: "abc123" },
  capabilities: { a: "A", b: "B", c: "C" },
  harnesses: {
    "claude-code": { a: provision("native"), b: provision("shim"), c: provision("none") },
    cursor: { a: provision("native"), b: provision("native"), c: provision("native") },
  },
  playbooks: { alpha: { requires: ["a"] }, beta: { requires: ["b"] }, gamma: { requires: ["c"], optional: ["a"] } },
};

beforeEach(async () => {
  sb = await createSandbox();
  await fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), { environments: ["claude"], skills: [] });
  capFile = path.join(sb.root, "caps.json");
  await fs.writeJson(capFile, fixture);
});

afterEach(async () => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  await fs.remove(sb.root);
});

describe("checks", () => {
  it("DR000 without a config", async () => {
    await fs.remove(path.join(sb.project, ".ai-devkit-buddy.json"));
    expect(await codes()).toEqual(["DR000"]);
  });

  it("DR001 flags two routers, not one", async () => {
    await install(["poteto-mode"]);
    expect(await codes()).not.toContain("DR001");
    await install(["ask-matt"]);
    const report = await runDoctor(sb.project);
    const finding = report.findings.find((f) => f.code === "DR001");
    expect(finding?.level).toBe("error");
    expect(finding?.skills).toEqual(["poteto-mode", "ask-matt"]);
  });

  it("DR002 warns without policy and clears with a policy skill or rule", async () => {
    await install(["poteto-mode", "dev-lifecycle"]);
    expect(await codes()).toContain("DR002");
    await fs.outputFile(path.join(sb.project, "CLAUDE.md"), `x\n${STACK_BLOCK_START}\n`);
    expect(await codes()).not.toContain("DR002");
    await fs.remove(path.join(sb.project, "CLAUDE.md"));
    await fs.outputFile(path.join(sb.project, ".cursor/rules/stack-policy.mdc"), "rule");
    expect(await codes()).not.toContain("DR002");
    await fs.remove(path.join(sb.project, ".cursor"));
    await install(["stack-policy"]);
    expect(await codes()).not.toContain("DR002");
  });

  it("DR003 flags two TDD skills", async () => {
    await install(["tdd"]);
    expect(await codes()).not.toContain("DR003");
    await install(["test-driven-development"]);
    expect(await codes()).toContain("DR003");
  });

  it("DR003 flags a skill shadowed across scopes only when contents differ", async () => {
    await install(["alpha"]);
    await install(["alpha"], { description: "a different alpha", root: path.join(sb.userHome, ".claude/skills") });
    expect(await codes({ global: true })).toContain("DR003");
    expect(await codes()).not.toContain("DR003");
    await fs.remove(path.join(sb.userHome, ".claude/skills/alpha"));
    await fs.ensureSymlink(path.join(sb.project, ".claude/skills/alpha"), path.join(sb.userHome, ".claude/skills/alpha"));
    expect(await codes({ global: true })).not.toContain("DR003");
  });

  it("DR003 does not flag a manual-only project copy of the same global skill, or other environments", async () => {
    await fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), { environments: ["claude", "cursor"], skills: [] });
    await install(["alpha"], { root: path.join(sb.userHome, ".claude/skills") });
    await install(["alpha"], { manual: true });
    expect(await codes({ global: true })).not.toContain("DR003");
    await install(["beta"], { description: "project beta", root: path.join(sb.project, ".cursor/skills") });
    await install(["beta"], { description: "global beta", root: path.join(sb.userHome, ".claude/skills") });
    expect(await codes({ global: true })).not.toContain("DR003");
  });

  it("DR004 counts one skill installed in two environments once", async () => {
    await fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), { environments: ["claude", "cursor"], skills: [] });
    const names = Array.from({ length: 10 }, (_, i) => `big-${i}`);
    for (const dir of [".claude/skills", ".cursor/skills"]) {
      await install(names, { description: "z".repeat(550), root: path.join(sb.project, dir) });
    }
    // 10 x 550 = 5500 once, 11000 if each copy were counted: over the 8000 budget only when double-counted.
    expect((await runDoctor(sb.project)).findings.filter((f) => f.code === "DR004")).toEqual([]);
  });

  it("DR004 flags a long description and the total budget", async () => {
    await install(["short"], { description: "x".repeat(600) });
    expect(await codes()).not.toContain("DR004");
    await install(["long"], { description: "x".repeat(601) });
    expect((await codes()).filter((c) => c === "DR004")).toHaveLength(1);
    await install(Array.from({ length: 14 }, (_, i) => `s${i}`), { description: "y".repeat(600) });
    const messages = (await runDoctor(sb.project)).findings.filter((f) => f.code === "DR004").map((f) => f.message);
    expect(messages.some((m) => m.includes("add up"))).toBe(true);
  });

  it("DR004 ignores manual-only skills", async () => {
    await install(["long"], { description: "x".repeat(900), manual: true });
    expect(await codes()).not.toContain("DR004");
  });

  it("DR005 lists external model-invocable skills once, only with a front door", async () => {
    await install(["extra-one", "extra-two"]);
    expect(await codes()).not.toContain("DR005");
    await install(["poteto-mode"]);
    const findings = (await runDoctor(sb.project)).findings.filter((f) => f.code === "DR005");
    expect(findings).toHaveLength(1);
    expect(findings[0].level).toBe("info");
    expect(findings[0].skills).toEqual(["extra-one", "extra-two"]);
  });

  it("DR005 skips built-in and manual-only skills", async () => {
    await fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [{ registry: "linhvuquach/ai-devkit-buddy", name: "builtin" }],
    });
    await install(["poteto-mode", "builtin"]);
    await install(["quiet"], { manual: true });
    expect(await codes()).not.toContain("DR005");
  });

  it("DR005 skips what a preset leaves model-invocable, from that preset's registry only", async () => {
    const record = (registry: string) =>
      fs.writeJson(path.join(sb.project, ".ai-devkit-buddy.json"), {
        environments: ["claude"],
        skills: [{ registry, name: "tdd" }],
      });
    await install(["dev-lifecycle", "poteto-mode", "tdd"]);
    await record("codeaholicguy/ai-devkit");
    expect((await runDoctor(sb.project)).findings.find((f) => f.code === "DR005")?.skills).toBeUndefined();
    await record("someone/else");
    expect((await runDoctor(sb.project)).findings.find((f) => f.code === "DR005")?.skills).toEqual(["tdd"]);
  });

  it("DR006 flags both policies", async () => {
    await install(["stack-policy"]);
    expect(await codes()).not.toContain("DR006");
    await install(["pstack-ai-devkit"]);
    expect(await codes()).toContain("DR006");
  });

  it("reads symlinked skill folders", async () => {
    await install(["poteto-mode"], { root: path.join(sb.root, "elsewhere") });
    await install(["ask-matt"]);
    await fs.ensureSymlink(path.join(sb.root, "elsewhere/poteto-mode"), path.join(sb.project, ".claude/skills/poteto-mode"));
    expect(await codes()).toContain("DR001");
  });
});

describe("harness support", () => {
  it("reports support per playbook and accepts the claude alias", async () => {
    const report = await runDoctor(sb.project, { harness: "claude", capabilitiesFile: capFile });
    expect(report.support?.harness).toBe("claude-code");
    expect(report.support?.pstack).toEqual({ version: "1.2.3", commit: "abc123" });
    expect(report.support?.playbooks.map((p) => [p.playbook, p.level])).toEqual([
      ["alpha", "full"],
      ["beta", "partial"],
      ["gamma", "unsupported"],
    ]);
  });

  it("works for cursor and without a config", async () => {
    await fs.remove(path.join(sb.project, ".ai-devkit-buddy.json"));
    const report = await runDoctor(sb.project, { harness: "cursor", capabilitiesFile: capFile });
    expect(report.findings[0].code).toBe("DR000");
    expect(report.support?.playbooks.every((p) => p.level === "full")).toBe(true);
  });

  it("rejects an unknown harness", async () => {
    await expect(runDoctor(sb.project, { harness: "codex", capabilitiesFile: capFile })).rejects.toThrow(/Unknown harness/);
  });
});

describe("doctor command", () => {
  it("prints only JSON with --json", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await install(["poteto-mode", "ask-matt"]);
    await doctor({ json: true }, sb.project);
    expect(log).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    const parsed = JSON.parse(log.mock.calls[0][0] as string);
    expect(parsed.findings[0].code).toBe("DR001");
    expect(parsed.support).toBeUndefined();
  });

  it("sets exitCode only for errors; unsupported playbooks do not count", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await install(["poteto-mode"]);
    await doctor({}, sb.project);
    expect(process.exitCode).toBeUndefined();
    await install(["ask-matt"]);
    await doctor({}, sb.project);
    expect(process.exitCode).toBe(1);
  });

  it("prints the support table and a success line when clean", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { runDoctor: run } = await import("./doctor.service");
    const { renderReport } = await import("./doctor.render");
    renderReport(await run(sb.project, { harness: "claude-code", capabilitiesFile: capFile }));
    const out = log.mock.calls.map((c) => c[0]).join("\n");
    expect(out).toContain("No collisions found.");
    expect(out).toContain("pstack 1.2.3");
    expect(out).toContain("gamma");
    expect(out).toContain("1 full, 1 partial, 1 unsupported");
  });
});
