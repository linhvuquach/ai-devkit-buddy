import { BUILTIN_SKILL_REGISTRY, CLI_NAME } from "../../constants";
import type { ProjectConfig } from "../../types";
import {
  LIFECYCLE_SKILL,
  MAX_DESCRIPTION_CHARS,
  MAX_TOTAL_DESCRIPTION_CHARS,
  POLICY_SKILLS,
  POTETO_SKILL,
  ROUTER_SKILLS,
  TDD_SKILLS,
} from "./known-skills";
import type { Finding, ScannedSkill } from "./doctor.types";

export interface CheckInput {
  skills: ScannedSkill[];
  /** True when CLAUDE.md carries the stack block or the cursor rule file exists. */
  hasPolicyRule: boolean;
  config: ProjectConfig | null;
  /** `<registry>/<name>` of skills the bundled presets leave model-invocable on purpose. */
  presetSkills?: ReadonlySet<string>;
}

function names(skills: readonly ScannedSkill[]): string[] {
  return [...new Set(skills.map((skill) => skill.name))].sort();
}

function installed(skills: readonly ScannedSkill[], wanted: readonly string[]): string[] {
  const present = new Set(skills.map((skill) => skill.name));
  return wanted.filter((name) => present.has(name));
}

export function runChecks({ skills, hasPolicyRule, config, presetSkills }: CheckInput): Finding[] {
  const findings: Finding[] = [];

  const routers = installed(skills, ROUTER_SKILLS);
  if (routers.length > 1) {
    findings.push({
      level: "error",
      code: "DR001",
      message: `${routers.length} routers are installed (${routers.join(", ")}). Keep one front door and remove the others.`,
      skills: routers,
    });
  }

  const hasPolicySkill = installed(skills, POLICY_SKILLS).length > 0;
  const both = installed(skills, [POTETO_SKILL, LIFECYCLE_SKILL]);
  if (both.length === 2 && !hasPolicySkill && !hasPolicyRule) {
    findings.push({
      level: "warn",
      code: "DR002",
      message: `${POTETO_SKILL} and ${LIFECYCLE_SKILL} are both installed but no precedence policy exists. Run: ${CLI_NAME} stack init`,
      skills: both,
    });
  }

  const tdd = installed(skills, TDD_SKILLS);
  if (tdd.length > 1) {
    findings.push({
      level: "warn",
      code: "DR003",
      message: `More than one TDD skill is installed (${tdd.join(", ")}). Keep one.`,
      skills: tdd,
    });
  }
  const shadowed = names(skills.filter((skill) => skill.scope === "project")).filter((name) =>
    skills.some(
      (project) =>
        project.name === name &&
        project.scope === "project" &&
        skills.some(
          (global) =>
            global.name === name &&
            global.scope === "global" &&
            global.environment === project.environment &&
            global.contentHash !== project.contentHash
        )
    )
  );
  if (shadowed.length) {
    findings.push({
      level: "warn",
      code: "DR003",
      message: `Installed in both project and global scope with different contents: ${shadowed.join(", ")}. The project copy shadows the global one.`,
      skills: shadowed,
    });
  }

  // One copy per skill: the same skill installed in claude and cursor is loaded by different tools, not both.
  const seenInvocable = new Set<string>();
  const invocable = skills.filter((skill) => {
    if (!skill.modelInvocable) return false;
    const key = `${skill.name}\0${skill.contentHash}`;
    if (seenInvocable.has(key)) return false;
    seenInvocable.add(key);
    return true;
  });
  const long = invocable.filter((skill) => skill.description.length > MAX_DESCRIPTION_CHARS);
  for (const skill of long) {
    findings.push({
      level: "warn",
      code: "DR004",
      message: `${skill.name} has a ${skill.description.length}-character description (over ${MAX_DESCRIPTION_CHARS}). It is loaded into every session.`,
      skills: [skill.name],
    });
  }
  const total = invocable.reduce((sum, skill) => sum + skill.description.length, 0);
  if (total > MAX_TOTAL_DESCRIPTION_CHARS) {
    findings.push({
      level: "warn",
      code: "DR004",
      message: `Model-invocable skill descriptions add up to ${total} characters (over ${MAX_TOTAL_DESCRIPTION_CHARS}). Trim some or install them manual-only.`,
    });
  }

  const hasFrontDoor = routers.length > 0 || skills.some((skill) => skill.name === LIFECYCLE_SKILL);
  if (hasFrontDoor) {
    const registryOf = new Map((config?.skills ?? []).map((ref) => [ref.name, ref.registry]));
    const exempt = new Set<string>([...ROUTER_SKILLS, LIFECYCLE_SKILL, ...POLICY_SKILLS]);
    const external = names(
      invocable.filter((skill) => !exempt.has(skill.name) && registryOf.get(skill.name) !== BUILTIN_SKILL_REGISTRY &&
          !presetSkills?.has(`${registryOf.get(skill.name)}/${skill.name}`))
    );
    if (external.length) {
      findings.push({
        level: "info",
        code: "DR005",
        message: `${external.length} model-invocable skill(s) are not from ${BUILTIN_SKILL_REGISTRY}: ${external.join(", ")}. Install them with \`${CLI_NAME} skill add --manual-only\` so they only run when named.`,
        skills: external,
      });
    }
  }

  const policies = installed(skills, POLICY_SKILLS);
  if (policies.length === POLICY_SKILLS.length) {
    findings.push({
      level: "warn",
      code: "DR006",
      message: `${POLICY_SKILLS.join(" and ")} are both installed, so two policies compete. Keep stack-policy.`,
      skills: policies,
    });
  }

  return findings;
}
