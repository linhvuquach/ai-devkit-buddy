import fs from "fs-extra";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { presetApply, presetList } from "../../commands/preset";
import { createSandbox, writeSkill, type Sandbox } from "../../test-helpers";
import { applyPreset, listPresets, loadPreset, planPreset } from "./preset.service";
import type { Preset } from "./preset.schema";

let sandbox: Sandbox;
let output: string[];

const preset: Preset = {
  name: "demo",
  description: "demo",
  skills: [
    { registry: "me/one", names: ["alpha"] },
    { registry: "me/two", names: ["beta"], manualOnly: true },
  ],
};

const configFile = () => path.join(sandbox.project, ".ai-devkit-buddy.json");
const readConfig = () => fs.readJson(configFile());
const installed = (name: string) => path.join(sandbox.project, ".claude/skills", name);

async function fakeRegistry(dir: string, names: string[]): Promise<string> {
  const root = path.join(sandbox.root, dir);
  await fs.ensureDir(path.join(root, "skills"));
  for (const name of names) await writeSkill(root, name);
  return root;
}

async function configure(registries: Record<string, string>, environments = ["claude"]) {
  await fs.writeJson(configFile(), { environments, skills: [], registries });
}

beforeEach(async () => {
  sandbox = await createSandbox();
  output = [];
  const capture = (line: unknown) => void output.push(String(line));
  vi.spyOn(console, "log").mockImplementation(capture);
  vi.spyOn(console, "warn").mockImplementation(capture);
  vi.spyOn(console, "error").mockImplementation(capture);
  await configure({ "me/one": await fakeRegistry("one", ["alpha"]), "me/two": await fakeRegistry("two", ["beta"]) });
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe("loadPreset", () => {
  it("loads from a folder and names what is available when unknown", async () => {
    const dir = path.join(sandbox.root, "presets");
    await fs.outputJson(path.join(dir, "demo.json"), preset);
    expect(await loadPreset("demo", dir)).toEqual(preset);
    expect((await listPresets(dir)).map((item) => item.name)).toEqual(["demo"]);
    await expect(loadPreset("../demo", dir)).rejects.toThrow(/Available: demo/);
  });

  it("reports invalid JSON with the file", async () => {
    const dir = path.join(sandbox.root, "presets");
    await fs.outputFile(path.join(dir, "bad.json"), "{");
    await expect(loadPreset("bad", dir)).rejects.toThrow(/bad\.json is not valid JSON/);
  });
});

describe("applyPreset", () => {
  it("installs every group and records ordinary skill entries", async () => {
    const report = await applyPreset(preset, sandbox.project, ["claude"]);

    expect(report.failures).toEqual([]);
    expect(report.results.map((result) => result.action)).toEqual(["symlinked", "copied"]);
    expect(await fs.readFile(path.join(installed("beta"), "SKILL.md"), "utf8")).toContain(
      "disable-model-invocation: true"
    );
    expect((await readConfig()).skills).toEqual([
      { registry: "me/one", name: "alpha" },
      { registry: "me/two", name: "beta", mode: "copy", manualOnly: true },
    ]);
  });

  it("keeps going when one registry fails and reports that group", async () => {
    const report = await applyPreset(
      { ...preset, skills: [{ registry: "me/gone", names: ["x"] }, ...preset.skills] },
      sandbox.project,
      ["claude"]
    );

    expect(report.failures).toMatchObject([{ registry: "me/gone", names: ["x"] }]);
    expect(report.results).toHaveLength(2);
  });
});

describe("planPreset", () => {
  it("writes nothing and marks installed and unknown entries", async () => {
    await fs.ensureDir(installed("alpha"));
    const before = await readConfig();

    const plan = await planPreset(
      { ...preset, skills: [...preset.skills, { registry: "me/gone", names: ["x"] }] },
      sandbox.project,
      ["claude"]
    );

    expect(plan.map((item) => item.action)).toEqual(["already-installed", "install", "unknown-registry"]);
    expect(await readConfig()).toEqual(before);
    expect(await fs.pathExists(installed("beta"))).toBe(false);
    expect(await fs.pathExists(path.join(sandbox.home, "skills-cache"))).toBe(false);
  });
});

describe("preset commands with the shipped preset", () => {
  /** Local stand-ins for the three real registries, so nothing touches the network. */
  async function fakeUpstreams(): Promise<Record<string, string>> {
    const shipped = await loadPreset("lifecycle-core");
    const names = new Map<string, string[]>();
    for (const group of shipped.skills) {
      names.set(group.registry, [...(names.get(group.registry) ?? []), ...group.names]);
    }
    const registries: Record<string, string> = {};
    for (const [id, skills] of names) registries[id] = await fakeRegistry(id.replace("/", "-"), skills);
    return registries;
  }

  it("lists it", async () => {
    await presetList();
    expect(output.join("\n")).toContain("lifecycle-core");
  });

  it("applies with --stack", async () => {
    await configure(await fakeUpstreams());

    await presetApply("lifecycle-core", { stack: true }, sandbox.project);

    expect(process.exitCode).toBeUndefined();
    expect(await fs.pathExists(path.join(installed("dev-lifecycle"), "SKILL.md"))).toBe(true);
    expect(await fs.readFile(path.join(sandbox.project, "CLAUDE.md"), "utf8")).toContain("Stack rule");
  });

  it("sets exit code 1 on a partial failure", async () => {
    const registries = await fakeUpstreams();
    await fs.remove(path.join(registries["mattpocock/skills"], "skills/grilling"));
    await configure(registries);

    await presetApply("lifecycle-core", {}, sandbox.project);

    expect(process.exitCode).toBe(1);
    expect(output.join("\n")).toContain("mattpocock/skills: grilling, domain-modeling");
    expect(await fs.pathExists(installed("security-and-hardening"))).toBe(true);
  });

  it("--dry-run --stack with -e writes nothing into an empty project", async () => {
    await fs.remove(configFile());

    await presetApply("lifecycle-core", { environment: "claude", stack: true, dryRun: true }, sandbox.project);

    expect(await fs.readdir(sandbox.project)).toEqual([]);
  });

  it("needs environments before doing anything", async () => {
    await fs.remove(configFile());
    await expect(presetApply("lifecycle-core", {}, sandbox.project)).rejects.toThrow(/-e <envs>/);
  });
});
