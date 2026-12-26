import fs from "fs-extra";
import path from "path";
import type { SkillInstallAction, SkillInstallMode, SkillInstallResult } from "../../../types";
import { ValidationError } from "../../../util/errors";
import { isInside, lstatOrNull } from "../../../util/fs";
import { markManualOnly } from "../skill-frontmatter";

/** A skill whose source folder passed the registry containment checks. */
export interface ResolvedSkill {
  registry: string;
  name: string;
  source: string;
  manualOnly: boolean;
}

export interface PlaceOptions {
  mode?: SkillInstallMode;
  overwrite?: boolean;
}

async function linkOrCopy(
  source: string,
  target: string,
  mode: SkillInstallMode,
  overwrite: boolean
): Promise<SkillInstallAction> {
  const existing = await lstatOrNull(target);
  if (existing) {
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
  return "copied";
}

/** Writes only to a real file in a real directory, so a symlink cannot redirect the edit. */
async function patchManualOnly(target: string): Promise<boolean> {
  const skillMd = path.join(target, "SKILL.md");
  if (!(await lstatOrNull(target))?.isDirectory() || !(await lstatOrNull(skillMd))?.isFile()) {
    throw new ValidationError(`Cannot mark ${target} manual-only: SKILL.md is not a regular file in a real directory.`);
  }
  const content = await fs.readFile(skillMd, "utf8");
  const patched = markManualOnly(content);
  if (patched === content) return false;
  await fs.writeFile(skillMd, patched);
  return true;
}

async function placeSkill(
  { source, manualOnly }: ResolvedSkill,
  target: string,
  { mode = "link", overwrite = false }: PlaceOptions
): Promise<SkillInstallAction> {
  if (!manualOnly) return linkOrCopy(source, target, mode, overwrite);
  const action = await linkOrCopy(source, target, "copy", overwrite);
  if (action === "conflict") return action;
  const patched = await patchManualOnly(target);
  return patched && action === "skipped" ? "marked" : action;
}

/** Puts every skill into every skill dir. An impossible mode is rejected before anything is written. */
export async function placeSkills(
  skills: readonly ResolvedSkill[],
  dirs: readonly string[],
  options: PlaceOptions
): Promise<SkillInstallResult[]> {
  if (options.mode === "link" && skills.some((skill) => skill.manualOnly)) {
    throw new ValidationError("--manual-only edits the installed SKILL.md, so it needs a copy. Drop --mode link.");
  }
  const results: SkillInstallResult[] = [];
  for (const dir of dirs) {
    for (const skill of skills) {
      const target = path.join(dir, skill.name);
      const action = await placeSkill(skill, target, options);
      results.push({ registry: skill.registry, name: skill.name, target, action });
    }
  }
  return results;
}
