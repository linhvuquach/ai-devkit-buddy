import fs from "fs-extra";
import path from "path";
import { pathToFileURL } from "url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGitRegistry, createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { runDoctor } from "../doctor/doctor.service";
import { lockProject } from "../lock/lock.service";
import { removeSkill } from "../skill/installer/installer.service";
import { ensureAiDevkitEnvironments } from "../preset/ai-devkit-config";
import { STACK_BLOCK_START } from "../stack/types";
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

  const beta = () => path.join(sandbox.project, ".claude/skills/beta");
  const ignoreFile = () => path.join(sandbox.project, ".claude/skills/.gitignore");

  /** What a clone holds when a teammate committed their links. */
  async function commitForeignLink() {
    await fs.remove(beta());
    await fs.ensureDir(path.dirname(beta()));
    await fs.symlink("/nonexistent/teammate/.ai-devkit-buddy/skills-cache/me/reg/skills/beta", beta());
  }

  it("repairs a broken link into someone else's cache, with or without a lockfile", async () => {
    await commitForeignLink();
    expect((await installFromConfig({ projectDir: sandbox.project })).failures).toEqual([]);
    expect(await fs.pathExists(path.join(beta(), "SKILL.md"))).toBe(true);

    await lockProject(sandbox.project);
    await commitForeignLink();
    const report = await installFromConfig({ projectDir: sandbox.project });
    expect(report.failures).toEqual([]);
    expect(report.results.filter((result) => result.action === "conflict")).toEqual([]);
    expect(await fs.pathExists(path.join(beta(), "SKILL.md"))).toBe(true);
  });

  it("leaves other broken links alone", async () => {
    await fs.ensureDir(path.dirname(beta()));
    await fs.symlink("/nonexistent/my-own-skills/beta", beta());
    await installFromConfig({ projectDir: sandbox.project });
    expect(await fs.readlink(beta())).toBe("/nonexistent/my-own-skills/beta");
  });

  it("gitignores cache links only, keeping the user's lines", async () => {
    const source = path.join(sandbox.root, "bundled-like");
    await fs.outputFile(ignoreFile(), "mine\n");
    await fs.writeJson(path.join(sandbox.project, ".ai-devkit-buddy.json"), {
      environments: ["claude"],
      skills: [{ registry: "me/git", name: "gamma" }],
      registries: { "me/git": "git+" + pathToFileURL(await createGitRegistry(source, ["gamma"])).href },
    });

    await installFromConfig({ projectDir: sandbox.project });
    await installFromConfig({ projectDir: sandbox.project });
    const ignored = await fs.readFile(ignoreFile(), "utf8");
    expect(ignored.startsWith("mine\n# ai-devkit-buddy")).toBe(true);
    expect(ignored.match(/^\/gamma$/gm)).toHaveLength(1);

    await removeSkill("gamma", { projectDir: sandbox.project });
    expect(await fs.readFile(ignoreFile(), "utf8")).toBe("mine\n");
  });

  it("is flagged by doctor while a link is broken", async () => {
    await installFromConfig({ projectDir: sandbox.project });
    await commitForeignLink();
    const { findings } = await runDoctor(sandbox.project);
    expect(findings.find((finding) => finding.code === "DR007")).toMatchObject({ level: "error", skills: ["beta"] });
  });
});

describe("ai-devkit and pstack visibility", () => {
  const configFile = () => path.join(sandbox.project, ".ai-devkit.json");

  it("creates .ai-devkit.json, then only adds missing environments", async () => {
    expect(await ensureAiDevkitEnvironments(sandbox.project, ["claude"])).toBe("created");
    await fs.writeJson(configFile(), { environments: ["claude"], phases: ["testing"] });
    expect(await ensureAiDevkitEnvironments(sandbox.project, ["claude", "cursor"])).toBe("updated");
    expect(await fs.readJson(configFile())).toEqual({ environments: ["claude", "cursor"], phases: ["testing"] });
    expect(await ensureAiDevkitEnvironments(sandbox.project, ["claude"])).toBe("unchanged");
    await fs.writeFile(configFile(), "{ not json");
    expect(await ensureAiDevkitEnvironments(sandbox.project, ["claude"])).toBe("unreadable");
    expect(await fs.readFile(configFile(), "utf8")).toBe("{ not json");
  });

  it("warns until pstack is both installed and enabled for the project", async () => {
    vi.stubEnv("CLAUDE_CONFIG_DIR", path.join(sandbox.userHome, ".claude"));
    await installFromConfig({ projectDir: sandbox.project });
    await fs.writeFile(path.join(sandbox.project, "CLAUDE.md"), `${STACK_BLOCK_START}\n`);
    const warned = async () => (await runDoctor(sandbox.project)).findings.some((finding) => finding.code === "DR008");

    await fs.outputJson(path.join(sandbox.userHome, ".claude/plugins/installed_plugins.json"), {
      plugins: { "pstack@cursor-plugins": [{ scope: "project", projectPath: "/elsewhere" }] },
    });
    expect(await warned()).toBe(true);
    await fs.outputJson(path.join(sandbox.project, ".claude/settings.json"), {
      enabledPlugins: { "pstack@cursor-plugins": true },
    });
    // Enabled by committed settings, but the only install belongs to another project.
    expect(await warned()).toBe(true);
    await fs.outputJson(path.join(sandbox.userHome, ".claude/plugins/installed_plugins.json"), {
      plugins: { "pstack@cursor-plugins": [{ scope: "project", projectPath: sandbox.project }] },
    });
    expect(await warned()).toBe(false);
    vi.unstubAllEnvs();
  });
});
