import { createHash } from "crypto";
import fs from "fs-extra";
import matter from "gray-matter";
import path from "path";
import type { ProjectConfig } from "../../types";
import { getGlobalSkillPath, getSkillPath } from "../../util/env";
import type { ScannedSkill } from "./doctor.types";

async function scanDir(dir: string, scope: ScannedSkill["scope"], environment: string): Promise<ScannedSkill[]> {
  if (!(await fs.pathExists(dir))) return [];
  const out: ScannedSkill[] = [];
  for (const entry of (await fs.readdir(dir)).sort()) {
    const skillFile = path.join(dir, entry, "SKILL.md");
    // pathExists follows symlinks, so a symlinked skill folder counts too.
    if (!(await fs.pathExists(skillFile))) continue;
    let data: Record<string, unknown> = {};
    const raw = await fs.readFile(skillFile, "utf8");
    try {
      data = matter(raw).data;
    } catch {
      // Unreadable frontmatter still counts as an installed skill with no description.
    }
    out.push({
      name: entry,
      description: typeof data.description === "string" ? data.description.trim() : "",
      modelInvocable: data["disable-model-invocation"] !== true,
      realPath: await fs.realpath(path.join(dir, entry)),
      scope,
      environment,
      contentHash: createHash("sha1")
        .update(raw.replace(/\r\n/g, "\n").replace(/^disable-model-invocation:.*\n/m, ""))
        .digest("hex"),
    });
  }
  return out;
}

/** Skill folders that are symlinks leading nowhere, so the agent cannot see the skill. */
export async function scanBrokenLinks(config: ProjectConfig, projectDir: string, global: boolean): Promise<string[]> {
  const dirs = config.environments.flatMap((code) => [
    getSkillPath(code, projectDir),
    ...(global ? [getGlobalSkillPath(code)] : []),
  ]);
  const broken: string[] = [];
  for (const dir of new Set(dirs)) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink() && !(await fs.pathExists(full))) broken.push(full);
    }
  }
  return broken.sort();
}

/** Installed skills across the config's environments; one entry per name per scope. */
export async function scanInstalledSkills(
  config: ProjectConfig | null,
  projectDir: string,
  global: boolean
): Promise<ScannedSkill[]> {
  const environments = config?.environments ?? [];
  const dirs: Array<[string, ScannedSkill["scope"], string]> = [];
  for (const code of environments) {
    dirs.push([getSkillPath(code, projectDir), "project", code]);
    if (global) dirs.push([getGlobalSkillPath(code), "global", code]);
  }
  const seen = new Set<string>();
  const skills: ScannedSkill[] = [];
  for (const [dir, scope, environment] of dirs) {
    for (const skill of await scanDir(dir, scope, environment)) {
      const key = `${scope}:${environment}:${skill.name}:${skill.realPath}`;
      if (seen.has(key)) continue;
      seen.add(key);
      skills.push(skill);
    }
  }
  return skills;
}
