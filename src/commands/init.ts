import { checkbox } from "@inquirer/prompts";
import { CLI_NAME } from "../constants";
import { addEnvironments, emptyProjectConfig, readProjectConfig, writeProjectConfig } from "../lib/config";
import type { EnvironmentCode } from "../types";
import { getAllEnvironments, parseEnvironmentCodes } from "../util/env";
import { CliError } from "../util/errors";
import { isInteractive, ui } from "../util/terminal-ui";

export interface InitOptions {
  environment?: string;
  builtIn?: boolean;
  yes?: boolean;
}

function rerunCommand(options: InitOptions): string {
  return `${CLI_NAME} init -e claude,cursor,codex --yes${options.builtIn ? " --built-in" : ""}`;
}

async function chooseEnvironments(options: InitOptions, current: EnvironmentCode[]): Promise<EnvironmentCode[]> {
  if (options.environment) return parseEnvironmentCodes(options.environment);
  if (options.yes) throw new CliError(`--yes needs --environment. Run: ${rerunCommand(options)}`);
  if (!isInteractive()) throw new CliError(`No TTY to prompt for environments. Run: ${rerunCommand(options)}`);
  const codes = await checkbox<EnvironmentCode>({
    message: "Select AI agents to configure:",
    choices: getAllEnvironments().map((env) => ({ name: env.name, value: env.code, checked: current.includes(env.code) })),
    required: true,
  });
  return codes;
}

export async function init(options: InitOptions, projectDir: string): Promise<void> {
  const existing = (await readProjectConfig(projectDir)) ?? emptyProjectConfig();
  const environments = await chooseEnvironments(options, existing.environments);

  await writeProjectConfig(projectDir, addEnvironments(existing, environments));
  ui.success(`Configured environments: ${environments.join(", ")}`);
  if (options.builtIn) ui.warn("There are no built-in skills or commands any more, so nothing was installed.");
  ui.info(`Install a curated set with: ${CLI_NAME} preset apply lifecycle-core --stack`);
}
