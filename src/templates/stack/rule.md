# Stack rule: AI DevKit, pstack, mattpocock/skills, addyosmani/agent-skills

1. Pick a lane and say which one before other work.
   - Quick lane (default, for an ad-hoc change or fix): the matching pstack playbook owns it. First check that pstack is active: your available skills or agent types include names starting with `pstack` (or, without plugin prefixes, `poteto`). If none do, pstack is not active here, even if a copy exists on this machine: say "pstack is not active here", do not search for its files, and continue with a failing test first, then the smallest change.
   - If it is active, before your first edit read `<pstack>/skills/poteto-mode/playbooks/<name>.md` (`bug-fix`, `feature`, `refactoring`, `perf-issue`, `investigation`) and follow it. Name the playbook with the lane. Do not wait for `poteto-mode` to be started. `<pstack>` is where the pstack plugin is installed. If you cannot read the playbook, say so.
   - Tracked lane: `dev-lifecycle` owns it. Use it only when the user names `dev-lifecycle`, asks for the next phase, or continues a feature that already has docs.
   - If the user names one skill, that skill wins. If they name two, the later one wins.
2. One owner at a time. Never run two skills that do the same job.
3. Quality floor, both lanes:
   - Show fresh verification output before you claim done.
   - Never weaken a test, lint rule or threshold to go green.
   - If a `CONSTRAINTS.md` exists, read it before your first edit. Before you claim done, run the gate command it names and show the output.
4. For a fuzzy goal, run an alignment step first if a grilling or glossary skill is installed.
5. When two installed skills overlap, load the `stack-policy` skill for the tables.
6. Read the harness adapter named on the line below this rule for tool names, and apply the fallback policy.
7. Fallback policy: if a playbook requires a capability this harness lacks (level `none` in `.ai-devkit-buddy/stack/capabilities.json`, or its stand-in fails), do not skip it silently.
   - Run `figure-it-out` for that work instead.
   - Then give a short report: what was missing, what you did instead, the result, and your own evaluation of whether it is good enough or another approach is needed (and which).
   - Skip optional Cursor-only features with one line.
8. `ai-devkit-buddy` manages the installed skills. Before any bulk skill install (`ai-devkit skill add --built-in`, `ai-devkit init --built-in`), even as a skill's startup step, check the skill folders and ask the user.
