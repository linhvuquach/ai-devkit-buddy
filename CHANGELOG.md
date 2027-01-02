# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Review prompt template that review specific logic of code.
- Check security-auditor template that check security of code.
- Check performance prompt template that check performance of code.
- Add generate `Skills` feature.

### Refactor
- Category prompt template, and then start `init` by picking category. (E.g. `-e cursor -t requirements,design` to generate requirements and design commands for cursor environment.)

### Fixed

- Fix can't init multiple types. E.g. `-e cursor -t capture-knowledge, onboarding` should generate these types for cursor environment.

## [3.0.3] - 2027-01-02

### Fixed

- `gate` no longer passes a project that has test files but no checks.
- Adding a check to `gate.json` is allowed; removing or changing an existing one still fails. Before, a project that started with no checks could never gain one without failing the gate.
- `CONSTRAINTS.md` tells agents to add their commands as checks. Existing copies are not rewritten: delete the file and run `stack init --gates` again.

## [3.0.2] - 2027-01-01

### Fixed

- `preset apply` adds the environments to `.ai-devkit.json`, so `ai-devkit` sees the installed skills and lifecycle skills do not offer to install everything.
- The stack rule tells the agent to say when pstack is not active, and `doctor` warns (`DR008`) when pstack is not enabled for a Claude Code project.

## [3.0.1] - 2027-01-01

### Fixed

- `install` now replaces broken skill links that point into another user's or machine's cache, as happens when a project committed them. Before, it reported success and left them broken, or stopped with conflicts when a lockfile existed.
- `doctor` reports broken skill links (`DR007`) instead of passing.
- Skill links are listed in a managed block of `.gitignore` inside each skills folder, so they are not committed. Links already in git stay tracked: remove them with `git rm --cached <path>`.

## [3.0.0] - 2026-12-31

### Changed

- `gamify-prototype`, `goal-review-coach`, `pattern-match-algorithm`, `tech-interviewer` and `technical-topic-explorer` moved to `linhvuquach/ai-devkit-buddy-learning`; existing references are redirected.

### Removed

- The `pstack-ai-devkit`, `repo-onboarding` and `ts-code-kata` skills and the `compact` command. There are no built-in skills or commands left, so `init --built-in` installs nothing; use `preset apply`. `install` drops the records and links of removed skills.

### Added

- `preset list` and `preset apply`: install a curated skill set, starting with `lifecycle-core`.
- `lock` command: opt-in `.ai-devkit-buddy.lock.json` pinning commits and content hashes, honoured by `install`.
- `gate` command and `stack init --gates`: run project checks and fail on weakened tests or lint rules.
- Registries may group skills one level deep (`skills/<category>/<name>`); `mattpocock/skills` added to the official list.
- CI workflow and `eval-skills` checks.
- `doctor` command: lints installed skills for router, TDD, shadowing and description-size collisions, and with `--harness` reports which pstack playbooks Claude Code or Cursor support.
- `stack init` command: writes an always-on rule, the `stack-policy` skill, one adapter per environment and the pstack capability map into a project.
- `skill add --manual-only`: installs a copy with `disable-model-invocation: true`, recorded in the project config and replayed by `install`.

### [2.1.7] - 2026-03-31

### Added

- Add `mastering-node.js` command that help to master Node.js concepts using the 80/20 rule + Feynman technique.

### [2.1.6] - 2026-03-16

### Added

- Add `elite-javascript` command that help to generate JavaScript code with expert level.
- Add `elite-csharp` command that help to generate C# code with expert level.
- Add `senior-csharp-tech-lead-interviewer` command that help to generate senior C# tech lead interviewer.
- Add `senior-frontend-tech-lead-interviewer` command that help to generate senior frontend tech lead interviewer.
- Add `senior-database-lead-interviewer` command that help to generate senior database lead interviewer.

### Changed

- Rename `system-design-for-specific-requirement` command to `compose-system-design`.
- Rename `technical-approach-for-specific-requirement` command to `compose-technical-approach`.

## [2.1.5] - 2026-02-06

### Added

- Add `technical-approach-for-specific-requirement` command that help to generate technical approach for specific requirement.
- Add `system-design-for-specific-requirement` command that help to generate system design for specific requirement.

## [2.1.4] - 2025-12-10

### Added

- Add `csharp-expert` command that help to generate C# code with expert level.
- Add `code-review` command that help to review entire codebase code.

## [2.1.2] - 2025-12-03

### Added

- Add `init-specific-prompt` command that help to generate specific prompt template.
- Add `ado-fix-issue` command that help to fix issue on Azure DevOps (using Azure Devops MCP server).

### Changed

- Rename slash command `ado-refine-new-us` to `ado-refine-new-us`.

### Fixed

- Fix npm vulnerabilities in dependencies.

## [2.1.1] - 2025-12-03

### Added

- Add `onboarding` command that help to generate onboarding document of project.
- Add `capture-knowledge` command that help to capture knowledge of code.

### Changed

- Revise the `ado-refine-new-us` prompt template to check whether the AI assistant has already connected to the Azure DevOps MCP server.

## [2.0.0] - 2025-11-24

### Added

- Add ado-refine-new-us prompt template that help to refine new US on Azure DevOps (using Azure Devops MCP server)

### Changed

- Revise structure of templates.

## [1.0.0] - 2025-11-21

### Added

- Add init command to initialize ai-devkit-buddy in the current project.
