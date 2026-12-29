import { Command } from "commander";
import { CLI_NAME, CONFIG_FILE, LOCK_FILE, PACKAGE_VERSION } from "./constants";
import { doctor, type DoctorFlags } from "./commands/doctor";
import { init } from "./commands/init";
import { install } from "./commands/install";
import { gate, type GateFlags } from "./commands/gate";
import { lock } from "./commands/lock";
import { presetApply, presetList, type PresetApplyFlags } from "./commands/preset";
import { registerSkillCommands } from "./commands/skill/skill.command";
import { stackInit, type StackInitFlags } from "./commands/stack";
import { withErrorHandler } from "./util/errors";

export function createProgram(projectDir: string = process.cwd()): Command {
  const program = new Command(CLI_NAME)
    .description("Install and manage agent skills for Claude Code, Cursor and Codex")
    .version(PACKAGE_VERSION, "-v, --version")
    .showHelpAfterError();

  program
    .command("init")
    .description(`Pick environments, write ${CONFIG_FILE} and install built-in skills`)
    .option("-e, --environment <envs>", "comma-separated environments: claude, cursor, codex (legacy: both)")
    .option("--built-in", "install every built-in skill and command template without prompting")
    .option("-a, --all", "alias for --built-in")
    .option("-y, --yes", "never prompt (requires --environment)")
    .option("--overwrite", "replace existing command templates")
    .action(
      withErrorHandler(async (flags: { environment?: string; builtIn?: boolean; all?: boolean; yes?: boolean; overwrite?: boolean }) => {
        await init({ ...flags, builtIn: flags.builtIn || flags.all }, projectDir);
      })
    );

  program
    .command("install")
    .description(`Reconcile the project with ${CONFIG_FILE}`)
    .option("-c, --config <path>", "config file to install from", CONFIG_FILE)
    .option("--overwrite", "replace symlinks that block copy installs, and locked skills that differ from the lockfile")
    .action(withErrorHandler((flags: { config: string; overwrite?: boolean }) => install(flags, projectDir)));

  program
    .command("lock")
    .description(`Pin installed skills to exact versions in ${LOCK_FILE}`)
    .option("--update", "re-resolve every skill to the latest")
    .action(withErrorHandler((flags: { update?: boolean }) => lock(flags, projectDir)));

  const preset = program.command("preset").description("Install a curated set of skills");
  preset.command("list").description("List the available presets").action(withErrorHandler(() => presetList()));
  preset
    .command("apply <name>")
    .description("Install a preset's skills and record them in the project config")
    .option("-e, --environment <envs>", "comma-separated environments (default: the project's)")
    .option("--stack", "also run stack init")
    .option("--dry-run", "print what would be installed without writing")
    .action(withErrorHandler((name: string, flags: PresetApplyFlags) => presetApply(name, flags, projectDir)));

  program
    .command("gate")
    .description("Run the project's quality checks and fail on weakened tests or lint rules")
    .option("--base <ref>", "compare against this git ref (default: HEAD)")
    .option("--json", "print the report as JSON")
    .action(withErrorHandler((flags: GateFlags) => gate(flags, projectDir)));

  program
    .command("doctor")
    .description("Check installed skills for collisions and report which pstack playbooks a harness supports")
    .option("--harness <harness>", "report playbook support for: claude-code, cursor")
    .option("--json", "print findings as JSON")
    .option("-g, --global", "also scan global skill directories")
    .action(withErrorHandler((flags: DoctorFlags) => doctor(flags, projectDir)));

  program
    .command("stack")
    .description("Manage the stack policy that keeps pstack, AI DevKit and other skill sets from colliding")
    .command("init")
    .description("Write the always-on rule, the stack-policy skill and one adapter per environment")
    .option("-e, --environment <envs>", "comma-separated environments: claude, cursor (default: the project's)")
    .option("--dry-run", "print what would be written without writing")
    .option("--gates", "also write CONSTRAINTS.md and a gate config for `gate`")
    .action(withErrorHandler((flags: StackInitFlags) => stackInit(flags, projectDir)));

  registerSkillCommands(program, projectDir);
  return program;
}
