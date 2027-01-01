import fs from "fs-extra";
import path from "path";
import { HOME_DIR, skillCacheDir } from "../../../constants";
import { isInside, lstatOrNull } from "../../../util/fs";

const IGNORE_START = "# ai-devkit-buddy: links into this machine's cache (managed)";
const IGNORE_END = "# end ai-devkit-buddy";

/** Where a symlink points, as an absolute path; null when `target` is not a symlink. */
export async function linkDestination(target: string): Promise<string | null> {
  if (!(await lstatOrNull(target))?.isSymbolicLink()) return null;
  return path.resolve(path.dirname(target), await fs.readlink(target));
}

/** True for a symlink destination inside this machine's skill cache. */
export async function isCacheLink(destination: string): Promise<boolean> {
  const cache = path.resolve(skillCacheDir());
  const real = await fs.realpath(cache).catch(() => cache);
  return isInside(cache, destination) || isInside(real, destination);
}

/**
 * A broken link into another user's or machine's skill cache, typically committed to git.
 * Nothing is reachable through it, so it is safe to replace.
 */
export async function isDeadForeignLink(target: string): Promise<boolean> {
  const destination = await linkDestination(target);
  if (destination === null || (await fs.pathExists(destination))) return false;
  const parts = destination.split(path.sep);
  return parts.some((part, i) => part === HOME_DIR && parts[i + 1] === "skills-cache");
}

/**
 * Keeps `<root>/.gitignore` listing the skills among `names` that are links into the cache: they
 * hold this machine's absolute paths. Only the marked block is rewritten.
 */
export async function syncLinkIgnores(root: string, names: readonly string[]): Promise<void> {
  const file = path.join(root, ".gitignore");
  const stat = await lstatOrNull(file);
  if (stat && !stat.isFile()) return;
  const current = stat ? await fs.readFile(file, "utf8") : "";
  const lines = current.split(/\r?\n/);
  const start = lines.indexOf(IGNORE_START);
  const end = start === -1 ? -1 : lines.indexOf(IGNORE_END, start);
  if (start !== -1 && end === -1) return;

  const listed = new Set(start === -1 ? [] : lines.slice(start + 1, end));
  for (const name of names) {
    const destination = await linkDestination(path.join(root, name));
    if (destination !== null && (await isCacheLink(destination))) listed.add(`/${name}`);
    else listed.delete(`/${name}`);
  }
  if (!listed.size && start === -1) return;
  const block = listed.size ? [IGNORE_START, ...[...listed].sort(), IGNORE_END] : [];
  const kept =
    start === -1
      ? [...lines.filter((line, i) => line !== "" || i < lines.length - 1), ...block]
      : [...lines.slice(0, start), ...block, ...lines.slice(end + 1)];
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  const eol = current.includes("\r\n") ? "\r\n" : "\n";
  const next = kept.length ? `${kept.join(eol)}${eol}` : "";
  if (next === current) return;
  if (next) await fs.outputFile(file, next);
  else await fs.remove(file);
}
