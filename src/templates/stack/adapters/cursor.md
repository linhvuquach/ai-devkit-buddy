# Adapter: Cursor

pstack is native here. No name mapping is needed. Levels per capability, and what each playbook requires, are in `.ai-devkit-buddy/stack/capabilities.json` (or run `ai-devkit-buddy doctor --harness cursor`). All are `native`, so a gap is rare.

## Capability ids

`todo-list`, `subagent`, `skill-invocation`, `worktree-isolation`, `cloud-agent`, `scheduled-loop`, `ui-proof`, `cli-proof`, `deslop`, `pr-cli`, `pr-watcher`, `transcripts`, `skill-authoring`, `bugbot`, `model-routing`.

## Notes

- `subagent`: use `Task` with `subagent_type` `poteto-agent` unless the routed skill names another type. Never give one slice to a Cursor subagent and an `ai-devkit agent`.
- Custom Mode vs single-turn: `/poteto-mode` is built for a Custom Mode over many turns. In a single-turn chat, say that long loops and waits are not available, and report the next step instead of waiting.
- `scheduled-loop`: use `/loop` for recurring checks.
- `cloud-agent`: use `environment: "cloud"` only when the routed skill asks for it. Name the base branch.
- `deslop`: use the cursor-team-kit `/deslop` command. If it is not installed, skip with one line.
- `bugbot`, Automations: optional. Skip with one line if not configured.
- Skill paths: project skills live in `.cursor/skills/`, user skills in `~/.cursor/skills/`. Leave project-level stack skills in place when you update AI DevKit skills.
- `transcripts`: `~/.cursor/projects/<slug>/agent-transcripts/`.

## Fallback policy here

If a step needs a capability the install lacks (for example a missing cursor-team-kit command) and the playbook lists it as required, do not skip it. Run `figure-it-out` for that work. Then report: what was missing, what you did instead, the result, and whether it is good enough or another approach is needed (and which). Optional Cursor-only features are skipped with one line.

Unverified claims are marked (unverified); tell the user when one fails.
