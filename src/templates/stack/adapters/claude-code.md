# Adapter: Claude Code

Once per session, read pstack's `docs/harness/claude-code.md` (`<pstack>` = the folder where the pstack plugin or skills live). It maps Cursor tool names, subagent fields, models and paths. Do not repeat it here. Only the additions follow.

## Capability levels

Levels per capability, and what each playbook requires, are in `.ai-devkit-buddy/stack/capabilities.json` (or run `ai-devkit-buddy doctor --harness claude-code`). `mapped` is covered by pstack's file. `shim` needs the stand-in below. `none` is a gap: apply the fallback policy.

- Mapped: `todo-list`, `subagent`, `skill-invocation`, `worktree-isolation`, `pr-cli`, `pr-watcher`, `transcripts`, `model-routing`.
- Shim: `cloud-agent`, `scheduled-loop`, `ui-proof`, `cli-proof`, `deslop`, `skill-authoring`.
- None: `bugbot`. Skip with one line unless the PR already has Bugbot comments.

## Additions

- `<pstack>` for a plugin install is `~/.claude/plugins/cache/cursor-plugins/pstack/<version>/`. If there are several, use the `installPath` in `~/.claude/plugins/installed_plugins.json`.
- pstack is active only when `pstack:*` skills or agent types are listed (for example `pstack:poteto-agent`). An install made for another project does not count.
- `skill-invocation`: the `Skill` tool refuses most pstack skills. Read `<pstack>/skills/<name>/SKILL.md` directly and follow it.
- `todo-list`: playbook todo steps go to `TodoWrite`, or `TaskCreate` and `TaskUpdate` in builds that list those instead. If neither is offered, keep the list in your reply.
- `subagent`, `worktree-isolation`: dispatch with `Agent` (some builds list it as `Task`). For parallel writers set `isolation: "worktree"`.
- `cloud-agent`: use a worktree worker. Say that it does not outlive the session.
- `scheduled-loop`: use the `/loop` skill or `ScheduleWakeup` (unverified).
- `ui-proof`: use the built-in browser or computer-use tools (unverified).
- `cli-proof`: run the real CLI with `Bash` and show the output.
- `deslop`: use the `simplify` skill as a stand-in. It reviews with subagents and may edit tests, so it costs more than `/deslop`.
- `pr-watcher`: run pstack's `skills/poteto-mode/scripts/watch-pr/watch-pr` through `Bash`. It needs `bun` and `gh`, and installs its own dependencies on first run. Polling and queued-stack modes are untried. If it will not start, poll with `gh pr checks` and `gh pr view`.
- `skill-authoring`: write the `SKILL.md` by hand and check its frontmatter. Writes under `.claude/` need your approval; if it is denied, say so and stop.
- `transcripts`: `~/.claude/projects/<slug>/<session>.jsonl`.

## Fallback policy here

If a playbook needs a capability that is `none`, or a `shim` that fails, and the playbook lists it as required, do not skip it. Run `figure-it-out` for that work. Then report: what was missing, what you did instead, the result, and whether it is good enough or another approach is needed (and which). A working shim is not a gap; use it and say so in one line.

Unverified claims are marked (unverified); tell the user when one fails.
