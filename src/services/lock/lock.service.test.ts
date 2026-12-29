import fs from "fs-extra";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { CONFIG_FILE, LOCK_FILE, skillCacheDir } from "../../constants";
import { commitSkill, createGitRegistry, createSandbox, git, writeSkill, type Sandbox } from "../../test-helpers";
import type { SkillRef } from "../../types";
import { ValidationError } from "../../util/errors";
import { installFromConfig } from "../install/install.service";
import { lockProject } from "./lock.service";
import { readLockfile } from "./lockfile";

let sandbox: Sandbox;
let registry: string;
let source: string;

beforeEach(async () => {
  sandbox = await createSandbox();
  registry = await createGitRegistry(path.join(sandbox.root, "reg"), ["alpha", "beta"]);
  source = `git+file://${registry}`;
  await configure(sandbox.project, [{ registry: "me/reg", name: "alpha" }]);
});

async function configure(project: string, skills: SkillRef[], from = source) {
  await fs.outputJson(path.join(project, CONFIG_FILE), {
    environments: ["claude"],
    skills,
    registries: { "me/reg": from },
  });
}

const install = (project = sandbox.project) => installFromConfig({ projectDir: project });
const target = (name = "alpha", project = sandbox.project) => path.join(project, ".claude/skills", name);
const skillText = (name = "alpha", project = sandbox.project) =>
  fs.readFile(path.join(target(name, project), "SKILL.md"), "utf8");
const head = () => git(registry, "rev-parse", "HEAD");

