# Review notes: stack policy, doctor, manual-only

Branch `feat/stack-policy-doctor`. Nothing is committed, pushed or published. `git status` shows the whole change as working-tree edits.

## Check it in five minutes

```bash
npx tsc --noEmit        # clean
npx vitest run          # 159 tests, 20 files, all pass
```

Then try the real CLI in a scratch project (use a throwaway `HOME` and `AI_DEVKIT_BUDDY_HOME` so nothing touches your setup):

```bash
ai-devkit-buddy init -e claude,cursor --yes
ai-devkit-buddy stack init --dry-run     # then without --dry-run, then again: second run is all "unchanged"
ai-devkit-buddy doctor
ai-devkit-buddy doctor --harness claude-code
ai-devkit-buddy skill add <registry> <skill> --manual-only
```

`npm run validate-skills` reports two problems in `pattern-match-algorithm`. They are not from this branch.

## What was built

| Piece | Where | What it does |
| --- | --- | --- |
| `doctor` | `src/commands/doctor.ts`, `src/services/doctor/` | Checks DR001 to DR006 on installed skills. `--harness` prints `full` / `partial` / `unsupported` per pstack playbook. Exit code 1 only on error-level findings. |
| `skill add --manual-only` | `src/services/skill/installer/` (`manual-only.ts`, `installer.service.ts`), `config.ts`, `install.service.ts` | Installs a copy, patches `disable-model-invocation: true` into the copy only, records `manualOnly` in `.ai-devkit-buddy.json`, and `install` replays it. |
| `stack init` | `src/commands/stack.ts`, `src/services/stack/stack.service.ts` | Writes the always-on rule (`CLAUDE.md` block or `.cursor/rules/stack-policy.mdc`), copies the `stack-policy` skill, one adapter per environment and `capabilities.json` into the project. |
| Capability map | `src/templates/stack/capabilities.json`, `src/services/stack/capabilities.ts` | What each of the 22 pstack playbooks needs, and what Claude Code and Cursor provide. Pinned to pstack 0.15.51, commit `3f7f415`. |
| Policy text | `src/templates/stack/rule.md`, `policy/SKILL.md`, `adapters/claude-code.md`, `adapters/cursor.md` | Two lanes, overlap tables, fallback policy. |

Design choices worth a look:

- **Two lanes.** Quick lane (default): a pstack playbook owns it. Tracked lane: `dev-lifecycle` owns it, only when you name it, ask for the next phase, or continue a feature with docs. This keeps the idea from your `pstack-ai-devkit` skill.
- **Fallback policy (your decision).** A required capability that is missing, or whose stand-in fails: run `figure-it-out`, then report what was missing, what was done, the result, and whether it is good enough or needs another approach. Optional Cursor-only features are skipped with one line.
- **`--manual-only` forces copy mode.** Symlinked skills point into a cache shared by all projects, so patching them would change every project. A test proves the cache source stays byte-identical.
- **No codex.** `stack init` skips it with a warning.

## What is verified and what is not

Verified by running or reading the pinned source:

- All tests, typecheck, and an end-to-end run of `init`, `stack init` (dry run, real, repeat), `doctor` with planted collisions, `--harness`, a bad harness, and `skill add --manual-only` including the `--mode link` rejection.
- Every `pstack-docs` entry for Claude Code in `capabilities.json` matches pstack's own `docs/harness/claude-code.md`. An independent reviewer rechecked them.
- Skill names cited from mattpocock/skills and addyosmani/agent-skills were checked against those repos with `gh api`.

Verified by running pstack 0.15.51 in Claude Code 2.1.352 (headless, scratch repo, see `docs/stack/spike-2026-12-28.md`):

- `Feature` and `Bug fix` through `/pstack:poteto-mode` with the generated rule: both finished with tests passing, and the `CLAUDE.md` rule and the `stack-policy` skill were picked up.
- Four capability entries moved from `inferred` to `tested`: `cli-proof`, `deslop` (`/simplify`), `pr-watcher` (status mode only), `skill-authoring`.
- Claude Code now has 9 `pstack-docs`, 4 `tested` and 2 `inferred` entries. A drift test pins the tested set and the `(unverified)` markers.

