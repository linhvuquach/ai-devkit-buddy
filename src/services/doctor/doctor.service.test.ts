import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { createSandbox, type Sandbox } from "../../test-helpers";
import { diagnose } from "./doctor.service";

let sandbox: Sandbox;
beforeEach(async () => {
  sandbox = await createSandbox();
});

async function skill(folder: string, frontmatter: string, dir = ".claude/skills") {
  await fs.outputFile(path.join(sandbox.project, dir, folder, "SKILL.md"), `---\n${frontmatter}\n---\n`);
}
const ok = (name: string) => `name: ${name}\ndescription: Does ${name}.`;
const codes = async () => (await diagnose(sandbox.project)).findings.map((f) => `${f.level} ${f.code}`);

describe("diagnose", () => {
  it("is clean for healthy skills", async () => {
    await skill("alpha", ok("alpha"));
    expect(await diagnose(sandbox.project)).toEqual({ checked: 1, findings: [] });
  });

  it("errors on two auto-invocable routers", async () => {
    await skill("dev-lifecycle", ok("dev-lifecycle"));
    await skill("using-agent-skills", ok("using-agent-skills"));
    expect(await codes()).toEqual(["error multiple-routers"]);
  });

  it("ignores manual-only skills when counting routers and TDD policies", async () => {
    await skill("dev-lifecycle", ok("dev-lifecycle"));
    await skill("poteto-mode", `${ok("poteto-mode")}\ndisable-model-invocation: true`);
    await skill("tdd", ok("tdd"));
    await skill("test-driven-development", `${ok("test-driven-development")}\ndisable-model-invocation: true`);
    expect(await codes()).toEqual([]);
  });

  it("warns on two TDD skills", async () => {
    await skill("tdd", ok("tdd"));
    await skill("test-driven-development", ok("test-driven-development"));
    expect(await codes()).toEqual(["warning multiple-tdd"]);
  });

  it("errors on two folders declaring the same name", async () => {
    await skill("alpha", ok("alpha"));
    await skill("alpha-copy", ok("alpha"));
    expect(await codes()).toEqual(["error duplicate-name", "warning name-mismatch"]);
  });

  it("warns on a missing or oversized description", async () => {
    await skill("alpha", "name: alpha");
    await skill("beta", `name: beta\ndescription: ${"x".repeat(1025)}`);
    expect(await codes()).toEqual(["warning no-description", "warning long-description"]);
  });

  it("errors on a broken link, bad frontmatter and a configured skill that is missing", async () => {
    await fs.ensureDir(path.join(sandbox.project, ".claude/skills"));
    await fs.symlink(path.join(sandbox.root, "gone"), path.join(sandbox.project, ".claude/skills/broken"));
    await skill("bad", "name: [unclosed");
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [{ registry: "o/r", name: "absent" }],
    });
    expect((await codes()).sort()).toEqual(["error missing-skill", "error unreadable", "error unreadable"]);
  });

  it("checks each environment on its own", async () => {
    await skill("alpha", ok("alpha"), ".claude/skills");
    await skill("alpha", ok("alpha"), ".cursor/skills");
    expect(await diagnose(sandbox.project)).toEqual({ checked: 2, findings: [] });
  });
});
