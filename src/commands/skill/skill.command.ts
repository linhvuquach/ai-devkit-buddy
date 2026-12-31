import { checkbox } from "@inquirer/prompts";
import { Command, InvalidArgumentError, Option } from "commander";
import path from "path";
import { BUILTIN_SKILL_REGISTRY, CLI_NAME } from "../../constants";
import { findSkills, rebuildIndex } from "../../services/skill/index/index.service";
import {
  addSkills,
  listGlobalSkills,
  listInstallableSkills,
  listInstalledSkills,
  removeSkill,
} from "../../services/skill/installer/installer.service";
import { getBuiltinSkills } from "../../services/skill/skill-builtins";
import { addRegistry, removeRegistry, updateRegistries } from "../../services/skill/skill.service";
import type { EnvironmentCode, SkillInstallMode } from "../../types";
import { parseEnvironmentCodes } from "../../util/env";
import { CliError, withErrorHandler } from "../../util/errors";
import { isInteractive, ui } from "../../util/terminal-ui";
import {
  renderGlobalSkills,
  renderInstallResults,
  renderProjectSkills,
  renderRegistrySkills,
  renderRegistryStatus,
  renderSearchResults,
  renderUpdateSummary,
} from "./skill.render";

const DEFAULT_FIND_LIMIT = 10;

interface ScopeFlags {
  global?: boolean;
  env?: string[];
}

function envCodes(flags: ScopeFlags): EnvironmentCode[] | undefined {
  return flags.env ? parseEnvironmentCodes(flags.env) : undefined;
}

function positiveInt(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new InvalidArgumentError("Expected a positive integer.");
  return parsed;
}

const envOption = () => new Option("-e, --env <env...>", "target environments (claude, cursor, codex)");

async function pickSkillNames(projectDir: string, registry: string): Promise<string[]> {
  if (!isInteractive()) {
    throw new CliError(
      `No skill name given and no TTY to prompt. Run: ${CLI_NAME} skill add ${registry} <skill-name>`
    );
  }
  const available = await listInstallableSkills(projectDir, registry);
  if (!available.length) throw new CliError(`Registry ${registry} has no installable skills.`);
  return checkbox({
    message: `Select skills from ${registry}:`,
    choices: available.map((skill) => ({ name: `${skill.name} - ${skill.description}`, value: skill.name })),
  });
}

