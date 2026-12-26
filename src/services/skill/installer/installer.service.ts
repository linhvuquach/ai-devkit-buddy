import fs from "fs-extra";
import path from "path";
import { CLI_NAME } from "../../../constants";
import {
  addEnvironments,
  emptyProjectConfig,
  readProjectConfig,
  removeSkillRef,
  upsertSkill,
  writeProjectConfig,
} from "../../../lib/config";
import type { DiscoveredSkill, EnvironmentCode, SkillInstallResult } from "../../../types";
import { getAllEnvironments, getGlobalSkillPath, getSkillPath } from "../../../util/env";
import { CliError, ConfigNotFoundError, NotFoundError, ValidationError } from "../../../util/errors";
import { isInside, lstatOrNull } from "../../../util/fs";
import { SKILLS_DIR, discoverRegistrySkills, resolveContainedSkill } from "../registry/registry-discovery";
import { prepareRegistry } from "../registry/registry-source";
import { fetchMergedRegistry } from "../registry/registry.service";
import { isValidSkillName, validateRegistryId, validateSkillName } from "../skill-validation";
import { placeSkills, type PlaceOptions, type ResolvedSkill } from "./skill-placement";

export interface InstallScope {
  projectDir: string;
  global?: boolean;
  environments?: EnvironmentCode[];
}

export interface AddSkillsOptions extends InstallScope, PlaceOptions {
  manualOnly?: boolean;
}

async function prepareRegistryById(projectDir: string, registryId: string): Promise<string> {
  validateRegistryId(registryId);
  const registries = await fetchMergedRegistry(projectDir);
  const source = registries[registryId];
  if (!source) {
    throw new NotFoundError(
      `Unknown registry "${registryId}". Register it with: ${CLI_NAME} skill add-registry ${registryId} <source>`
    );
  }
  return prepareRegistry(registryId, source);
}

async function resolveEnvironments({ projectDir, global, environments }: InstallScope): Promise<EnvironmentCode[]> {
  if (global) {
    if (!environments?.length) {
      throw new ValidationError(`Global operations need explicit environments, e.g. --global --env claude`);
    }
    return environments;
  }
  if (environments?.length) return environments;
  const config = await readProjectConfig(projectDir);
  if (!config?.environments.length) {
    throw new ConfigNotFoundError(`No environments configured for this project. Run: ${CLI_NAME} init`);
  }
  return config.environments;
}

/** One entry per distinct directory, so environments that share a skill dir install once. */
function skillRoots(codes: readonly EnvironmentCode[], { projectDir, global }: InstallScope): string[] {
  return [...new Set(codes.map((code) => (global ? getGlobalSkillPath(code) : getSkillPath(code, projectDir))))];
}

async function resolveSkills(
  registryId: string,
  names: readonly string[],
  options: AddSkillsOptions
): Promise<ResolvedSkill[]> {
  const root = await prepareRegistryById(options.projectDir, registryId);
  const sources = new Map<string, string>();
  for (const name of names) {
    const contained = await resolveContainedSkill(root, name);
    if (!contained) throw new NotFoundError(`Skill "${name}" not found in registry ${registryId}.`);
    sources.set(name, contained.dir);
  }

  const recorded = options.global ? null : await readProjectConfig(options.projectDir);
  const isManualOnly = (name: string) =>
    options.manualOnly ||
    (recorded?.skills.some((s) => s.registry === registryId && s.name === name && s.manualOnly) ?? false);
  return [...sources].map(([name, source]) => ({ registry: registryId, name, source, manualOnly: isManualOnly(name) }));
}

/** A conflicting skill is still recorded, but without the mode or manual-only flag it did not get. */
async function recordSkills(
  { projectDir, mode }: AddSkillsOptions,
  environments: readonly EnvironmentCode[],
  skills: readonly ResolvedSkill[],
  results: readonly SkillInstallResult[]
): Promise<void> {
  let config = addEnvironments((await readProjectConfig(projectDir)) ?? emptyProjectConfig(), environments);
  const conflicted = new Set(results.filter((r) => r.action === "conflict").map((r) => r.name));
  for (const { registry, name, manualOnly } of skills) {
    const installed = !conflicted.has(name);
    // A folder holds one skill per name; a stale same-named entry would win on the next install.
    if (installed && manualOnly) {
      config = { ...config, skills: config.skills.filter((s) => s.name !== name || s.registry === registry) };
    }
    config = upsertSkill(config, {
      registry,
      name,
      ...(installed && mode ? { mode } : {}),
      ...(installed && manualOnly ? { manualOnly } : {}),
    });
  }
  await writeProjectConfig(projectDir, config);
}

