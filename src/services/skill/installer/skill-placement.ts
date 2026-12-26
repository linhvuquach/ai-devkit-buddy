import fs from "fs-extra";
import path from "path";
import type { SkillInstallAction, SkillInstallMode, SkillInstallResult } from "../../../types";
import { skillCacheDir } from "../../../constants";
import { ValidationError } from "../../../util/errors";
import { isInside, lstatOrNull } from "../../../util/fs";
import { markManualOnly, parseFrontmatter } from "../skill-frontmatter";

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

/** The marked SKILL.md text, or an error if the edit would not yield a parseable `true`. */
async function markedContent(skillMd: string): Promise<{ content: string; patched: string }> {
  const content = await fs.readFile(skillMd, "utf8");
  const patched = markManualOnly(content);
  try {
    if (parseFrontmatter(patched).data["disable-model-invocation"] === true) return { content, patched };
  } catch {
    // Unparseable after the edit: reported below.
  }
  throw new ValidationError(
    `Cannot mark ${skillMd} manual-only: add "disable-model-invocation: true" to its frontmatter by hand.`
  );
}

/** Writes only to a real file in a real directory, so a symlink cannot redirect the edit. */
async function assertPatchable(target: string): Promise<string> {
  const skillMd = path.join(target, "SKILL.md");
  if (!(await lstatOrNull(target))?.isDirectory() || !(await lstatOrNull(skillMd))?.isFile()) {
    throw new ValidationError(`Cannot mark ${target} manual-only: SKILL.md is not a regular file in a real directory.`);
  }
  return skillMd;
}

/** Symlinked parents can point a target into registry content, which must never be written. */
async function assertOutsideRegistries(target: string, source: string): Promise<void> {
  let existing = target;
  while (!(await lstatOrNull(existing))) existing = path.dirname(existing);
  const real = await fs.realpath(existing).catch(() => existing);
  if ((await lstatOrNull(existing))?.isSymbolicLink() && existing === target) return;
  for (const root of [path.dirname(source), skillCacheDir()]) {
    const realRoot = await fs.realpath(root).catch(() => null);
    if (realRoot && (real === realRoot || isInside(realRoot, real))) {
      throw new ValidationError(`Cannot mark ${target} manual-only: it resolves into registry content (${realRoot}).`);
    }
  }
}

/** Everything that can fail for a manual-only skill, checked before the first write. */
async function preflight({ source }: ResolvedSkill, target: string): Promise<void> {
  await assertOutsideRegistries(target, source);
  await markedContent(path.join(source, "SKILL.md"));
  const existing = await lstatOrNull(target);
  if (existing && !existing.isSymbolicLink()) await markedContent(await assertPatchable(target));
}

async function patchManualOnly(target: string): Promise<boolean> {
  const skillMd = await assertPatchable(target);
  const { content, patched } = await markedContent(skillMd);
  if (patched === content) return false;
  // A copy of a read-only source keeps that mode.
  await fs.chmod(skillMd, (await fs.stat(skillMd)).mode | 0o200);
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
  for (const dir of dirs) {
    for (const skill of skills) {
      if (skill.manualOnly) await preflight(skill, path.join(dir, skill.name));
    }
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
