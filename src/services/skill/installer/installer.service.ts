import fs from "fs-extra";
import path from "path";
import {
  BUILTIN_SKILL_REGISTRY,
  CLI_NAME,
  LEARNING_SKILL_REGISTRY,
  LOCK_FILE,
  MOVED_TO_LEARNING,
  RETIRED_SKILLS,
  skillCacheDir,
} from "../../../constants";
import {
  addEnvironments,
  emptyProjectConfig,
  readProjectConfig,
  removeSkillRef,
  upsertSkill,
  writeProjectConfig,
} from "../../../lib/config";
import type {
  DiscoveredSkill,
  EnvironmentCode,
  RegistrySource,
  SkillInstallAction,
  SkillInstallMode,
  SkillInstallResult,
  SkillRef,
} from "../../../types";
import { getAllEnvironments, getGlobalSkillPath, getSkillPath } from "../../../util/env";
import { CliError, ConfigNotFoundError, NotFoundError, ValidationError } from "../../../util/errors";
import { isInside, lstatOrNull } from "../../../util/fs";
import { ui } from "../../../util/terminal-ui";
import { hashSkillDir } from "../../lock/integrity";
import type { LockEntry } from "../../lock/lockfile";
import { discoverRegistrySkills, resolveContainedSkill } from "../registry/registry-discovery";
import { pinnedCacheDir, preparePinnedRegistry, prepareRegistry, registryCacheDir } from "../registry/registry-source";
import { fetchMergedRegistry } from "../registry/registry.service";
import { isValidSkillName, validateRegistryId, validateSkillName } from "../skill-validation";
import { isCacheLink, isDeadForeignLink, syncLinkIgnores } from "./links";
import { patchManualOnly } from "./manual-only";

export interface InstallScope {
  projectDir: string;
  global?: boolean;
  environments?: EnvironmentCode[];
}

export interface AddSkillsOptions extends InstallScope {
  mode?: SkillInstallMode;
  overwrite?: boolean;
  /** Install as a copy with `disable-model-invocation: true`; incompatible with mode "link". */
  manualOnly?: boolean;
  /** Lock entries by skill name; those skills install exactly what was locked, or fail. */
  pins?: ReadonlyMap<string, LockEntry>;
}

async function registrySource(projectDir: string, registryId: string): Promise<RegistrySource> {
  validateRegistryId(registryId);
  const registries = await fetchMergedRegistry(projectDir);
  const source = registries[registryId];
  if (!source) {
    throw new NotFoundError(
      `Unknown registry "${registryId}". Register it with: ${CLI_NAME} skill add-registry ${registryId} <source>`
    );
  }
  return source;
}

