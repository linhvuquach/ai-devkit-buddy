import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { readProjectConfig } from "../../lib/config";
import { createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { installFromConfig } from "../install/install.service";
import { addSkills } from "./installer/installer.service";
import { markManualOnly } from "./skill-frontmatter";

describe("markManualOnly", () => {
  it("adds the key and keeps every other byte", () => {
    const source = '---\nname: a\ndescription: "x: y"\n---\n\n# A\n';
    expect(markManualOnly(source)).toBe('---\nname: a\ndescription: "x: y"\ndisable-model-invocation: true\n---\n\n# A\n');
  });
  it("replaces an explicit false and is idempotent", () => {
    const once = markManualOnly("---\nname: a\ndisable-model-invocation: false\n---\nbody\n");
    expect(once).toBe("---\nname: a\ndisable-model-invocation: true\n---\nbody\n");
    expect(markManualOnly(once)).toBe(once);
  });
  it("keeps CRLF line endings", () => {
    expect(markManualOnly("---\r\nname: a\r\n---\r\n")).toBe("---\r\nname: a\r\ndisable-model-invocation: true\r\n---\r\n");
  });
  it("finds frontmatter behind a BOM or after trailing spaces on the fence", () => {
    expect(markManualOnly("\uFEFF--- \nname: a\n---  \nbody\n")).toBe(
      "\uFEFF--- \nname: a\ndisable-model-invocation: true\n---  \nbody\n"
    );
  });
  it("creates frontmatter when there is none", () => {
    expect(markManualOnly("# A\n")).toBe("---\ndisable-model-invocation: true\n---\n\n# A\n");
  });
});

describe("skill add --manual-only", () => {
  let sandbox: Sandbox;
  let registry: string;
  let source: string;
  let target: string;

  beforeEach(async () => {
    sandbox = await createSandbox();
    registry = path.join(sandbox.root, "registry");
    source = path.join(await writeSkill(registry, "alpha"), "SKILL.md");
    target = path.join(sandbox.project, ".claude/skills/alpha");
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [],
      registries: { "o/r": registry },
    });
  });

  const read = (file: string) => fs.readFile(file, "utf8");
  const add = (options: object = {}) => addSkills("o/r", ["alpha"], { projectDir: sandbox.project, manualOnly: true, ...options });

  it("copies, patches the copy and leaves the registry source alone", async () => {
    const before = await read(source);
    await add();
    expect((await fs.lstat(target)).isDirectory()).toBe(true);
    expect(await read(path.join(target, "SKILL.md"))).toContain("disable-model-invocation: true");
    expect(await read(source)).toBe(before);
    expect((await readProjectConfig(sandbox.project))!.skills).toEqual([
      { registry: "o/r", name: "alpha", manualOnly: true },
    ]);
  });

  it("refuses link mode", async () => {
    await expect(add({ mode: "link" })).rejects.toThrow("--manual-only");
  });

  it("refuses link mode for a recorded manual-only skill before writing any other skill", async () => {
    await writeSkill(registry, "beta");
    await add();
    await expect(
      addSkills("o/r", ["beta", "alpha"], { projectDir: sandbox.project, mode: "link" })
    ).rejects.toThrow("--manual-only");
    expect(await fs.readdir(path.dirname(target))).toEqual(["alpha"]);
  });

  it("reports a conflict for an existing symlink and does not write through it", async () => {
    await addSkills("o/r", ["alpha"], { projectDir: sandbox.project });
    const before = await read(source);
    const results = await add();
    expect(results[0].action).toBe("conflict");
    expect(await read(source)).toBe(before);
    expect((await readProjectConfig(sandbox.project))!.skills[0].manualOnly).toBeUndefined();
  });

  it("does not write through a symlinked SKILL.md inside an existing directory", async () => {
    await fs.ensureDir(target);
    await fs.symlink(source, path.join(target, "SKILL.md"));
    const before = await read(source);
    await expect(add()).rejects.toThrow("regular file");
    expect(await read(source)).toBe(before);
  });

  it("reports an existing copy it had to patch as marked, then skipped", async () => {
    await addSkills("o/r", ["alpha"], { projectDir: sandbox.project, mode: "copy" });
    expect((await add())[0].action).toBe("marked");
    expect((await add())[0].action).toBe("skipped");
  });

  it("writes a config it can read back after replacing a --mode link install", async () => {
    await addSkills("o/r", ["alpha"], { projectDir: sandbox.project, mode: "link" });
    await add({ overwrite: true });
    expect((await readProjectConfig(sandbox.project))!.skills).toEqual([
      { registry: "o/r", name: "alpha", manualOnly: true },
    ]);
  });

  it("is reproduced by install from config", async () => {
    await add();
    await fs.remove(path.join(sandbox.project, ".claude"));
    const report = await installFromConfig({ projectDir: sandbox.project });
    expect(report.failures).toEqual([]);
    expect(await read(path.join(target, "SKILL.md"))).toContain("disable-model-invocation: true");
  });
});
