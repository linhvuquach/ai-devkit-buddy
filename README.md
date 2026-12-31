# AI-DevKit Buddy

> A small package manager for AI agent skills: find, install and share `SKILL.md` folders across Claude Code, Cursor and Codex.

[![npm version](https://img.shields.io/npm/v/ai-devkit-buddy.svg)](https://www.npmjs.com/package/ai-devkit-buddy)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)

**AI-DevKit Buddy** is a CLI tool designed to help teams maintain consistent AI agent instructions across their projects. It ships a set of built-in skills and command templates, installs skills from any git or local registry, and records what you installed in `.ai-devkit-buddy.json` so a teammate can reproduce it with one command.

## Features

- **Multi-Agent Support**: Installs skills for **Claude Code** (`.claude/skills`), **Cursor** (`.cursor/skills`) and **OpenAI Codex** (`.agents/skills`).
- **Registries**: A registry is any git repo or local folder with `skills/<name>/SKILL.md`. The built-ins are just one registry.
- **Symlink by default**: Skills link into a shared cache (`~/.ai-devkit-buddy/skills-cache`), so one `skill update` refreshes every project. Use `--mode copy` for a local copy.
- **Search**: `skill find` searches an index of every registry you use.
- **Reproducible**: `.ai-devkit-buddy.json` lists environments, skills and extra registries; `install` replays it.

## Installation

You can use it directly with `npx` (recommended) or install it globally.

```bash
# Run directly
npx ai-devkit-buddy init

# Or install globally
npm install -g ai-devkit-buddy
```

## Usage

### Set up a project

```bash
# Interactive: pick agents, then built-in skills and commands
npx ai-devkit-buddy init

# Non-interactive: every built-in skill and command for Claude Code and Cursor
npx ai-devkit-buddy init -e claude,cursor --yes --built-in

# Reproduce a teammate's setup from .ai-devkit-buddy.json
npx ai-devkit-buddy install
```

| `init` flag              | Description                                                             |
| ------------------------ | ----------------------------------------------------------------------- |
| `-e, --environment`      | Comma-separated agents: `claude`, `cursor`, `codex` (`both` still works). |
| `--built-in`, `-a, --all` | Install every built-in skill and command template without prompting.   |
| `-y, --yes`              | Never prompt. Needs `-e`; installs nothing extra unless `--built-in`.   |
| `--overwrite`            | Replace existing command templates.                                     |

`install [-c <config>] [--overwrite]` applies a config file (default `.ai-devkit-buddy.json`) and exits non-zero on any failure or conflict.

### Manage skills

```bash
npx ai-devkit-buddy skill find interview            # search all registries
npx ai-devkit-buddy skill add anthropics/skills pdf # install one skill
npx ai-devkit-buddy skill add anthropics/skills     # pick interactively
npx ai-devkit-buddy skill add --built-in            # every built-in skill
npx ai-devkit-buddy skill list                      # what this project has
npx ai-devkit-buddy skill list anthropics/skills    # what a registry offers
npx ai-devkit-buddy skill remove pdf
npx ai-devkit-buddy skill update                    # pull cached registries
```

`skill add`, `list` and `remove` take `-g, --global` with `-e, --env <env...>` to work in your home directory instead of the project. `skill add` also takes `--mode link|copy` and `--manual-only`. `skill find` takes `--refresh`, `--limit <n>` and `--all`. The package ships a pre-built index of every official registry, so the first search works offline. `--refresh` clones the registries and rebuilds the index from their current content.

### Registries

```bash
npx ai-devkit-buddy skill add-registry acme/skills https://github.com/acme/skills.git
npx ai-devkit-buddy skill add-registry me/local ./my-skills   # local folder, used in place
npx ai-devkit-buddy skill remove-registry acme/skills
```

Add `-g` to write the global config (`~/.ai-devkit-buddy/config.json`) and `-f` to replace a conflicting source. The official registry list ships in `skills/registry.json`.

Set `AI_DEVKIT_BUDDY_HOME` to move the cache, index and global config away from `~/.ai-devkit-buddy`.

### Keep imported skills from firing on their own

```bash
npx ai-devkit-buddy skill add acme/skills review --manual-only
```

`--manual-only` installs a copy, never a symlink, and adds `disable-model-invocation: true` to the copy's `SKILL.md`, so the skill runs only when you name it. The shared cache and the registry source are never modified. It works with `--global`, cannot be combined with `--mode link`, and is recorded in `.ai-devkit-buddy.json` so `install` replays it.

### Stack policy and doctor

When several skill sets are installed together (AI DevKit, pstack, mattpocock/skills, addyosmani/agent-skills), they compete for the same jobs. Two commands keep them apart.

```bash
npx ai-devkit-buddy stack init            # write the rule, the policy skill and one adapter per environment
npx ai-devkit-buddy stack init --dry-run  # show what would change
npx ai-devkit-buddy doctor                # find collisions in the installed skills
npx ai-devkit-buddy doctor --harness claude-code   # which pstack playbooks this harness supports
```

`stack init` writes, for each configured environment (`claude`, `cursor`; Codex is not supported yet):

- an always-on rule of 25 lines or fewer: a managed block in `CLAUDE.md`, or `.cursor/rules/stack-policy.mdc`;
- the `stack-policy` skill, loaded on demand, with the overlap tables;
- one adapter in `.ai-devkit-buddy/stack/adapters/` that maps pstack's tools onto the harness;
- `.ai-devkit-buddy/stack/capabilities.json`, which says what each pstack playbook needs and what each harness provides.

Re-running it is safe: it reports `created`, `updated` or `unchanged` and leaves the rest of `CLAUDE.md` alone.

`doctor` reports: two routers installed (error, exit code 1), no precedence policy, more than one TDD skill, shadowed or oversized skills, imported skills that could be manual-only, and two competing policies. With `--harness` it lists each pstack playbook as `full`, `partial` or `unsupported` for that harness. The support levels are claims, not test results: entries marked `inferred` in `capabilities.json` have not been run.

### Authoring skills

Run `npm run validate-skills [registry-root]` to lint a registry (default `src/templates`): valid folder names, matching frontmatter `name`, a `description` with a "Use when" trigger, and existing referenced files.

## Generated Structure

Skills come from `src/templates/skills/<name>/` (each with a `SKILL.md`) and command templates from `src/templates/commands/*.md`. New templates are picked up automatically; there is no list to maintain.

```
.claude/  (or .cursor/)
  ├── commands/
  │   └── compact.md
  └── skills/
      └── <skill-name> -> ~/.ai-devkit-buddy/skills-cache/<org>/<repo>/skills/<skill-name>
.agents/skills/<skill-name>   (Codex)
```

## Available Templates

**Commands**

| Name    | Description                                                               |
| ------- | ------------------------------------------------------------------------- |
| compact | Summarize the conversation so work can continue in a smaller context window. |

**Skills**

| Name                     | Description                                                             |
| ------------------------ | ----------------------------------------------------------------------- |
| goal-review-coach        | Review, score and coach improvements to an individual work goal.        |
| gamify-prototype         | Build gamified interactive HTML design prototypes.                      |
| pattern-match-algorithm  | Map a coding problem to 1–2 likely algorithm patterns.                  |
| repo-onboarding          | Scan a repo and write a full onboarding document.                       |
| tech-interviewer         | Run a mock interview or generate questions (frontend, C#/.NET, database). |
| technical-topic-explorer | Feynman-style explainer grounded in cited production case studies.      |
| ts-code-kata             | Practice TypeScript code katas with strict TDD.                         |

## License

ISC © [linhvuquach](https://github.com/linhvuquach)