describe("lockfile", () => {
  it("installs the pinned commit after upstream moves, until --update", async () => {
    await lockProject(sandbox.project);
    const first = head();
    await commitSkill(registry, "alpha", "second version");

    expect((await install()).failures).toEqual([]);
    expect(await skillText()).not.toContain("second version");

    // A plain lock keeps the pin.
    await lockProject(sandbox.project);
    expect((await readLockfile(sandbox.project))!.skills[0].commit).toBe(first);

    const report = await lockProject(sandbox.project, { update: true });
    expect(report.updated.map((e) => e.commit)).toEqual([head()]);
    expect((await install()).results.map((r) => r.action)).toEqual(["symlinked"]);
    expect(await skillText()).toContain("second version");
    expect((await install()).results.map((r) => r.action)).toEqual(["skipped"]);
  });

  it("adds new skills and drops removed ones, leaving other pins alone", async () => {
    await lockProject(sandbox.project);
    const first = head();
    await commitSkill(registry, "beta", "second version");
    await configure(sandbox.project, [
      { registry: "me/reg", name: "alpha" },
      { registry: "me/reg", name: "beta" },
    ]);
    await lockProject(sandbox.project);
    expect((await readLockfile(sandbox.project))!.skills.map((e) => e.commit)).toEqual([first, head()]);

    await configure(sandbox.project, [{ registry: "me/reg", name: "beta" }]);
    expect((await lockProject(sandbox.project)).removed.map((e) => e.name)).toEqual(["alpha"]);
  });

  it("keeps two projects on different commits, and the shared checkout does not move them", async () => {
    const other = path.join(sandbox.root, "other");
    await configure(other, [{ registry: "me/reg", name: "alpha" }]);
    await lockProject(sandbox.project);
    await commitSkill(registry, "alpha", "second version");
    await lockProject(other);

    await install();
    await install(other);
    expect(await skillText()).not.toContain("second version");
    expect(await skillText("alpha", other)).toContain("second version");

    // An unlocked project updates the shared checkout.
    const unlocked = path.join(sandbox.root, "unlocked");
    await configure(unlocked, [{ registry: "me/reg", name: "alpha" }]);
    await install(unlocked);
    await commitSkill(registry, "alpha", "third version");
    await install(unlocked);
    expect(await skillText()).not.toContain("version");
    expect(await skillText("alpha", other)).toContain("second version");
  });

  it("relinks a link into the shared cache to the pin", async () => {
    await install();
    const shared = await fs.readlink(target());
    await lockProject(sandbox.project);
    expect((await install()).results.map((r) => r.action)).toEqual(["symlinked"]);
    expect(await fs.readlink(target())).not.toBe(shared);
    expect(await fs.readlink(target())).toContain(path.join(skillCacheDir(), ".pins"));
  });

  it("never removes a real directory or a user-made link", async () => {
    await lockProject(sandbox.project);
    await writeSkill(path.join(sandbox.root, "mine"), "alpha", "mine");
    const mine = path.join(sandbox.root, "mine/skills/alpha");

    await fs.ensureDir(path.dirname(target()));
    await fs.symlink(mine, target(), "dir");
    expect((await install()).results.map((r) => r.action)).toEqual(["conflict"]);
    expect(await fs.readlink(target())).toBe(mine);

    await fs.unlink(target());
    await fs.copy(mine, target());
    expect((await install()).results.map((r) => r.action)).toEqual(["conflict"]);
    expect(await skillText()).toContain("mine");
  });

  it("hashes the source for manualOnly copies and accepts its own copy on re-run", async () => {
    await configure(sandbox.project, [{ registry: "me/reg", name: "alpha", manualOnly: true }]);
    await lockProject(sandbox.project);
    expect((await install()).results.map((r) => r.action)).toEqual(["copied"]);
    expect(await skillText()).toContain("disable-model-invocation: true");
    const again = await install();
    expect(again.failures).toEqual([]);
    expect(again.results.map((r) => r.action)).toEqual(["skipped"]);
  });

  it("reports an integrity mismatch and still installs the other skills", async () => {
    await configure(sandbox.project, [
      { registry: "me/reg", name: "alpha" },
      { registry: "me/reg", name: "beta" },
    ]);
    await lockProject(sandbox.project);
    const file = path.join(sandbox.project, LOCK_FILE);
    const lock = await fs.readJson(file);
    lock.skills[0].integrity = `sha256-${"0".repeat(64)}`;
    await fs.writeJson(file, lock);

    const report = await install();
    expect(report.failures).toEqual([expect.objectContaining({ names: ["alpha"] })]);
    expect(report.failures[0].error).toContain("Integrity mismatch");
    expect(await fs.pathExists(target("alpha"))).toBe(false);
    expect(await fs.pathExists(target("beta"))).toBe(true);
  });

  it("checks local registries by content, without a commit", async () => {
    const local = path.join(sandbox.root, "local");
    await writeSkill(local, "alpha");
    await configure(sandbox.project, [{ registry: "me/reg", name: "alpha" }], local);
    await lockProject(sandbox.project);
    expect((await readLockfile(sandbox.project))!.skills[0].commit).toBeUndefined();
    expect((await install()).failures).toEqual([]);

    await writeSkill(local, "alpha", "edited");
    await lockProject(sandbox.project);
    expect((await install()).failures[0].error).toContain("Integrity mismatch");
    await lockProject(sandbox.project, { update: true });
    expect((await install()).failures).toEqual([]);
  });

  it("installs skills missing from the lock as usual", async () => {
    await lockProject(sandbox.project);
    await configure(sandbox.project, [
      { registry: "me/reg", name: "alpha" },
      { registry: "me/reg", name: "beta" },
    ]);
    const report = await install();
    expect(report.failures).toEqual([]);
    expect(await fs.readlink(target("beta"))).not.toContain(".pins");
  });

  it("changes nothing without a lockfile", async () => {
    await install();
    const link = await fs.readlink(target());
    expect(link).toBe(path.join(skillCacheDir(), "me/reg/skills/alpha"));
    await commitSkill(registry, "alpha", "second version");
    expect((await install()).results.map((r) => r.action)).toEqual(["skipped"]);
    expect(await skillText()).toContain("second version");
    expect(await fs.pathExists(path.join(sandbox.project, LOCK_FILE))).toBe(false);
    expect(await fs.pathExists(path.join(skillCacheDir(), ".pins"))).toBe(false);
  });

  it.each([
    ["option-like commit", { commit: "--upload-pack=touch pwned" }],
    ["short commit", { commit: "abc123" }],
    ["bad integrity", { integrity: "sha256-zz" }],
    ["bad name", { name: "../x" }],
    ["unknown key", { extra: 1 }],
  ])("rejects a lockfile with %s", async (_, patch) => {
    const entry = { registry: "me/reg", name: "alpha", commit: head(), integrity: `sha256-${"0".repeat(64)}` };
    await fs.writeJson(path.join(sandbox.project, LOCK_FILE), { version: 1, skills: [{ ...entry, ...patch }] });
    await expect(install()).rejects.toThrow(ValidationError);
    await expect(lockProject(sandbox.project)).rejects.toThrow(ValidationError);
  });
});
