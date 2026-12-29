import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_SKILL_REGISTRY, LEARNING_SKILL_REGISTRY } from "../constants";
import { createGitRegistry, createSandbox, commitSkill, git, writeSkill, type Sandbox } from "../test-helpers";
import { matchLine } from "./gate/rules";
import { resolveBase, scanDiff } from "./gate/scan";
import { installFromConfig } from "./install/install.service";
import { lockProject } from "./lock/lock.service";
import { addSkills } from "./skill/installer/installer.service";
import { prepareRegistry, registryCacheDir } from "./skill/registry/registry-source";
import { getBuiltinSkills } from "./skill/skill-builtins";
import { discoverRegistrySkills } from "./skill/registry/registry-discovery";
import { TEMPLATES_ROOT } from "../constants";

let sandbox: Sandbox;
beforeEach(async () => {
  sandbox = await createSandbox();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

/** A project as the previous release left it: linked into the built-in cache, which held the skill. */
async function installedBeforeSplit(name: string): Promise<string> {
  const cached = path.join(registryCacheDir(BUILTIN_SKILL_REGISTRY), "skills", name);
  await fs.outputFile(path.join(cached, "SKILL.md"), "old");
  const link = path.join(sandbox.project, ".claude", "skills", name);
  await fs.ensureDir(path.dirname(link));
  await fs.symlink(cached, link, "dir");
  await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
    environments: ["claude"],
    skills: [{ registry: BUILTIN_SKILL_REGISTRY, name }],
  });
  return link;
}

describe("upgrading across the learning split", () => {
  it("keeps the old link alive when the built-in cache is rebuilt, without listing the skill", async () => {
    const link = await installedBeforeSplit("tech-interviewer");

    const root = await prepareRegistry(BUILTIN_SKILL_REGISTRY, { kind: "bundled", path: TEMPLATES_ROOT });

    expect(await fs.pathExists(path.join(link, "SKILL.md"))).toBe(true);
    const listed = (await discoverRegistrySkills(root)).map((skill) => skill.name);
    expect(listed).toEqual((await getBuiltinSkills()).map((skill) => skill.name));
  });

  it("moves the link to the learning registry on install", async () => {
    const link = await installedBeforeSplit("tech-interviewer");

    await installFromConfig({ projectDir: sandbox.project });

    expect(await fs.readlink(link)).toBe(
      path.join(registryCacheDir(LEARNING_SKILL_REGISTRY), "skills", "tech-interviewer")
    );
  });
});

describe("locked installs", () => {
  async function lockedCopy() {
    const origin = await createGitRegistry(path.join(sandbox.root, "origin"), ["demo"]);
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [],
      registries: { "me/git": `git+file://${origin}` },
    });
    await addSkills("me/git", ["demo"], { projectDir: sandbox.project, manualOnly: true });
    await lockProject(sandbox.project);
    await commitSkill(origin, "demo", "changed. Use when testing.");
    await lockProject(sandbox.project, { update: true });
    return path.join(sandbox.project, ".claude", "skills", "demo", "SKILL.md");
  }

  it("leaves a changed copy alone by default and replaces it with --overwrite", async () => {
    const file = await lockedCopy();

    const kept = await installFromConfig({ projectDir: sandbox.project });
    expect(kept.results.map((r) => r.action)).toEqual(["conflict"]);
    expect(await fs.readFile(file, "utf8")).not.toContain("changed.");

    const replaced = await installFromConfig({ projectDir: sandbox.project, overwrite: true });
    expect(replaced.results.map((r) => r.action)).toEqual(["copied"]);
    expect(await fs.readFile(file, "utf8")).toContain("changed.");
  });

  it("refuses to write a symlinked lockfile", async () => {
    await writeSkill(path.join(sandbox.root, "local"), "demo");
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), { environments: ["claude"], skills: [] });
    const outside = path.join(sandbox.root, "outside.json");
    await fs.symlink(outside, path.join(sandbox.project, ".ai-devkit-buddy.lock.json"));

    await expect(lockProject(sandbox.project)).rejects.toThrow("symlink");
    expect(await fs.pathExists(outside)).toBe(false);
  });
});

describe("gate", () => {
  it("ignores what the base branch gained after the branch forked", async () => {
    const repo = sandbox.project;
    git(repo, "init", "-q", "-b", "main");
    await fs.writeFile(path.join(repo, "a.js"), "1\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "base");
    git(repo, "checkout", "-qb", "feat");
    git(repo, "checkout", "-q", "main");
    await fs.writeFile(path.join(repo, "later.test.js"), "test()\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "later");
    git(repo, "checkout", "-q", "feat");

    expect(await scanDiff(repo, await resolveBase(repo, "main"))).toEqual([]);
  });

  it("covers focus aliases and expect-error without flagging doc comments", () => {
    expect(matchLine("fit('x', fn)", true)).toEqual(["focused-test"]);
    expect(matchLine("fdescribe('x', fn)", true)).toEqual(["focused-test"]);
    expect(matchLine("fit(model)", false)).toEqual([]);
    expect(matchLine("// @ts-expect-error", false)).toEqual(["ts-suppression"]);
    expect(matchLine("// @ts-expect-error", true)).toEqual([]);
    expect(matchLine(" * Use describe.only( to focus", true)).toEqual([]);
  });
});
