# Capability map notes

Pinned to pstack v0.15.51 (`3f7f415a493a0d5d42c8a178469f0146e8e7f6a1`). Data lives in `src/templates/stack/capabilities.json`; this page is the human-readable view.

## Playbook needs

| Playbook | Requires | Optional | Why (playbook step) |
| --- | --- | --- | --- |
| authoring-a-skill | skill-authoring, pr-cli | deslop | Step 1 uses Cursor's create-skill; step 4 runs Opening a PR. |
| autonomous-run | scheduled-loop, subagent, skill-invocation | todo-list | Step 2 picks a wake mechanism with Cursor /loop and a watcher subagent; step 3 and 5 name other skills. |
| autopilot-full | subagent, worktree-isolation, pr-cli, scheduled-loop, cli-proof, skill-invocation | cloud-agent, ui-proof, deslop, pr-watcher, bugbot, model-routing | Step 2 owners are cloud agents opening PRs via gh/origin; step 4 runs verifier swarm through control-ui/control-cli; step 6 arms /loop 1h. Either control surface proves the live lane, so only cli-proof is required. |
| autopilot-stack | subagent, worktree-isolation, pr-cli, scheduled-loop, cli-proof, skill-invocation | cloud-agent, ui-proof, deslop, pr-watcher, bugbot, model-routing | Runs Autopilot-full without the merge, so the same needs. |
| babysit | pr-cli, pr-watcher | bugbot | Status comes from scripts/watch-pr/watch-pr (or origin pr); Bugbot triage is one bullet and is skipped when absent. |
| bug-fix | subagent, pr-cli, skill-invocation | cli-proof, ui-proof, scheduled-loop, deslop, model-routing | Step 1 reproduces via the control skill, step 2 may drive /loop, step 3 delegates, step 6 opens a PR. Control surface depends on the bug. |
| eval | subagent, transcripts, skill-invocation | model-routing | Step 4 spawns parallel candidates on different models, step 6 reads agent-transcripts. |
| feature | subagent, todo-list, pr-cli, skill-invocation | cli-proof, ui-proof, worktree-isolation, deslop, model-routing | Step 3 writes four todo items, step 4 delegates to a subagent (arena skill), step 8 opens a PR. |
| hillclimb | subagent, pr-cli, skill-invocation | worktree-isolation, scheduled-loop, deslop, model-routing | Step 5 hands each attempt to a subagent in its own worktree, step 8 opens a PR; unattended runs borrow the loop wake mechanism. |
| investigation | skill-invocation | subagent | Routes through the why and unslop skills; read-only, subagents not needed. |
| multi-phase-plan | skill-invocation | - | Step 2 follows the prototype playbook; the deliverable is a plan file, no tools beyond skills. |
| opening-a-pr | pr-cli | deslop, worktree-isolation | Runs /deslop from cursor-team-kit, then opens PRs with the PR tool, gh or origin pr. |
| pause-safely | - | subagent | Step 1 cancels nested subagents; otherwise plain git and file writes. |
| perf-issue | subagent, pr-cli, skill-invocation | cli-proof, ui-proof, deslop, model-routing | Step 1 captures a trace via the control skill, step 3 delegates, step 6 opens a PR. |
| prototype | skill-invocation | ui-proof | Step 5 screenshots variants via the control skill; hands off to Feature (skills). |
| refactoring | subagent, pr-cli, skill-invocation | cli-proof, deslop, model-routing | Step 5 delegates mechanical edits, step 6 may use a control skill smoke run, step 8 opens a PR. |
| runtime-forensics | ui-proof | cli-proof, subagent, model-routing | Step 1 and 3 capture and instrument the live process via the control skill and CDP. |
| session-pickup | transcripts, skill-invocation | subagent, cloud-agent, model-routing | Step 1 reads local agent-transcripts or a cloud-agent URL, then routes to another playbook. |
| shipping | subagent, worktree-isolation, pr-cli, cli-proof | cloud-agent, ui-proof, scheduled-loop, pr-watcher | Step 1 one cloud-agent verifier per PR using control-ui/control-cli; step 4 gh/origin merge; step 5 watch-pr under /loop. |
| trace-forensics | subagent | model-routing | Step 1 parses large artifacts in a subagent; otherwise generic parsers. |
| visual-parity | ui-proof, subagent, worktree-isolation, pr-cli | scheduled-loop, deslop | Step 3 one worktree owner per component, step 4 image diff via the control skill, /loop until zero, step 5 PR. |
| worktree-cleanup | - | transcripts, subagent, model-routing | Step 1 transcript scan (optional), step 3 subagents read transcripts; the rest is git, shell and simctl. |

## Claude Code entries that were `inferred`

Four are now `tested` (2026-12-28, Claude Code 2.1.352, pstack 0.15.51). The evidence is in `docs/stack/spike-2026-12-28.md` and each note in `capabilities.json`.

- `cli-proof` (shim): tested. Bash ran the real CLI before and after a fix. Non-interactive CLI only.
- `deslop` (shim): tested. `/simplify` stands in, at a higher cost than `/deslop`.
- `pr-watcher` (mapped): tested. `--status-only` ran against a real PR. Polling and queued modes were not run.
- `skill-authoring` (shim): tested. A hand-written SKILL.md passed validation. Writes under `.claude/` are denied in headless mode.
- `scheduled-loop` (shim): still inferred. The tools exist in a headless session; a loop firing was not seen. Verify interactively with autonomous-run.
- `ui-proof` (shim): still inferred. A headless session has no browser or computer-use tools. Verify interactively with visual-parity.

Entries sourced `pstack-docs` come from pstack's `docs/harness/claude-code.md` and were not run either, apart from the observations noted on `todo-list` and `subagent`. Cursor `pr-watcher` is `pstack-docs`: the playbooks name `scripts/watch-pr/watch-pr` and pstack ships it. An earlier draft of this file said it was absent; that was wrong.
