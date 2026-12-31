import fs from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";
import {
  BUILTIN_SKILL_REGISTRY,
  LEARNING_ROOT,
  LEARNING_SKILL_REGISTRY,
  MOVED_TO_LEARNING,
  skillCacheDir,
} from "../../../constants";
import type { RegistrySource } from "../../../types";
import { ValidationError } from "../../../util/errors";
import { cloneAtCommit, headOf, isCommitHash, pullShallow, sparseClone } from "../../../util/git";

const GIT_FORCE_PREFIX = "git+";

/**
 * Parses a registry source string from a config file or CLI flag.
 * Local sources (`file://`, absolute, `./`, `../`) resolve against `baseDir` and must be
 * existing directories. `git+<url>` forces a git clone, e.g. `git+file:///path/to/repo`.
 */
export function parseRegistrySource(raw: string, baseDir: string): RegistrySource {
  const value = raw.trim();
  if (value.startsWith(GIT_FORCE_PREFIX)) {
    return { kind: "git", url: value.slice(GIT_FORCE_PREFIX.length) };
  }
  const localPath = value.startsWith("file://")
    ? fileURLToPath(value)
    : path.isAbsolute(value) || value.startsWith("./") || value.startsWith("../") || value === "."
      ? path.resolve(baseDir, value)
      : null;
  if (localPath === null) {
    if (!value) throw new ValidationError("Registry source is empty.");
    return { kind: "git", url: value };
  }
  let resolved: string;
  try {
    resolved = fs.realpathSync(localPath);
  } catch {
    throw new ValidationError(`Local registry path does not exist: ${localPath}`);
  }
  if (!fs.statSync(resolved).isDirectory()) {
    throw new ValidationError(`Local registry path is not a directory: ${resolved}`);
  }
  return { kind: "local", path: resolved };
}

export function registryCacheDir(registryId: string): string {
  const [org, repo] = registryId.split("/");
  return path.join(skillCacheDir(), org, repo);
}

export function hasCachedClone(registryId: string): boolean {
  return fs.existsSync(path.join(registryCacheDir(registryId), ".git"));
}

/**
 * Projects installed before the learning split link to `<built-in cache>/skills/<name>`. Leave a
 * link there so they keep working. Discovery ignores it because it leads outside the registry.
 */
async function forwardMovedSkills(builtinDir: string): Promise<void> {
  const learning = registryCacheDir(LEARNING_SKILL_REGISTRY);
  for (const name of MOVED_TO_LEARNING) {
    const target = path.join(learning, "skills", name);
    await fs.copy(path.join(LEARNING_ROOT, "skills", name), target);
    // Where symlinks are unavailable, installs are copies already and need no forwarder.
    await fs.symlink(target, path.join(builtinDir, "skills", name), "dir").catch(() => {});
  }
}

// Preparing the built-in registry also writes into the learning cache, so bundled copies take turns.
let bundledQueue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = bundledQueue.then(task);
  bundledQueue = result.catch(() => {});
  return result;
}

async function copyBundled(registryId: string, sourceRoot: string): Promise<string> {
  // Installed symlinks must not point into an npx temp dir or a reinstallable node_modules.
  const dir = registryCacheDir(registryId);
  await fs.remove(path.join(dir, "skills"));
  await fs.copy(path.join(sourceRoot, "skills"), path.join(dir, "skills"));
  if (registryId === BUILTIN_SKILL_REGISTRY) await forwardMovedSkills(dir);
  return dir;
}

/** Makes the registry available on disk and returns its root (the dir containing `skills/`). */
export async function prepareRegistry(registryId: string, source: RegistrySource): Promise<string> {
  switch (source.kind) {
    case "local":
      return source.path;
    case "bundled":
      return inTurn(() => copyBundled(registryId, source.path));
    case "git": {
      const dir = registryCacheDir(registryId);
      if (hasCachedClone(registryId)) {
        await pullShallow(dir);
      } else {
        await fs.remove(dir);
        await fs.ensureDir(path.dirname(dir));
        await sparseClone(source.url, dir, "skills");
      }
      return dir;
    }
  }
}

/**
 * One immutable checkout per commit, apart from the shared per-registry one.
 * Ends in `<org>/<repo>` like the shared cache; `.pins` can never be a registry org.
 */
export function pinnedCacheDir(registryId: string, commit: string): string {
  const [org, repo] = registryId.split("/");
  return path.join(skillCacheDir(), ".pins", commit, org, repo);
}

export async function preparePinnedRegistry(registryId: string, url: string, commit: string): Promise<string> {
  if (!isCommitHash(commit)) throw new ValidationError(`Invalid commit hash "${commit}".`);
  const dir = pinnedCacheDir(registryId, commit);
  if (fs.existsSync(path.join(dir, ".git"))) return dir;
  await fs.ensureDir(path.dirname(dir));
  // Build aside and rename, so `dir` only ever exists complete.
  const staging = await fs.mkdtemp(`${dir}.tmp-`);
  try {
    await cloneAtCommit(url, staging, commit, "skills");
    await fs.rename(staging, dir).catch((error) => {
      if (!fs.existsSync(path.join(dir, ".git"))) throw error; // else another process won the race
    });
  } finally {
    await fs.remove(staging);
  }
  return dir;
}

export async function registryHead(source: RegistrySource, root: string): Promise<string | undefined> {
  return source.kind === "git" ? headOf(root) : undefined;
}
