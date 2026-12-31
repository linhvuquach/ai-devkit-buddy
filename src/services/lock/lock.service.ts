import { BUILTIN_SKILL_REGISTRY, CLI_NAME, LEARNING_SKILL_REGISTRY, RETIRED_SKILLS } from "../../constants";
import { readProjectConfig } from "../../lib/config";
import type { RegistrySource } from "../../types";
import { ConfigNotFoundError, NotFoundError } from "../../util/errors";
import { remoteHead } from "../../util/git";
import { resolveContainedSkill } from "../skill/registry/registry-discovery";
import { relinkToPin } from "../skill/installer/installer.service";
import { preparePinnedRegistry } from "../skill/registry/registry-source";
import { fetchMergedRegistry } from "../skill/registry/registry.service";
import { hashSkillDir } from "./integrity";
import {
  LOCK_VERSION,
  effectiveRegistry,
  findLockEntry,
  readLockfile,
  writeLockfile,
  type LockEntry,
} from "./lockfile";

export interface LockReport {
  added: LockEntry[];
  updated: LockEntry[];
  removed: LockEntry[];
  kept: LockEntry[];
}

const id = (entry: LockEntry) => `${entry.registry}/${entry.name}`;

/**
 * Writes the lockfile for the project config. Existing entries are kept as they are unless `update`
 * is set (or their registry changed between git and local). Nothing is written if any skill fails.
 */
export async function lockProject(projectDir: string, { update = false } = {}): Promise<LockReport> {
  const config = await readProjectConfig(projectDir);
  if (!config) throw new ConfigNotFoundError(`No project config found. Run: ${CLI_NAME} init`);
  const previous = await readLockfile(projectDir);
  const registries = await fetchMergedRegistry(projectDir);
  const heads = new Map<string, Promise<string>>();

  const resolve = async (registry: string, name: string, source: RegistrySource): Promise<LockEntry> => {
    let root: string;
    let commit: string | undefined;
    if (source.kind === "git") {
      let head = heads.get(source.url);
      if (!head) heads.set(source.url, (head = remoteHead(source.url)));
      commit = await head;
      root = await preparePinnedRegistry(registry, source.url, commit);
    } else {
      root = source.path;
    }
    const contained = await resolveContainedSkill(root, name);
    if (!contained) throw new NotFoundError(`Skill "${name}" not found in registry ${registry}.`);
    return { registry, name, ...(commit ? { commit } : {}), integrity: await hashSkillDir(contained.dir) };
  };

  const report: LockReport = { added: [], updated: [], removed: [], kept: [] };
  const entries = new Map<string, LockEntry>();
  for (const skill of config.skills) {
    const registry = effectiveRegistry(skill.registry, skill.name);
    const key = `${registry}/${skill.name}`;
    if (entries.has(key)) continue;
    const retired = RETIRED_SKILLS.includes(skill.name) && [BUILTIN_SKILL_REGISTRY, LEARNING_SKILL_REGISTRY].includes(registry);
    if (retired) continue; // `install` removes it
    const source = registries[registry];
    if (!source) {
      throw new NotFoundError(
        `Unknown registry "${registry}". Register it with: ${CLI_NAME} skill add-registry ${registry} <source>`
      );
    }
    const old = previous ? findLockEntry(previous, registry, skill.name) : undefined;
    // Bundled skills follow the installed package, so their hash is always refreshed.
    const keep =
      old && !update && source.kind !== "bundled" && (source.kind === "git") === (old.commit !== undefined);
    const entry = keep ? old : await resolve(registry, skill.name, source);
    entries.set(key, entry);
    if (!old) report.added.push(entry);
    else if (old.commit === entry.commit && old.integrity === entry.integrity) report.kept.push(entry);
    else report.updated.push(entry);
  }
  report.removed = previous?.skills.filter((entry) => !entries.has(id(entry))) ?? [];

  await writeLockfile(projectDir, {
    version: LOCK_VERSION,
    skills: [...entries.values()].sort((a, b) => (id(a) < id(b) ? -1 : 1)),
  });
  // Without this the links keep following the shared cache until the next `install`.
  for (const entry of entries.values()) {
    const source = registries[entry.registry];
    if (source.kind === "git") await relinkToPin(projectDir, config.environments, entry, source.url);
  }
  return report;
}
