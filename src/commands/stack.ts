import { CLI_NAME } from "../constants";
import { readProjectConfig } from "../lib/config";
import { harnessForEnvironment, stackInitProject, type StackInitReport } from "../services/stack/stack.service";
import type { HarnessId } from "../services/stack/types";
import type { EnvironmentCode } from "../types";
import { parseEnvironmentCodes } from "../util/env";
import { ConfigNotFoundError, ValidationError } from "../util/errors";
import { ui } from "../util/terminal-ui";

export interface StackInitFlags {
  environment?: string;
  dryRun?: boolean;
  gates?: boolean;
}

async function resolveEnvironments(flags: StackInitFlags, projectDir: string): Promise<EnvironmentCode[]> {
  if (flags.environment) return parseEnvironmentCodes(flags.environment);
  const config = await readProjectConfig(projectDir);
  if (config?.environments.length) return config.environments;
  throw new ConfigNotFoundError(
    `No environments given and no project config found. Pass -e <envs> or run: ${CLI_NAME} init`
  );
}

function renderReport(report: StackInitReport): void {
  if (report.dryRun) ui.warn("Dry run: nothing was written.");
  ui.table({
    headers: ["Action", "Item", "Path"],
    rows: report.items.map((item) => [item.action, `${item.harness} ${item.kind}`, item.path]),
  });
}

export async function stackInit(flags: StackInitFlags, projectDir: string, templatesDir?: string): Promise<void> {
  const environments = await resolveEnvironments(flags, projectDir);
  const harnesses: HarnessId[] = [];
  for (const code of environments) {
    const harness = harnessForEnvironment(code);
    if (harness) harnesses.push(harness);
    else ui.warn(`Skipping ${code}: stack policy does not support it yet.`);
  }
  if (!harnesses.length) {
    throw new ValidationError("No supported environment for stack init. Supported: claude, cursor.");
  }
  renderReport(await stackInitProject({ projectDir, harnesses, dryRun: flags.dryRun, gates: flags.gates, templatesDir }));
}
