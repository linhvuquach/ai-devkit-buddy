import fs from "fs-extra";
import path from "path";
import { BUILTIN_SKILL_REGISTRY, LEARNING_SKILL_REGISTRY, LOCK_FILE, MOVED_TO_LEARNING } from "../../constants";
import { ValidationError } from "../../util/errors";
import { lstatOrNull } from "../../util/fs";
import { isCommitHash } from "../../util/git";
import { validateRegistryId, validateSkillName } from "../skill/skill-validation";

export const LOCK_VERSION = 1;

export interface LockEntry {
  registry: string;
  name: string;
  /** Set exactly for git registries. */
  commit?: string;
  integrity: string;
}

export interface Lockfile {
  version: typeof LOCK_VERSION;
  skills: LockEntry[];
}

export function lockfilePath(projectDir: string): string {
  return path.join(projectDir, LOCK_FILE);
}

/** Skills that moved out of the built-in registry are locked under the one they install from. */
export function effectiveRegistry(registry: string, name: string): string {
  return registry === BUILTIN_SKILL_REGISTRY && MOVED_TO_LEARNING.includes(name) ? LEARNING_SKILL_REGISTRY : registry;
}

export function findLockEntry(lock: Lockfile, registry: string, name: string): LockEntry | undefined {
  const id = effectiveRegistry(registry, name);
  return lock.skills.find((entry) => entry.registry === id && entry.name === name);
}

function hasOnlyKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).every((k) => keys.includes(k))
  );
}

export function parseLockfile(raw: unknown, where: string = LOCK_FILE): Lockfile {
  const fail = (problem: string) => new ValidationError(`${where}: ${problem}`);
  if (!hasOnlyKeys(raw, ["version", "skills"]) || raw.version !== LOCK_VERSION || !Array.isArray(raw.skills)) {
    throw fail(`expected { "version": ${LOCK_VERSION}, "skills": [...] }.`);
  }
  const seen = new Set<string>();
  const skills = raw.skills.map((entry: unknown): LockEntry => {
    if (!hasOnlyKeys(entry, ["registry", "name", "commit", "integrity"])) {
      throw fail(`each skill may only have "registry", "name", "commit" and "integrity".`);
    }
    const { registry, name, commit, integrity } = entry;
    if (typeof registry !== "string" || typeof name !== "string") {
      throw fail(`each skill needs string "registry" and "name".`);
    }
    validateRegistryId(registry);
    validateSkillName(name);
    if (commit !== undefined && (typeof commit !== "string" || !isCommitHash(commit))) {
      throw fail(`${registry}/${name}: "commit" must be a full lowercase hex commit hash.`);
    }
    if (typeof integrity !== "string" || !/^sha256-[0-9a-f]{64}$/.test(integrity)) {
      throw fail(`${registry}/${name}: "integrity" must be "sha256-" followed by 64 hex characters.`);
    }
    const key = `${registry}/${name}`;
    if (seen.has(key)) throw fail(`${key} is listed twice.`);
    seen.add(key);
    return { registry, name, ...(commit !== undefined ? { commit } : {}), integrity };
  });
  return { version: LOCK_VERSION, skills };
}

/** Null when the project has no lockfile. */
export async function readLockfile(projectDir: string): Promise<Lockfile | null> {
  const file = lockfilePath(projectDir);
  if (!(await fs.pathExists(file))) return null;
  let raw: unknown;
  try {
    raw = await fs.readJson(file);
  } catch (error) {
    throw new ValidationError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  return parseLockfile(raw, file);
}

export async function writeLockfile(projectDir: string, lock: Lockfile): Promise<void> {
  const file = lockfilePath(projectDir);
  if ((await lstatOrNull(file))?.isSymbolicLink()) {
    throw new ValidationError(`${file} is a symlink; refusing to write through it.`);
  }
  await fs.writeJson(file, lock, { spaces: 2 });
}