/** `manualOnly` is recorded per skill, so it has to cover every configured environment. */
async function assertCoversProject(projectDir: string, environments: readonly EnvironmentCode[]): Promise<void> {
  const configured = (await readProjectConfig(projectDir))?.environments ?? [];
  const missing = configured.filter((code) => !environments.includes(code));
  if (missing.length) {
    throw new ValidationError(`--manual-only applies to every configured environment. Add: -e ${missing.join(",")}`);
  }
}

export async function addSkills(
  registryId: string,
  names: readonly string[],
  options: AddSkillsOptions
): Promise<SkillInstallResult[]> {
  names.forEach(validateSkillName);
  const environments = await resolveEnvironments(options);
  if (options.manualOnly && !options.global) await assertCoversProject(options.projectDir, environments);
  const skills = await resolveSkills(registryId, names, options);
  const results = await placeSkills(skills, skillRoots(environments, options), options);
  if (!options.global) await recordSkills(options, environments, skills, results);
  return results;
}

export async function listInstallableSkills(projectDir: string, registryId: string): Promise<DiscoveredSkill[]> {
  return discoverRegistrySkills(await prepareRegistryById(projectDir, registryId));
}

export interface InstalledSkill {
  name: string;
  registry: string;
  environments: EnvironmentCode[];
}

async function registryFromDisk(folder: string): Promise<string> {
  try {
    const parts = (await fs.realpath(folder)).split(path.sep);
    const skillDir = parts.lastIndexOf(SKILLS_DIR);
    if (skillDir < 2) return "unknown";
    const id = `${parts[skillDir - 2]}/${parts[skillDir - 1]}`;
    validateRegistryId(id);
    return id;
  } catch {
    return "unknown";
  }
}

export async function listInstalledSkills(projectDir: string): Promise<InstalledSkill[]> {
  const config = await readProjectConfig(projectDir);
  if (!config) throw new ConfigNotFoundError(`No project config found. Run: ${CLI_NAME} init`);

  const registryByName = new Map<string, string>();
  for (const skill of config.skills) {
    if (!registryByName.has(skill.name)) registryByName.set(skill.name, skill.registry);
  }

  const folderByName = new Map<string, string>();
  for (const environment of config.environments) {
    const dir = getSkillPath(environment, projectDir);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if ((!entry.isDirectory() && !entry.isSymbolicLink()) || !isValidSkillName(entry.name)) continue;
      if (!folderByName.has(entry.name)) folderByName.set(entry.name, path.join(dir, entry.name));
    }
  }

  const environments = [...config.environments];
  const rows: InstalledSkill[] = [];
  for (const [name, folder] of folderByName) {
    rows.push({
      name,
      registry: registryByName.get(name) ?? (await registryFromDisk(folder)),
      environments: [...environments],
    });
  }
  rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows;
}

export interface GlobalSkill {
  environment: EnvironmentCode;
  name: string;
  path: string;
}

export async function listGlobalSkills(environments?: EnvironmentCode[]): Promise<GlobalSkill[]> {
  const codes = environments?.length ? environments : getAllEnvironments().map((env) => env.code);
  const skills: GlobalSkill[] = [];
  for (const environment of codes) {
    const dir = getGlobalSkillPath(environment);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        skills.push({ environment, name: entry.name, path: path.join(dir, entry.name) });
      }
    }
  }
  return skills;
}

export async function removeSkill(name: string, scope: InstallScope): Promise<string[]> {
  validateSkillName(name);
  const environments = await resolveEnvironments(scope);
  const removed: string[] = [];
  for (const root of skillRoots(environments, scope)) {
    const target = path.join(root, name);
    if (scope.global && !isInside(root, path.resolve(target))) {
      throw new CliError(`Refusing to remove ${target}: outside ${root}`, "PATH_TRAVERSAL");
    }
    if (await lstatOrNull(target)) {
      await fs.remove(target);
      removed.push(target);
    }
  }
  if (!scope.global) {
    const config = await readProjectConfig(scope.projectDir);
    if (config) await writeProjectConfig(scope.projectDir, removeSkillRef(config, name));
  }
  return removed;
}
