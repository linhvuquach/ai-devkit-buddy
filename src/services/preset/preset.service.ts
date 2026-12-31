import fs from "fs-extra";
import path from "path";
import { CLI_NAME, PRESETS_DIR } from "../../constants";
import { readProjectConfig } from "../../lib/config";
import type { EnvironmentCode } from "../../types";
import { getSkillPath, parseEnvironmentCodes } from "../../util/env";
import { ConfigNotFoundError, NotFoundError, ValidationError, errorMessage } from "../../util/errors";
import { lstatOrNull } from "../../util/fs";
import type { InstallReport } from "../install/install.service";
import { findLockEntry, readLockfile } from "../lock/lockfile";
import { addSkills } from "../skill/installer/installer.service";
import { fetchMergedRegistry } from "../skill/registry/registry.service";
import { isValidPresetName, parsePreset, type Preset } from "./preset.schema";

async function presetNames(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir).catch(() => []);
  return entries.filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5)).sort();
}

export async function loadPreset(name: string, dir: string = PRESETS_DIR): Promise<Preset> {
  const available = await presetNames(dir);
  if (!isValidPresetName(name) || !available.includes(name)) {
    throw new NotFoundError(`Unknown preset "${name}". Available: ${available.join(", ") || "none"}.`);
  }
  const file = path.join(dir, `${name}.json`);
  let raw: unknown;
  try {
    raw = await fs.readJson(file);
  } catch (error) {
    throw new ValidationError(`${file} is not valid JSON: ${errorMessage(error)}`);
  }
  return parsePreset(raw, name, file);
}

export async function listPresets(dir: string = PRESETS_DIR): Promise<Preset[]> {
  return Promise.all((await presetNames(dir)).map((name) => loadPreset(name, dir)));
}

export async function resolvePresetEnvironments(
  projectDir: string,
  environment?: string
): Promise<EnvironmentCode[]> {
  const codes = environment
    ? parseEnvironmentCodes(environment)
    : ((await readProjectConfig(projectDir))?.environments ?? []);
  if (!codes.length) {
    throw new ConfigNotFoundError(
      `No environments given and no project config found. Pass -e <envs> or run: ${CLI_NAME} init`
    );
  }
  return codes;
}

export interface PlannedSkill {
  registry: string;
  name: string;
  manualOnly: boolean;
  target: string;
  action: "install" | "already-installed" | "unknown-registry";
}

/** Read-only: no clone, no config write. So it cannot tell whether a registry still has the skill. */
export async function planPreset(
  preset: Preset,
  projectDir: string,
  environments: EnvironmentCode[]
): Promise<PlannedSkill[]> {
  const registries = await fetchMergedRegistry(projectDir);
  const roots = [...new Set(environments.map((code) => getSkillPath(code, projectDir)))];
  const plan: PlannedSkill[] = [];
  for (const { registry, names, manualOnly = false } of preset.skills) {
    for (const root of roots) {
      for (const name of names) {
        const target = path.join(root, name);
        const action = !registries[registry]
          ? "unknown-registry"
          : (await lstatOrNull(target))
            ? "already-installed"
            : "install";
        plan.push({ registry, name, manualOnly, target, action });
      }
    }
  }
  return plan;
}

/** One addSkills call per group, so a failing registry does not stop the others. */
export async function applyPreset(
  preset: Preset,
  projectDir: string,
  environments: EnvironmentCode[]
): Promise<InstallReport> {
  const lock = await readLockfile(projectDir);
  const report: InstallReport = { results: [], failures: [] };
  for (const { registry, names, manualOnly } of preset.skills) {
    const pins = new Map(
      names.flatMap((name) => {
        const pin = lock ? findLockEntry(lock, registry, name) : undefined;
        return pin ? [[name, pin] as const] : [];
      })
    );
    try {
      report.results.push(...(await addSkills(registry, names, { projectDir, environments, manualOnly, pins })));
    } catch (error) {
      report.failures.push({ registry, names, error: errorMessage(error) });
    }
  }
  return report;
}
