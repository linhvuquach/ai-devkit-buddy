# Workflow rules

How to work in this repo. Details for people: `docs/workflow.md`.

1. **One router.** New features and non-trivial changes go through the `dev-lifecycle` skill. No other skill takes over the flow.
2. **Small fixes** skip requirements and design: failing test, fix, gate, commit.
3. **Align first** when the goal is unclear: the user runs `/grill-with-docs`.
4. **One TDD policy:** the `tdd` skill. Do not use `pstack:tdd`.
5. **Security:** load `security-and-hardening` for changes touching user input, paths, downloads, git URLs or secrets.
6. **Gate:** `npm run gate` must pass before any commit. `CONSTRAINTS.md` is the bar; never lower it to get to green.
7. **Rigorous tasks only:** the user runs `/pstack:poteto-mode` when a mistake is costly or hard to undo, the change is a large refactor or spans many modules, the code writes into user files or parses third-party content, or a bug survived a normal attempt. Never start it yourself.
8. **Proof:** show real command output before claiming something works (`verify` skill).
9. **Independent review:** for code that writes files or parses third-party content, offer the user a second agent whose only job is to break it. Self-review is not enough.
10. **Lifecycle docs:** `ai-devkit lint --feature` requires all seven; write "Not applicable" and why, do not delete them. Task tracing is unavailable.
11. **Humans decide** plan approval and merging. Open a PR only when asked.
