import { createHash } from "crypto";
import fs from "fs-extra";
import path from "path";
import { MAX_SKILL_ENTRIES } from "../../constants";
import { ValidationError } from "../../util/errors";
import { isInside } from "../../util/fs";

/** Files the OS drops into folders; they would make a local skill's hash differ per machine. */
const IGNORED = new Set([".DS_Store"]);

/** `root` must be a real path. Maps relative posix path -> real file, following only symlinks that stay inside the skill (as copy installs do). */
async function listFiles(root: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  let seen = 0;
  const walk = async (dir: string, prefix: string, ancestors: ReadonlySet<string>): Promise<void> => {
    for (const name of await fs.readdir(dir)) {
      if (IGNORED.has(name)) continue;
      if (++seen > MAX_SKILL_ENTRIES) throw new ValidationError(`Skill at ${root} has too many files to hash.`);
      const real = await fs.realpath(path.join(dir, name)).catch(() => null);
      if (real === null || !(real === root || isInside(root, real))) continue;
      const stat = await fs.stat(real);
      if (stat.isFile()) files.set(prefix + name, real);
      else if (stat.isDirectory() && !ancestors.has(real)) {
        await walk(real, `${prefix}${name}/`, new Set([...ancestors, real]));
      }
    }
  };
  await walk(root, "", new Set([root]));
  return files;
}

/**
 * sha256 over every file path and content of a skill directory, independent of listing order.
 * `patchSkillMd` hashes what a manual-only copy of the directory should contain.
 */
export async function hashSkillDir(dir: string, patchSkillMd?: (text: string) => string): Promise<string> {
  const files = await listFiles(await fs.realpath(dir));
  const hash = createHash("sha256");
  for (const name of [...files.keys()].sort()) {
    let content = await fs.readFile(files.get(name)!);
    if (patchSkillMd && name === "SKILL.md") content = Buffer.from(patchSkillMd(content.toString("utf8")));
    // Length prefixes keep "path + content" boundaries unambiguous.
    hash.update(`${Buffer.byteLength(name)}:${name}${content.length}:`).update(content);
  }
  return `sha256-${hash.digest("hex")}`;
}