export function registerSkillCommands(program: Command, projectDir: string): void {
  const skill = program.command("skill").description("Install, search and manage agent skills");

  skill
    .command("add [registry] [names...]")
    .description("Install skills from a registry (interactive picker when no name is given)")
    .option("--built-in", "install every built-in skill")
    .option("-g, --global", "install into the home directory instead of the project")
    .addOption(envOption())
    .addOption(new Option("--mode <mode>", "install mode").choices(["link", "copy"]))
    .option("--overwrite", "replace an existing symlink when installing with --mode copy")
    .option("--manual-only", "install a copy the model cannot auto-invoke (disable-model-invocation: true)")
    .action(
      withErrorHandler(
        async (
          registryArg: string | undefined,
          nameArgs: string[],
          flags: ScopeFlags & { builtIn?: boolean; mode?: SkillInstallMode; overwrite?: boolean; manualOnly?: boolean }
        ) => {
          if (flags.manualOnly && flags.mode === "link") {
            throw new CliError("--manual-only installs a copy; it cannot be combined with --mode link.");
          }
          const registry = flags.builtIn ? BUILTIN_SKILL_REGISTRY : registryArg;
          if (!registry) {
            throw new CliError(`Specify a registry. Run: ${CLI_NAME} skill add <registry> <skill-name> (or --built-in)`);
          }
          const names = flags.builtIn
            ? (await getBuiltinSkills()).map((builtin) => builtin.name)
            : nameArgs.length
              ? nameArgs
              : await pickSkillNames(projectDir, registry);
          if (!names.length) {
            ui.warn(flags.builtIn ? `There are no built-in skills any more. Try: ${CLI_NAME} preset list` : "Nothing selected.");
            return;
          }
          const results = await addSkills(registry, names, {
            projectDir,
            global: flags.global,
            environments: envCodes(flags),
            mode: flags.manualOnly ? "copy" : flags.mode,
            manualOnly: flags.manualOnly,
            overwrite: flags.overwrite,
          });
          renderInstallResults(results);
          if (flags.manualOnly && results.some((result) => result.action === "skipped")) {
            ui.warn("Some skills were already installed and were left unchanged, so they can still run on their own. Remove them first (skill remove <name>), then add them again with --manual-only.");
          }
          if (results.some((result) => result.action === "conflict")) process.exitCode = 1;
        }
      )
    );

  skill
    .command("list [registry]")
    .description("List installed project skills, global skills with -g, or the skills a registry offers")
    .option("-g, --global", "list skills installed in the home directory")
    .addOption(envOption())
    .action(
      withErrorHandler(async (registry: string | undefined, flags: ScopeFlags) => {
        if (registry) {
          if (flags.global || flags.env) throw new CliError("--global and --env do not apply when listing a registry.");
          renderRegistrySkills(registry, await listInstallableSkills(projectDir, registry));
          return;
        }
        if (flags.env && !flags.global) throw new CliError("--env filters global skills only; add --global.");
        if (flags.global) renderGlobalSkills(await listGlobalSkills(envCodes(flags)));
        else renderProjectSkills(await listInstalledSkills(projectDir));
      })
    );

  skill
    .command("remove <name>")
    .description("Uninstall a skill")
    .option("-g, --global", "remove from the home directory")
    .addOption(envOption())
    .action(
      withErrorHandler(async (name: string, flags: ScopeFlags) => {
        const removed = await removeSkill(name, { projectDir, global: flags.global, environments: envCodes(flags) });
        if (!removed.length) ui.info(`Skill ${name} was not installed.`);
        for (const target of removed) ui.success(`removed ${target}`);
      })
    );

  skill
    .command("find <keyword>")
    .description("Search skills across all registries")
    .option("--refresh", "rebuild the index from every registry first")
    .option("--limit <n>", "maximum results", positiveInt, DEFAULT_FIND_LIMIT)
    .option("--all", "show every match")
    .action(
      withErrorHandler(async (keyword: string, flags: { refresh?: boolean; limit: number; all?: boolean }) => {
        const results = await findSkills(projectDir, keyword, { refresh: flags.refresh });
        renderSearchResults(results, keyword, flags.all ? undefined : flags.limit);
      })
    );

  skill
    .command("update [registry-id]")
    .description("Pull cached git registries and refresh the index")
    .action(
      withErrorHandler(async (registryId: string | undefined) => {
        const summary = await updateRegistries(projectDir, registryId);
        renderUpdateSummary(summary);
        if (summary.some((item) => item.status === "failed")) process.exitCode = 1;
      })
    );

  skill
    .command("add-registry <id> <source>")
    .description("Register a git URL or local folder (file://, absolute or ./relative path)")
    .option("-g, --global", "write to the global config")
    .option("-f, --force", "replace a conflicting source")
    .action(
      withErrorHandler(async (id: string, source: string, flags: { global?: boolean; force?: boolean }) => {
        const { status, indexed } = await addRegistry(id, source, { projectDir, ...flags });
        renderRegistryStatus(id, status);
        if (indexed?.status === "failed") ui.warn(`Registered, but indexing failed: ${indexed.error}`);
      })
    );

  skill
    .command("remove-registry <id>")
    .description("Unregister a registry (-g also deletes its cached clone)")
    .option("-g, --global", "remove from the global config")
    .action(
      withErrorHandler(async (id: string, flags: { global?: boolean }) => {
        renderRegistryStatus(id, await removeRegistry(id, { projectDir, global: flags.global }));
      })
    );

  skill
    .command("rebuild-index")
    .description("Rebuild the search index from every registry")
    .option("--output <path>", "write the index to this file")
    .action(
      withErrorHandler(async (flags: { output?: string }) => {
        const index = await rebuildIndex(projectDir, flags.output ? path.resolve(projectDir, flags.output) : undefined);
        ui.success(`Indexed ${index.skills.length} skills.`);
      })
    );
}
