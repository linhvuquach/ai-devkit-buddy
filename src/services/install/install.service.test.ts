import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { installFromConfig } from "./install.service";

let sandbox: Sandbox;

beforeEach(async () => {
  sandbox = await createSandbox();
  const registry = path.join(sandbox.root, "reg");
  await writeSkill(registry, "alpha");
  await writeSkill(registry, "beta");
  await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
    environments: ["claude"],
    skills: [
      { registry: "me/reg", name: "alpha", mode: "copy", manualOnly: true },
      { registry: "me/reg", name: "beta" },
    ],
    registries: { "me/reg": registry },
  });
});

describe("installFromConfig", () => {
  it("replays manualOnly entries as patched copies and others as links", async () => {
    const report = await installFromConfig({ projectDir: sandbox.project });
    expect(report.failures).toEqual([]);

    const alpha = path.join(sandbox.project, ".claude/skills/alpha");
    const beta = path.join(sandbox.project, ".claude/skills/beta");
    expect((await fs.lstat(alpha)).isSymbolicLink()).toBe(false);
    expect(await fs.readFile(path.join(alpha, "SKILL.md"), "utf8")).toContain("disable-model-invocation: true");
    expect((await fs.lstat(beta)).isSymbolicLink()).toBe(true);
  });
});
