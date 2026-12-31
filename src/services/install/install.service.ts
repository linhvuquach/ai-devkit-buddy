import path from "path";
import { CLI_NAME, LOCK_FILE } from "../../constants";
import {
  addEnvironments,
  emptyProjectConfig,
  projectConfigPath,
  readProjectConfig,
  readProjectConfigFile,
  upsertSkill,
  writeProjectConfig,
} from "../../lib/config";
import type { SkillInstallMode, SkillInstallResult } from "../../types";
import { ConfigNotFoundError, ValidationError, errorMessage } from "../../util/errors";
import { ui } from "../../util/terminal-ui";
import { findLockEntry, readLockfile, type LockEntry } from "../lock/lockfile";
import { addSkills } from "../skill/installer/installer.service";

export interface InstallFailure {
  registry: string;
  names: string[];
  error: string;
}

export interface InstallReport {
  results: SkillInstallResult[];
  failures: InstallFailure[];
}

/** Reconciles the project with a config file: environments, registries, then every listed skill. */
export async function installFromConfig({
  projectDir,
  configPath,
  overwrite = false,
}: {
  projectDir: string;
  configPath?: string;
  overwrite?: boolean;
}): Promise<InstallReport> {
  const projectFile = projectConfigPath(projectDir);
  const file = configPath ? path.resolve(projectDir, configPath) : projectFile;
  const desired = await readProjectConfigFile(file);
  if (!desired) throw new ConfigNotFoundError(`Config not found: ${file}. Run: ${CLI_NAME} init`);
  if (!desired.environments.length) {
    throw new ValidationError(`${file} lists no environments. Run: ${CLI_NAME} init -e <env>`);
  }

  // Read before writing anything, so an invalid lockfile changes nothing.
  const lock = await readLockfile(projectDir);

  if (file !== projectFile) {
    let config = addEnvironments((await readProjectConfig(projectDir)) ?? emptyProjectConfig(), desired.environments);
    config = { ...config, registries: { ...config.registries, ...desired.registries } };
    for (const skill of desired.skills) config = upsertSkill(config, skill);
    await writeProjectConfig(projectDir, config);
  }

  const groups = new Map<
    string,
    { registry: string; mode?: SkillInstallMode; manualOnly?: boolean; names: string[]; pin?: LockEntry }
  >();
  const unlocked: string[] = [];
  for (const skill of desired.skills) {
    const pin = lock ? findLockEntry(lock, skill.registry, skill.name) : undefined;
    if (lock && !pin) unlocked.push(`${skill.registry}/${skill.name}`);
    // Locked skills get a group each, so one failing its check does not block the others.
    const key = `${skill.registry}\0${skill.mode ?? ""}\0${skill.manualOnly ? "manual" : ""}\0${pin ? skill.name : ""}`;
    const group = groups.get(key) ?? {
      registry: skill.registry,
      mode: skill.mode,
      ...(skill.manualOnly ? { manualOnly: true } : {}),
      names: [],
      ...(pin ? { pin } : {}),
    };
    group.names.push(skill.name);
    groups.set(key, group);
  }

  if (unlocked.length) {
    ui.warn(`Not in ${LOCK_FILE}, installing the latest: ${unlocked.join(", ")}. Run: ${CLI_NAME} lock`);
  }

  const report: InstallReport = { results: [], failures: [] };
  for (const { registry, mode, manualOnly, names, pin } of groups.values()) {
    try {
      report.results.push(
        ...(await addSkills(registry, names, {
          projectDir,
          environments: desired.environments,
          mode,
          manualOnly,
          overwrite,
          ...(pin ? { pins: new Map([[pin.name, pin]]) } : {}),
        }))
      );
    } catch (error) {
      report.failures.push({ registry, names, error: errorMessage(error) });
    }
  }
  return report;
}
