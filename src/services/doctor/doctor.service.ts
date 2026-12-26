import fs from "fs-extra";
import path from "path";
import { MAX_SKILL_MD_BYTES } from "../../constants";
import { readProjectConfig } from "../../lib/config";
import type { EnvironmentCode } from "../../types";
import { getAllEnvironments, getSkillPath } from "../../util/env";
import { errorMessage } from "../../util/errors";
import { lstatOrNull } from "../../util/fs";
import { parseFrontmatter } from "../skill/skill-frontmatter";

export interface Finding {
  level: "error" | "warning";
  code: string;
  message: string;
}

export interface Diagnosis {
  checked: number;
  findings: Finding[];
}

/** Skills that take over the whole workflow. Matched by name; prose is not analysed. */
const ROUTERS = new Set(["dev-lifecycle", "using-agent-skills", "using-superpowers", "poteto-mode"]);
const TDD_SKILLS = new Set(["tdd", "test-driven-development"]);
const MAX_DESCRIPTION = 1024;

interface Skill {
  folder: string;
  name: string;
  description: string;
  manualOnly: boolean;
}

async function readSkill(dir: string, folder: string): Promise<Skill> {
  const skillMd = path.join(dir, folder, "SKILL.md");
  const stat = await fs.stat(skillMd);
  if (!stat.isFile() || stat.size > MAX_SKILL_MD_BYTES) throw new Error("SKILL.md is not a file within the size limit");
  const { data } = parseFrontmatter(await fs.readFile(skillMd, "utf8"));
  return {
    folder,
    name: typeof data.name === "string" ? data.name : folder,
    description: typeof data.description === "string" ? data.description.trim() : "",
    manualOnly: data["disable-model-invocation"] === true,
  };
}

async function skillFolders(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return entries
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort();
}

function inspect(skills: readonly Skill[], where: string): Finding[] {
  const findings: Finding[] = [];
  const add = (level: Finding["level"], code: string, message: string) =>
    findings.push({ level, code, message: `${where}: ${message}` });

  const automatic = skills.filter((skill) => !skill.manualOnly);
  const routers = automatic.filter((skill) => ROUTERS.has(skill.name)).map((skill) => skill.folder);
  if (routers.length > 1) add("error", "multiple-routers", `several routers can fire on their own: ${routers.join(", ")}`);
  const tdd = automatic.filter((skill) => TDD_SKILLS.has(skill.name)).map((skill) => skill.folder);
  if (tdd.length > 1) add("warning", "multiple-tdd", `several TDD skills can fire on their own: ${tdd.join(", ")}`);

  const byName = new Map<string, string[]>();
  for (const { name, folder } of skills) byName.set(name, [...(byName.get(name) ?? []), folder]);
  for (const [name, folders] of byName) {
    if (folders.length > 1) add("error", "duplicate-name", `"${name}" is declared by ${folders.join(", ")}`);
  }

  for (const { folder, name, description } of skills) {
    if (name !== folder) add("warning", "name-mismatch", `${folder} declares the name "${name}"`);
    if (!description) add("warning", "no-description", `${folder} has no description`);
    else if (description.length > MAX_DESCRIPTION) {
      add("warning", "long-description", `${folder} description is ${description.length} characters`);
    }
  }
  return findings;
}

/** Read-only check of the project's skill directories. Plugins and global skills are not inspected. */
export async function diagnose(projectDir: string): Promise<Diagnosis> {
  const config = await readProjectConfig(projectDir);
  const codes: EnvironmentCode[] = config?.environments.length
    ? config.environments
    : getAllEnvironments().map((env) => env.code);
  const report: Diagnosis = { checked: 0, findings: [] };

  for (const code of codes) {
    const dir = getSkillPath(code, projectDir);
    const where = path.relative(projectDir, dir);
    const skills: Skill[] = [];
    for (const folder of await skillFolders(dir)) {
      report.checked++;
      try {
        skills.push(await readSkill(dir, folder));
      } catch (error) {
        const reason = errorMessage(error).split("\n")[0];
        report.findings.push({ level: "error", code: "unreadable", message: `${where}: ${folder}: ${reason}` });
      }
    }
    report.findings.push(...inspect(skills, where));
    for (const { name } of config?.skills ?? []) {
      const entry = await lstatOrNull(path.join(dir, name));
      if (!entry?.isDirectory() && !entry?.isSymbolicLink()) {
        report.findings.push({ level: "error", code: "missing-skill", message: `${where}: ${name} is configured but not installed` });
      }
    }
  }
  return report;
}
