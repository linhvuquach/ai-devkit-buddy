import fs from "fs";
import path from "path";
import { MAX_SKILL_ENTRIES, MAX_SKILL_MD_BYTES } from "../../../constants";
import type { DiscoveredSkill } from "../../../types";
import { ValidationError } from "../../../util/errors";
import { isInside } from "../../../util/fs";
import { extractSkillDescription } from "../skill-description";
import { isValidSkillName } from "../skill-validation";

export interface ContainedSkill {
  /** `<root>/skills/[<category>/]<name>`, unresolved, so installs link through the registry layout. */
  dir: string;
  skillMd: string;
}

/**
 * Security boundary for registry content: the skill dir (after following symlinks) must stay
 * inside `<root>/skills` and its SKILL.md must be a regular file within the size cap.
 */
async function containedAt(root: string, ...segments: string[]): Promise<ContainedSkill | null> {
  try {
    const skillsRoot = await fs.promises.realpath(path.join(root, "skills"));
    const dir = path.join(root, "skills", ...segments);
    const real = await fs.promises.realpath(dir);
    if (!isInside(skillsRoot, real) || !(await fs.promises.stat(real)).isDirectory()) return null;
    const skillMd = path.join(real, "SKILL.md");
    const realSkillMd = await fs.promises.realpath(skillMd);
    if (!isInside(real, realSkillMd)) return null;
    const stat = await fs.promises.stat(realSkillMd);
    if (!stat.isFile() || stat.size > MAX_SKILL_MD_BYTES) return null;
    return { dir, skillMd: realSkillMd };
  } catch {
    return null;
  }
}

/** Child directories of `dir` with valid names, sorted; throws once `seen` passes the cap. */
async function childNames(dir: string, root: string, seen: { count: number }, maxEntries: number): Promise<string[]> {
  let directory: fs.Dir;
  try {
    directory = await fs.promises.opendir(dir);
  } catch {
    return [];
  }
  const names: string[] = [];
  for await (const entry of directory) {
    if (++seen.count > maxEntries) {
      throw new ValidationError(`Registry at ${root} has more than ${maxEntries} entries in skills/.`);
    }
    if ((entry.isDirectory() || entry.isSymbolicLink()) && isValidSkillName(entry.name)) {
      names.push(entry.name);
    }
  }
  return names.sort();
}

/**
 * Finds `<root>/skills/<name>`, or `<root>/skills/<category>/<name>` for registries that group
 * skills one level deep. A flat skill wins; between categories the first in sort order wins.
 */
export async function resolveContainedSkill(root: string, name: string): Promise<ContainedSkill | null> {
  if (!isValidSkillName(name)) return null;
  const flat = await containedAt(root, name);
  if (flat) return flat;
  const skillsDir = path.join(root, "skills");
  for (const category of await childNames(skillsDir, root, { count: 0 }, MAX_SKILL_ENTRIES)) {
    if (fs.existsSync(path.join(skillsDir, category, "SKILL.md"))) continue;
    const nested = await containedAt(root, category, name);
    if (nested) return nested;
  }
  return null;
}

export async function discoverRegistrySkills(
  root: string,
  { maxEntries = MAX_SKILL_ENTRIES }: { maxEntries?: number } = {}
): Promise<DiscoveredSkill[]> {
  const skillsDir = path.join(root, "skills");
  const seen = { count: 0 };
  const names = new Set<string>();
  const categories: string[] = [];
  for (const name of await childNames(skillsDir, root, seen, maxEntries)) {
    if (fs.existsSync(path.join(skillsDir, name, "SKILL.md"))) names.add(name);
    else categories.push(name);
  }
  for (const category of categories) {
    for (const name of await childNames(path.join(skillsDir, category), root, seen, maxEntries)) names.add(name);
  }
  const skills: DiscoveredSkill[] = [];
  for (const name of [...names].sort()) {
    const contained = await resolveContainedSkill(root, name);
    if (!contained) continue;
    const content = await fs.promises.readFile(contained.skillMd, "utf8");
    skills.push({ name, description: extractSkillDescription(content) });
  }
  return skills;
}
