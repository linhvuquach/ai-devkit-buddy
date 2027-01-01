import path from "path";
import { CLI_NAME } from "../constants";
import {
  AI_DEVKIT_CONFIG_FILE,
  AI_DEVKIT_REGISTRY,
  ensureAiDevkitEnvironments,
} from "../services/preset/ai-devkit-config";
import {
  applyPreset,
  listPresets,
  loadPreset,
  planPreset,
  resolvePresetEnvironments,
} from "../services/preset/preset.service";
import { ui } from "../util/terminal-ui";
import { renderInstallReport } from "./skill/skill.render";
import { stackInit } from "./stack";

export interface PresetApplyFlags {
  environment?: string;
  stack?: boolean;
  dryRun?: boolean;
}

export async function presetList(): Promise<void> {
  const presets = await listPresets();
  if (!presets.length) {
    ui.info("No presets available.");
    return;
  }
  ui.table({
    headers: ["Preset", "Skills", "Description"],
    rows: presets.map((preset) => [
      preset.name,
      String(preset.skills.reduce((total, group) => total + group.names.length, 0)),
      preset.description,
    ]),
  });
  ui.info(`Apply with: ${CLI_NAME} preset apply <name>`);
}

export async function presetApply(name: string, flags: PresetApplyFlags, projectDir: string): Promise<void> {
  const preset = await loadPreset(name);
  const environments = await resolvePresetEnvironments(projectDir, flags.environment);

  if (flags.dryRun) {
    const plan = await planPreset(preset, projectDir, environments);
    ui.warn("Dry run: nothing was written and no registry was fetched.");
    ui.table({
      headers: ["Action", "Skill", "Mode", "Path"],
      rows: plan.map((item) => [
        item.action,
        `${item.registry}/${item.name}`,
        item.manualOnly ? "manual-only" : "normal",
        path.relative(projectDir, item.target),
      ]),
    });
    if (plan.some((item) => item.action === "unknown-registry")) process.exitCode = 1;
  } else {
    const report = await applyPreset(preset, projectDir, environments);
    renderInstallReport(report);
    if (report.results.some((result) => result.registry === AI_DEVKIT_REGISTRY)) {
      const action = await ensureAiDevkitEnvironments(projectDir, environments);
      if (action === "unreadable") {
        ui.warn(`${AI_DEVKIT_CONFIG_FILE} could not be read and was left alone; ai-devkit may not see these skills.`);
      } else if (action !== "unchanged") {
        ui.info(`${action === "created" ? "Created" : "Updated"} ${AI_DEVKIT_CONFIG_FILE} so ai-devkit can see the skills.`);
      }
    }
    if (report.results.some((result) => result.action === "skipped")) {
      ui.warn(
        "Skipped skills were already there and were left unchanged, including their source and whether they can run on their own. To replace one: skill remove <name>, then apply again."
      );
    }
    if (report.results.some((result) => result.action === "conflict")) {
      ui.warn("To resolve a preset conflict: skill remove <name>, then apply again.");
    }
    if (report.failures.length) {
      ui.warn(`${report.failures.length} group(s) failed. Fix the cause and apply the preset again.`);
    }
    if (report.failures.length || report.results.some((result) => result.action === "conflict")) {
      process.exitCode = 1;
    }
  }

  if (flags.stack) await stackInit({ environment: environments.join(","), dryRun: flags.dryRun }, projectDir);
}
