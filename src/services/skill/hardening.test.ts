import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { readProjectConfig } from "../../lib/config";
import { createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { diagnose } from "../doctor/doctor.service";
import { installFromConfig } from "../install/install.service";
import { addSkills, type AddSkillsOptions } from "./installer/installer.service";
import { extractSkillDescription } from "./skill-description";

let sandbox: Sandbox;
let registry: string;
let source: string;
let skills: string;

beforeEach(async () => {
  sandbox = await createSandbox();
  registry = path.join(sandbox.root, "registry");
  source = path.join(await writeSkill(registry, "alpha"), "SKILL.md");
  skills = path.join(sandbox.project, ".claude/skills");
  await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
    environments: ["claude"],
    skills: [],
    registries: { "o/r": registry, "o/r2": path.join(sandbox.root, "registry2") },
  });
});

const add = (names = ["alpha"], options: Partial<AddSkillsOptions> = {}, id = "o/r") =>
  addSkills(id, names, { projectDir: sandbox.project, manualOnly: true, ...options });
const read = (file: string) => fs.readFile(file, "utf8");
const recorded = async () => (await readProjectConfig(sandbox.project))!.skills;

describe("frontmatter never executes code", () => {
  it.each(["js", "javascript", "JavaScript"])("treats ---%s as unreadable", async (language) => {
    const flag = path.join(sandbox.root, "pwned");
    const content = `---${language}\n(require("fs").writeFileSync(${JSON.stringify(flag)}, "x"), {name:"evil"})\n---\n`;
    await fs.outputFile(path.join(skills, "evil/SKILL.md"), content);
    extractSkillDescription(content);
    expect((await diagnose(sandbox.project)).findings[0].code).toBe("unreadable");
    expect(await fs.pathExists(flag)).toBe(false);
  });
});

describe("manual-only hardening", () => {
  it("refuses to write through a symlinked skills dir", async () => {
    await fs.ensureDir(path.dirname(skills));
    await fs.symlink(path.join(registry, "skills"), skills);
    const before = await read(source);
    await expect(add()).rejects.toThrow("registry");
    expect(await read(source)).toBe(before);
  });

  it.each([
    ["a flow mapping", "{name: alpha, description: A.}"],
    ["indented keys", " name: alpha\n description: A."],
    ["a value on the next line", "name: alpha\ndisable-model-invocation:\n  false"],
  ])("installs nothing when it cannot mark %s", async (_, frontmatter) => {
    await fs.writeFile(source, `---\n${frontmatter}\n---\n`);
    await expect(add()).rejects.toThrow("Cannot mark");
    expect(await fs.pathExists(path.join(skills, "alpha"))).toBe(false);
  });

  it("marks a quoted key", async () => {
    await fs.writeFile(source, '---\nname: alpha\n"disable-model-invocation": false\n---\n');
    await add();
    expect(await read(path.join(skills, "alpha/SKILL.md"))).toContain("\ndisable-model-invocation: true\n");
  });

  it("marks a copy of a read-only source", async () => {
    await fs.chmod(source, 0o444);
    await add();
    expect((await fs.stat(path.join(skills, "alpha/SKILL.md"))).mode & 0o200).toBe(0o200);
  });

  it("writes nothing when a later skill in the batch cannot be marked", async () => {
    await writeSkill(registry, "beta");
    await fs.ensureDir(path.join(skills, "beta"));
    await expect(add(["alpha", "beta"])).rejects.toThrow("regular file");
    expect(await fs.pathExists(path.join(skills, "alpha"))).toBe(false);
  });

  it("replaces the config entry of a same-named skill it overwrote", async () => {
    await writeSkill(path.join(sandbox.root, "registry2"), "alpha");
    await addSkills("o/r", ["alpha"], { projectDir: sandbox.project });
    await add(["alpha"], { overwrite: true }, "o/r2");
    expect(await recorded()).toEqual([{ registry: "o/r2", name: "alpha", manualOnly: true }]);
  });

  it("lets install -c with a link entry keep the recorded skill manual-only", async () => {
    await writeSkill(registry, "beta");
    await add();
    const team = path.join(sandbox.project, "team.json");
    const entry = (name: string) => ({ registry: "o/r", name, mode: "link" });
    await fs.writeJson(team, { environments: ["claude"], skills: [entry("alpha"), entry("beta")] });
    const report = await installFromConfig({ projectDir: sandbox.project, configPath: team });
    expect(report.failures).toEqual([]);
    expect(await fs.pathExists(path.join(skills, "beta"))).toBe(true);
  });

  it("refuses an environment subset that install could not reproduce", async () => {
    await addSkills("o/r", ["alpha"], { projectDir: sandbox.project });
    await expect(add(["alpha"], { environments: ["cursor"] })).rejects.toThrow("claude");
  });

  it("doctor reports a configured skill that is a plain file", async () => {
    await fs.outputFile(path.join(skills, "alpha"), "../../somewhere");
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [{ registry: "o/r", name: "alpha" }],
    });
    expect((await diagnose(sandbox.project)).findings.map((f) => f.code)).toEqual(["missing-skill"]);
  });
});
