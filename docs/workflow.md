# How we build with AI agents

For teammates and stakeholders.

## In one paragraph

An agent does the writing. A fixed process decides the order of work, automated checks decide whether it is good enough, and people decide what to build and what gets merged.

## The flow

```mermaid
flowchart TD
    A[Request] --> B{Small fix?}
    B -- yes --> E[Build: test first]
    B -- no --> C[Align and write requirements and design]
    C --> D{{Person approves the plan}}
    D --> E
    E --> F[Quality gate: types, tests, build]
    F --> G[Review and proof]
    G --> H{{Person merges}}
    H --> I[Save what was learned]
```

## Who decides what

| Decision | Who |
|---|---|
| What to build, and the trade-offs | Person |
| Approving the plan | Person |
| Writing code and tests | Agent |
| Is it good enough | Automated gate and review |
| Merging | Person |

## Where to look

| Question | Place |
|---|---|
| What are we building, and why? | `docs/ai/requirements/` |
| How is it designed? | `docs/ai/design/` |
| How far along is it? | `docs/ai/planning/` |
| What is the quality bar? | `CONSTRAINTS.md` |
| What rules does the agent follow? | `AGENTS.md` |

## Tools

| Source | Role | When |
|---|---|---|
| [ai-devkit](https://github.com/codeaholicguy/ai-devkit) | Runs the process | Every feature |
| [mattpocock/skills](https://github.com/mattpocock/skills) | Sharpens unclear ideas (`/grill-with-docs`) | Start of a feature |
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | Security and quality standards | Risky changes |
| [pstack](https://github.com/cursor/plugins/tree/main/pstack) | Stricter build with several agents (`/pstack:poteto-mode`) | Rigorous tasks only |

## Setup

1. Clone the repository and run `npm ci`.
2. Open it in Claude Code and accept the prompt to trust the folder and its plugin.
3. Start a feature with: "Use dev-lifecycle to add <feature>".

If pstack is missing, run `claude plugin marketplace add cursor/plugins` and `claude plugin install pstack@cursor-plugins`.

This setup targets Claude Code. Cursor and Codex have not been set up or tested.

## Improving it

Change the rules or skills through a pull request like any other code. Skill copies are pinned: edit the commit IDs in `scripts/sync-workflow-skills.sh`, run it and review the diff. The script overwrites local edits to those copies. pstack is not pinned and follows its upstream.
