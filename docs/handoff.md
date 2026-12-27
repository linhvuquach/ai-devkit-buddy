# Devkit handoff (cloud session, 2026-12-27)

Task for the reader: re-evaluate the ai-devkit-buddy workflow using this, then propose a plan to refine it. Propose only; don't change anything yet. Compare with your earlier scores and refactor proposal.

## Where the work is
- On branch `refactor-devkit`. Pull before starting, push when done, and only one session writes at a time.
- Run `npm ci` first, then `npm run gate`.

## What was built
- Repo-only setup (not installed by `buddy init`): 22 pinned skills (ai-devkit, mattpocock/skills, addyosmani/agent-skills) in `.claude/skills`, `scripts/sync-workflow-skills.sh`, pstack plugin (unpinned), `AGENTS.md`, `CONSTRAINTS.md`, `npm run gate`, `docs/workflow.md`.
- Via dev-lifecycle: `buddy doctor`, `skill add --manual-only`.
- Via poteto-mode: behavior-preserving refactor of skill placement.
- Last gate run: 121 tests passing.

## My preferences
- dev-lifecycle and the built-in agent for normal work; poteto-mode only for rigorous work. Push back if wrong.
- Devkit ready from day one. No stakeholder doc for now.
- Short answers first.

## What we learned
- An independent "break it" agent reproduced 9 failures after tests and self-review had passed, including `doctor` executing `---js` SKILL.md frontmatter (also already in `skill list`) and `--manual-only` writing into registry source through a symlinked skills dir. All fixed.
- One run on different kinds of task, so not a fair comparison: normal build about 2 min, whole run about 11 min, poteto-mode agents about 270k tokens.
- Friction: no `ai-devkit task` command; feature lint needs all 7 docs and a `feature-*` branch; dev-lifecycle needs about a dozen `dev-*` skills.
- Skipped: my approvals (decided by proxy, recorded in `docs/ai/`), dev-simplify, feature branch, architect panel, comment cleanup, deslop, PR.

## Open items
- buddy can't install mattpocock's or pstack's folder layouts and doesn't pin versions, hence the sync script.
- `src/templates` unchanged: no Learning registry, `pstack-ai-devkit` still Cursor-only, no neutral router skill, no `buddy init` preset.
- A skills dir symlinked into a different local registry isn't detected. `skill list` can show wrong environments.
- `validate-skills` already failed on `pattern-match-algorithm` before this work.
- pstack adds about 4.9k tokens per session. Only Claude Code is set up; nothing tried on my laptop.

## Questions to answer
1. Are 22 vendored plus 60 pstack skills too much?
2. Should layout support and presets go into buddy before the Learning split?
