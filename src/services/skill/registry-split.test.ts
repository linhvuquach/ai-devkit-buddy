import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_SKILL_REGISTRY, LEARNING_SKILL_REGISTRY, MOVED_TO_LEARNING } from "../../constants";
import { createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { installFromConfig } from "../install/install.service";
import { addSkills } from "./installer/installer.service";
import { registryCacheDir } from "./registry/registry-source";
import { discoverRegistrySkills, resolveContainedSkill } from "./registry/registry-discovery";
import { getBuiltinSkills, getLearningSkills } from "./skill-builtins";

let sandbox: Sandbox;
beforeEach(async () => {
  sandbox = await createSandbox();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("learning registry split", () => {
  it("lists every moved skill in the learning registry and none in the built-ins", async () => {
    const learning = (await getLearningSkills()).map((skill) => skill.name);
    const builtins = (await getBuiltinSkills()).map((skill) => skill.name);
    expect(learning).toEqual([...MOVED_TO_LEARNING].sort());
    expect(builtins.filter((name) => MOVED_TO_LEARNING.includes(name))).toEqual([]);
  });

  it("redirects an old built-in reference and rewrites its config record", async () => {
    const file = path.join(sandbox.project, ".ai-devkit-buddy.json");
    await fs.writeJson(file, {
      environments: ["claude"],
      skills: [{ registry: BUILTIN_SKILL_REGISTRY, name: "tech-interviewer", mode: "copy" }],
    });

    const results = await addSkills(BUILTIN_SKILL_REGISTRY, ["tech-interviewer"], {
      projectDir: sandbox.project,
    });

    expect(results.map((r) => r.registry)).toEqual([LEARNING_SKILL_REGISTRY]);
    const config = await fs.readJson(file);
    expect(config.skills.filter((s: { name: string }) => s.name === "tech-interviewer")).toEqual([
      { registry: LEARNING_SKILL_REGISTRY, name: "tech-interviewer", mode: "copy" },
    ]);
  });
});

describe("retired skills", () => {
  it("drops the record and our dead link, keeps a real folder, and still installs the rest", async () => {
    const file = path.join(sandbox.project, ".ai-devkit-buddy.json");
    const link = path.join(sandbox.project, ".claude/skills/repo-onboarding");
    const copy = path.join(sandbox.project, ".claude/skills/pstack-ai-devkit");
    await fs.ensureDir(path.dirname(link));
    await fs.symlink(path.join(registryCacheDir(BUILTIN_SKILL_REGISTRY), "skills/repo-onboarding"), link, "dir");
    await fs.outputFile(path.join(copy, "SKILL.md"), "mine");
    await fs.writeJson(file, {
      environments: ["claude"],
      skills: ["repo-onboarding", "pstack-ai-devkit", "tech-interviewer"].map((name) => ({ registry: BUILTIN_SKILL_REGISTRY, name })),
    });

    expect((await installFromConfig({ projectDir: sandbox.project })).failures).toEqual([]);

    expect(await fs.lstat(link).catch(() => null)).toBeNull();
    expect(await fs.pathExists(path.join(copy, "SKILL.md"))).toBe(true);
    expect((await fs.readJson(file)).skills).toEqual([{ registry: LEARNING_SKILL_REGISTRY, name: "tech-interviewer" }]);
    expect(await fs.pathExists(path.join(sandbox.project, ".claude/skills/tech-interviewer/SKILL.md"))).toBe(true);
  });
});

describe("nested registry layout", () => {
  it("finds skills one category deep, preferring a flat skill of the same name", async () => {
    const root = path.join(sandbox.root, "nested");
    await writeSkill(root, "flat");
    await writeSkill(path.join(root, "skills", "eng", "x"), "unused");
    await fs.outputFile(path.join(root, "skills", "eng", "tdd", "SKILL.md"), "---\nname: tdd\ndescription: d\n---\n");
    await fs.outputFile(path.join(root, "skills", "eng", "flat", "SKILL.md"), "---\nname: flat\ndescription: nested\n---\n");

    expect((await discoverRegistrySkills(root)).map((skill) => skill.name)).toEqual(["flat", "tdd"]);
    expect((await resolveContainedSkill(root, "tdd"))?.dir).toBe(path.join(root, "skills", "eng", "tdd"));
    expect((await resolveContainedSkill(root, "flat"))?.dir).toBe(path.join(root, "skills", "flat"));
  });

  it("refuses a nested skill that links outside the registry", async () => {
    const root = path.join(sandbox.root, "escape");
    const outside = path.join(sandbox.root, "outside");
    await fs.outputFile(path.join(outside, "SKILL.md"), "---\nname: evil\ndescription: d\n---\n");
    await fs.ensureDir(path.join(root, "skills", "eng"));
    await fs.symlink(outside, path.join(root, "skills", "eng", "evil"), "dir");

    expect(await resolveContainedSkill(root, "evil")).toBeNull();
    expect(await discoverRegistrySkills(root)).toEqual([]);
  });
});

describe("a skipped skill", () => {
  it("is not recorded a second time under another registry", async () => {
    for (const id of ["one", "two"]) await writeSkill(path.join(sandbox.root, id), "shared");
    const file = path.join(sandbox.project, ".ai-devkit-buddy.json");
    await fs.writeJson(file, {
      environments: ["claude"],
      skills: [],
      registries: { "me/one": path.join(sandbox.root, "one"), "me/two": path.join(sandbox.root, "two") },
    });

    await addSkills("me/one", ["shared"], { projectDir: sandbox.project });
    const [second] = await addSkills("me/two", ["shared"], { projectDir: sandbox.project });

    expect(second.action).toBe("skipped");
    expect((await fs.readJson(file)).skills).toEqual([{ registry: "me/one", name: "shared" }]);
  });
});