async function prepareRegistryById(projectDir: string, registryId: string): Promise<string> {
  return prepareRegistry(registryId, await registrySource(projectDir, registryId));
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

async function pointsAt(linkTarget: string, source: string): Promise<boolean> {
  if (linkTarget === path.resolve(source)) return true;
  const [a, b] = await Promise.all([linkTarget, source].map((p) => fs.realpath(p).catch(() => null)));
  return a !== null && a === b;
}

/** A link this tool made that is now dead, or still points at a moved skill's built-in path. */
async function isStaleCacheLink(source: string, target: string): Promise<boolean> {
  if (!(await fs.lstat(target)).isSymbolicLink()) return false;
  const linkTarget = path.resolve(path.dirname(target), await fs.readlink(target));
  if (!(await isCacheLink(linkTarget)) || linkTarget === path.resolve(source)) return false;
  if (!(await fs.pathExists(linkTarget))) return true;
  const name = path.basename(target);
  const oldPath = path.join(registryCacheDir(BUILTIN_SKILL_REGISTRY), "skills", name);
  return MOVED_TO_LEARNING.includes(name) && linkTarget === path.resolve(oldPath);
}

/**
 * Decides what to do with an existing target of a locked skill. Links into the skill cache are
 * ours to move; anything else is never removed, only accepted if it already matches the lock.
 */
async function reconcileLocked(
  source: string,
  target: string,
  mode: SkillInstallMode,
  manualOnly: boolean,
  integrity: string,
  overwrite: boolean
): Promise<"replace" | "skipped" | "conflict"> {
  if ((await fs.lstat(target)).isSymbolicLink()) {
    const linkTarget = path.resolve(path.dirname(target), await fs.readlink(target));
    if (mode === "link" && (await pointsAt(linkTarget, source))) return "skipped";
    if (await isCacheLink(linkTarget)) return "replace";
  }
  const expected = manualOnly ? await hashSkillDir(source, patchManualOnly) : integrity;
  const actual = await hashSkillDir(target).catch(() => null);
  if (actual === expected) return "skipped";
  if (overwrite) return "replace";
  ui.warn(`${target} does not match ${LOCK_FILE} and was left untouched; move or delete it, or re-run install with --overwrite.`);
  return "conflict";
}

async function installOne(
  source: string,
  target: string,
  mode: SkillInstallMode,
  overwrite: boolean,
  manualOnly = false,
  pin?: LockEntry
): Promise<SkillInstallAction> {
  let existing = await lstatOrNull(target);
  if (existing && (await isDeadForeignLink(target))) {
    await fs.unlink(target);
    existing = null;
  }
  if (existing && pin) {
    const decision = await reconcileLocked(source, target, mode, manualOnly, pin.integrity, overwrite);
    if (decision !== "replace") return decision;
    await fs.remove(target);
  } else if (existing && mode === "link" && (await isStaleCacheLink(source, target))) {
    await fs.unlink(target);
  } else if (existing) {
    if (mode !== "copy" || !existing.isSymbolicLink()) return "skipped";
    if (!overwrite) return "conflict";
    await fs.remove(target);
  }
  await fs.ensureDir(path.dirname(target));
  if (mode === "link") {
    try {
      await fs.symlink(source, target, "dir");
      return "symlinked";
    } catch {
      // Symlinks can be unavailable (e.g. Windows without developer mode); a copy still works.
    }
  }
  const realSource = await fs.realpath(source);
  await fs.copy(source, target, {
    dereference: true,
    filter: async (entry) => {
      const real = await fs.realpath(entry).catch(() => null);
      return real !== null && (real === realSource || isInside(realSource, real));
    },
  });
  if (manualOnly) {
    // Patch only the fresh copy (dereference: true above), never the shared source.
    const file = path.join(target, "SKILL.md");
    try {
      await fs.writeFile(file, patchManualOnly(await fs.readFile(file, "utf8")));
    } catch (error) {
      await fs.remove(target);
      throw error;
    }
  }
  return "copied";
}

/** Retired skills: forget the record and remove the link this tool made. Real folders are the user's. */
async function retireSkills(names: readonly string[], options: AddSkillsOptions): Promise<void> {
  const ours = [BUILTIN_SKILL_REGISTRY, LEARNING_SKILL_REGISTRY].map(registryCacheDir);
  const environments = await resolveEnvironments(options);
  for (const root of skillRoots(environments, options)) {
    for (const name of names) {
      const target = path.join(root, name);
      const stat = await lstatOrNull(target);
      if (!stat) continue;
      const linkTarget = stat.isSymbolicLink() ? path.resolve(root, await fs.readlink(target)) : null;
      if ((linkTarget && ours.some((dir) => isInside(dir, linkTarget))) || (await isDeadForeignLink(target)))
        await fs.unlink(target);
      else ui.warn(`${target} was left in place; delete it if you no longer want it.`);
    }
    if (!options.global) await syncLinkIgnores(root, names);
  }
  const config = options.global ? null : await readProjectConfig(options.projectDir);
  if (!config) return;
  const skills = config.skills.filter(
    (s) => !(names.includes(s.name) && (s.registry === BUILTIN_SKILL_REGISTRY || s.registry === LEARNING_SKILL_REGISTRY))
  );
  await writeProjectConfig(options.projectDir, { ...config, skills });
}

export async function addSkills(
  registryId: string,
  requested: readonly string[],
  options: AddSkillsOptions
): Promise<SkillInstallResult[]> {
  const bundled = registryId === BUILTIN_SKILL_REGISTRY || registryId === LEARNING_SKILL_REGISTRY;
  const retired = bundled ? requested.filter((name) => RETIRED_SKILLS.includes(name)) : [];
  if (retired.length) {
    ui.warn(`${retired.join(", ")} no longer ships with ${CLI_NAME}; removing it from this project.`);
    await retireSkills(retired, options);
  }
  const names = requested.filter((name) => !retired.includes(name));
  if (!names.length) return [];
  const moved = registryId === BUILTIN_SKILL_REGISTRY ? names.filter((name) => MOVED_TO_LEARNING.includes(name)) : [];
  if (!moved.length) return addFromRegistry(registryId, names, options);
  ui.warn(`${moved.join(", ")} moved to ${LEARNING_SKILL_REGISTRY}; installing from there.`);
  const kept = names.filter((name) => !moved.includes(name));
  const results = kept.length ? await addFromRegistry(registryId, kept, options) : [];
  results.push(...(await addFromRegistry(LEARNING_SKILL_REGISTRY, moved, options)));
  if (!options.global) await dropMovedRecords(options.projectDir, moved);
  return results;
}

/**
 * Points this tool's links for a skill at its pinned commit. Only links into that registry's own
 * cache are moved; copies and the user's folders are left alone.
 */
export async function relinkToPin(
  projectDir: string,
  environments: EnvironmentCode[],
  { registry, name, commit }: LockEntry,
  url: string
): Promise<number> {
  if (!commit) return 0;
  const [org, repo] = registry.split("/");
  const pins = path.join(skillCacheDir(), ".pins");
  const pinned = pinnedCacheDir(registry, commit);
  let moved = 0;
  for (const root of skillRoots(environments, { projectDir })) {
    const target = path.join(root, name);
    if (!(await lstatOrNull(target))?.isSymbolicLink()) continue;
    const linkTarget = path.resolve(root, await fs.readlink(target));
    const inPins = isInside(pins, linkTarget) && path.relative(pins, linkTarget).split(path.sep).slice(1, 3).join("/") === `${org}/${repo}`;
    if (!inPins && !isInside(registryCacheDir(registry), linkTarget)) continue;
    const contained = await resolveContainedSkill(await preparePinnedRegistry(registry, url, commit), name);
    if (!contained || isInside(pinned, linkTarget)) continue;
    await fs.unlink(target);
    await fs.symlink(contained.dir, target, "dir");
    moved++;
  }
  return moved;
}

/** Carries settings from each old built-in record to the learning one, so a skill is listed once. */
async function dropMovedRecords(projectDir: string, moved: readonly string[]): Promise<void> {
  const config = await readProjectConfig(projectDir);
  if (!config) return;
  const isOld = (skill: SkillRef) => skill.registry === BUILTIN_SKILL_REGISTRY && moved.includes(skill.name);
  let next = { ...config, skills: config.skills.filter((skill) => !isOld(skill)) };
  for (const ref of config.skills.filter(isOld)) next = upsertSkill(next, { ...ref, registry: LEARNING_SKILL_REGISTRY });
  await writeProjectConfig(projectDir, next);
}

async function addFromRegistry(
  registryId: string,
  names: readonly string[],
  options: AddSkillsOptions
): Promise<SkillInstallResult[]> {
  names.forEach(validateSkillName);
  if (options.manualOnly && options.mode === "link") {
    throw new ValidationError(`--manual-only needs a copy install; it cannot be combined with --mode link.`);
  }
  const environments = await resolveEnvironments(options);
  const registry = await registrySource(options.projectDir, registryId);
  let shared: string | undefined;
  const sources = new Map<string, string>();
  const pins = new Map(options.pins);
  for (const name of names) {
    const pin = pins.get(name);
    if (pin && (registry.kind === "git") !== (pin.commit !== undefined)) {
      throw new ValidationError(
        `${LOCK_FILE} entry for ${registryId}/${name} does not fit a ${registry.kind} registry. Run: ${CLI_NAME} lock --update`
      );
    }
    // A pinned commit never prepares (and so never moves) the shared checkout.
    const root =
      registry.kind === "git" && pin?.commit
        ? await preparePinnedRegistry(registryId, registry.url, pin.commit)
        : (shared ??= await prepareRegistry(registryId, registry));
    const contained = await resolveContainedSkill(root, name);
    if (!contained) throw new NotFoundError(`Skill "${name}" not found in registry ${registryId}.`);
    if (pin) {
      const actual = await hashSkillDir(contained.dir);
      if (actual !== pin.integrity && registry.kind === "bundled") {
        ui.warn(`${registryId}/${name} ships with this package and differs from ${LOCK_FILE}. Run: ${CLI_NAME} lock`);
        pins.set(name, { ...pin, integrity: actual });
      } else if (actual !== pin.integrity) {
        throw new CliError(
          `Integrity mismatch for ${registryId}/${name}: ${LOCK_FILE} has ${pin.integrity}, ${contained.dir} is ${actual}.`,
          "INTEGRITY_MISMATCH"
        );
      }
    }
    sources.set(name, contained.dir);
  }

  const manualOnly = options.manualOnly ?? false;
  const mode = manualOnly ? "copy" : (options.mode ?? "link");
  const results: SkillInstallResult[] = [];
  for (const dir of skillRoots(environments, options)) {
    for (const [name, source] of sources) {
      const target = path.join(dir, name);
      const pin = pins.get(name);
      const action = await installOne(source, target, mode, options.overwrite ?? false, manualOnly, pin);
      results.push({ registry: registryId, name, target, action });
    }
    if (!options.global) await syncLinkIgnores(dir, [...sources.keys()]);
  }

  if (!options.global) {
    let config = addEnvironments(
      (await readProjectConfig(options.projectDir)) ?? emptyProjectConfig(),
      environments
    );
    const conflicted = new Set(results.filter((r) => r.action === "conflict").map((r) => r.name));
    const patched = new Set(results.filter((r) => r.action === "copied").map((r) => r.name));
    const installed = new Set(results.filter((r) => r.action !== "skipped").map((r) => r.name));
    for (const name of names) {
      // A skipped skill keeps its existing record; do not claim it for a second registry.
      const recordedElsewhere = config.skills.some((s) => s.name === name && s.registry !== registryId);
      if (recordedElsewhere && !installed.has(name)) continue;
      const recordMode = manualOnly || options.mode !== undefined;
      config = upsertSkill(config, {
        registry: registryId,
        name,
        ...(recordMode && !conflicted.has(name) ? { mode } : {}),
        // Only claim manual-only when a fresh copy was patched in this run.
        ...(manualOnly && patched.has(name) ? { manualOnly: true } : {}),
      });
    }
    await writeProjectConfig(options.projectDir, config);
  }
  return results;
}

export async function listInstallableSkills(projectDir: string, registryId: string): Promise<DiscoveredSkill[]> {
  return discoverRegistrySkills(await prepareRegistryById(projectDir, registryId));
}

export type InstalledState = "symlink" | "directory" | "missing";

export interface ProjectSkillStatus {
  registry: string;
  name: string;
  mode: SkillInstallMode;
  targets: { environment: EnvironmentCode; path: string; state: InstalledState }[];
}

async function installedState(target: string): Promise<InstalledState> {
  const stat = await lstatOrNull(target);
  if (!stat) return "missing";
  return stat.isSymbolicLink() ? "symlink" : "directory";
}

export interface InstalledSkill {
  name: string;
  registry: string;
  environments: EnvironmentCode[];
  /** From the project config record; set only when true. */
  manualOnly?: boolean;
}

async function registryFromDisk(folder: string): Promise<string> {
  try {
    const parts = (await fs.realpath(folder)).split(path.sep);
    const skillDir = parts.lastIndexOf("skills");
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
  const manualOnlyNames = new Set<string>();
  for (const skill of config.skills) {
    if (!registryByName.has(skill.name)) registryByName.set(skill.name, skill.registry);
    if (skill.manualOnly) manualOnlyNames.add(skill.name);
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
      ...(manualOnlyNames.has(name) ? { manualOnly: true } : {}),
    });
  }
  rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows;
}

export async function listSkills(projectDir: string): Promise<ProjectSkillStatus[]> {
  const config = await readProjectConfig(projectDir);
  if (!config) throw new ConfigNotFoundError(`No project config found. Run: ${CLI_NAME} init`);
  return Promise.all(
    config.skills.map(async (skill) => ({
      registry: skill.registry,
      name: skill.name,
      mode: skill.mode ?? "link",
      targets: await Promise.all(
        config.environments.map(async (environment) => {
          const target = path.join(getSkillPath(environment, projectDir), skill.name);
          return { environment, path: target, state: await installedState(target) };
        })
      ),
    }))
  );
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
    if (!scope.global) await syncLinkIgnores(root, [name]);
  }
  if (!scope.global) {
    const config = await readProjectConfig(scope.projectDir);
    if (config) await writeProjectConfig(scope.projectDir, removeSkillRef(config, name));
  }
  return removed;
}