Not verified (you need to run these):

- **Nothing was run in Cursor.** All 15 Cursor entries are `pstack-docs`, meaning pstack says so, not that it was run. `.cursor/rules/*.mdc` loading is unchecked.
- `scheduled-loop` and `ui-proof` for Claude Code stay `inferred`. They need an interactive session: a headless one lists `ScheduleWakeup` and `CronCreate` but has no browser or computer-use tools.
- Delegation as a playbook does it, the fallback policy firing on a real gap, and the `Babysit`, `Shipping` and `Opening a PR` playbooks (no remote to act on).

## Judgment calls you may want to change

1. **`cli-proof` is `shim` for Claude Code.** `Bash` obviously exists, but pstack's `control-cli` may do more than `Bash`. This is why 16 of 22 playbooks show `partial`. Making it `mapped` would raise several to `full`. I left it conservative. **Spike evidence:** `Bash` ran the real CLI before and after a fix in the Bug fix run. That supports `mapped` for plain non-interactive CLIs; a TTY or long-running process was not tried.
2. **`cloud-agent` is `shim` and optional** for `shipping` and `autopilot-*`, even though `shipping` step 1 spawns a verifier per PR. pstack maps cloud to a worktree subagent, so this could be `mapped` or required. The reviewer flagged it as optimistic.
3. **`pr-watcher` is `mapped` for Claude Code.** pstack ships a `bun` script (`skills/poteto-mode/scripts/watch-pr/`). Spike: it ran from the plugin cache and returned a status table (first run installs its own dependencies with `bun install`). Polling and queued modes were not run.
4. **`pstack-ai-devkit` is untouched** and still ships as a built-in skill. `doctor` warns (DR006) if it and `stack-policy` are both installed. Retire it after you have tried `stack init` on a real project.

## Problems found in review, and fixed

An independent read-only review found these. Each now has a test.

- **High:** `stack init` followed a symlinked `CLAUDE.md` (for example to `AGENTS.md`) and overwrote the target with only the managed block. I reproduced it first. Now it edits the file the link points to, keeps the link, and refuses any write that resolves outside the project.
- A start marker with no end marker appended a second block and the next run deleted user text. Now it stops with an error and leaves the file alone.
- CRLF files got LF-only blocks. Now the block matches the file.
- `doctor` double-counted the same skill installed in both claude and cursor, and flagged a `--manual-only` copy as shadowing its global original. Fixed with a content hash that ignores the `disable-model-invocation` line. A mutation check confirmed the new test fails without the fix.
- The data file claimed pstack does not ship `watch-pr`. It does. Fixed in the JSON, the notes and the adapter.
- `stack init` now copies `capabilities.json` into the project, because the adapters pointed at a file that only existed inside the npm package.
- `--manual-only` now warns when it skips an already-installed skill, since that skill stays auto-invocable.

## Known gaps

- Markers quoted inside a code fence in `CLAUDE.md` are treated as real markers.
- `doctor` compares skills by folder name and content; it does not understand skills that are the same under different names.
- `pstack` upstream moved from 0.15.48 (your analysis doc) to 0.15.51 while this was built. The map is pinned to 0.15.51.
- Prettier is not configured in this repo, so formatting was not checked.

## Not done on purpose

Presets and the lockfile, shims (a Claude Code transcript reader; a custom `deslop` is probably not needed, since `/simplify` worked), the `CONSTRAINTS.md` quality gate, skill evals, and moving the personal learning skills into their own registry. Each needs a design decision from you or depends on what running pstack in Claude Code shows.

## Suggested next step

Run the two remaining `inferred` entries in an interactive Claude Code session on the scratch repo: `/loop` firing (autonomous-run) and UI proof with the built-in browser (visual-parity). Then decide the three open calls from the spike report: whether delegation and the todo list should be mandatory in the rule, whether `cli-proof` becomes `mapped`, and when to retire `pstack-ai-devkit`.
