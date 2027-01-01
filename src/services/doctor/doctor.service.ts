import fs from "fs-extra";
import path from "path";
import { CAPABILITIES_FILE, CLI_NAME } from "../../constants";
import { readProjectConfig } from "../../lib/config";
import { ValidationError } from "../../util/errors";
import { evaluateSupport, loadCapabilityMap } from "../stack/capabilities";
import {
  HARNESS_IDS,
  STACK_BLOCK_START,
  STACK_RULE_FILE_CLAUDE,
  STACK_RULE_FILE_CURSOR,
  type HarnessId,
} from "../stack/types";
import { listPresets } from "../preset/preset.service";
import { isPstackEnabledForClaude } from "../stack/pstack";
import { runChecks } from "./checks";
import type { DoctorReport, Finding } from "./doctor.types";
import { scanBrokenLinks, scanInstalledSkills } from "./scan";

export interface DoctorOptions {
  harness?: string;
  global?: boolean;
  /** Capability map location; defaults to the bundled one. */
  capabilitiesFile?: string;
}

export function parseHarness(input: string): HarnessId {
  const value = input === "claude" ? "claude-code" : input;
  if (!(HARNESS_IDS as readonly string[]).includes(value)) {
    throw new ValidationError(`Unknown harness "${input}". Use one of: ${HARNESS_IDS.join(", ")} (alias: claude).`);
  }
  return value as HarnessId;
}

async function hasPolicyRule(projectDir: string): Promise<boolean> {
  if (await fs.pathExists(path.join(projectDir, STACK_RULE_FILE_CURSOR))) return true;
  const claudeMd = path.join(projectDir, STACK_RULE_FILE_CLAUDE);
  return (await fs.pathExists(claudeMd)) && (await fs.readFile(claudeMd, "utf8")).includes(STACK_BLOCK_START);
}

export async function runDoctor(projectDir: string, options: DoctorOptions = {}): Promise<DoctorReport> {
  // Validate before any IO so a typo fails fast.
  const harness = options.harness === undefined ? undefined : parseHarness(options.harness);

  const config = await readProjectConfig(projectDir);
  let findings: Finding[];
  if (!config) {
    findings = [{ level: "info", code: "DR000", message: "No project config, nothing to check." }];
  } else {
    const skills = await scanInstalledSkills(config, projectDir, Boolean(options.global));
    const presetSkills = new Set(
      (await listPresets()).flatMap((preset) =>
        preset.skills.filter((group) => !group.manualOnly).flatMap((group) => group.names.map((name) => `${group.registry}/${name}`))
      )
    );
    findings = runChecks({ skills, hasPolicyRule: await hasPolicyRule(projectDir), config, presetSkills });
    if (
      config.environments.includes("claude") &&
      (await hasPolicyRule(projectDir)) &&
      !(await isPstackEnabledForClaude(projectDir))
    ) {
      findings.push({
        level: "warn",
        code: "DR008",
        message:
          "pstack is not enabled for this project in Claude Code, so the Quick lane has no playbooks. In Claude Code: /plugin install pstack@cursor-plugins",
        skills: [],
      });
    }
    const broken = await scanBrokenLinks(config, projectDir, Boolean(options.global));
    if (broken.length) {
      findings.push({
        level: "error",
        code: "DR007",
        message: `Broken skill link(s): ${broken.map((link) => path.relative(projectDir, link)).join(", ")}. Run: ${CLI_NAME} install`,
        skills: [...new Set(broken.map((link) => path.basename(link)))].sort(),
      });
    }
  }

  const report: DoctorReport = { findings };
  if (harness) {
    const map = await loadCapabilityMap(options.capabilitiesFile ?? CAPABILITIES_FILE);
    report.support = { harness, pstack: map.pstack, playbooks: evaluateSupport(map, harness) };
  }
  return report;
}
