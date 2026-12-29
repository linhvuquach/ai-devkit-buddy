---
name: stack-policy
description: Resolves overlaps between AI DevKit, pstack (poteto-mode), mattpocock/skills and addyosmani/agent-skills, and defines the fallback policy for missing harness capabilities. Use when installed skills overlap (tdd, verify, review, debug, refactor, PR, docs), when two skills could own the same step, or when a step needs a tool the harness lacks.
---

# Stack policy

Loaded on demand from the always-on stack rule. Every row is conditional: apply it only if both skills are installed. Name skills exactly as installed; if a name is missing, use the other column.

## Lanes and ownership

| Lane | Owner | Use when |
| --- | --- | --- |
| Quick (default) | The matching pstack playbook (`feature`, `bug-fix`, `refactoring`, `prototype`, `investigation`, `perf-issue`) | Ad-hoc change or fix |
| Tracked | `dev-lifecycle` and its phase skills (`dev-requirements`, `dev-design`, `dev-planning`, `dev-testing`, `dev-review`) | User names `dev-lifecycle`, asks for the next phase, or continues a feature with docs |

- Say the lane first. The user's explicit naming of a skill wins; of two, the later wins. The earlier one becomes side work only where a table here allows it.
- In the tracked lane the phase skill owns docs and the approval gate. A pstack playbook may run code for that phase; skip its Opening a PR step until the user asks to publish.
- `dev-worktree` runs only in the tracked lane or when the user asks to start, resume or switch a feature workspace. Reuse an existing `feature-<name>` worktree.

## Shared names

| Name | Policy |
| --- | --- |
| `tdd` (ai-devkit `tdd`, pstack `tdd`, mattpocock `tdd`, addyosmani `test-driven-development`) | One TDD policy per repo. Default: ai-devkit `tdd` in the tracked lane, pstack `tdd` for bug repros in the quick lane. A repo may pick the mattpocock or addyosmani one instead; record it in the repo rules and use only that one. |
| `verify` | Run both. ai-devkit `verify` needs fresh command output for the claim. pstack `principle-prove-it-works` needs the real surface. Run `dev-smoke` when a user or caller can see the change. |
| `memory` vs pstack `recall` | Different stores. `memory` holds facts later sessions in this repo reuse. `recall` rebuilds this person's recent chats. Never store task progress in `memory`. |

## Overlapping jobs

| Job | Run | Do not also run |
| --- | --- | --- |
| Behavior-preserving restructure | pstack `refactoring` playbook; `dev-refactor` only if the user names it | The other one |
| Bug or debug request | pstack `bug-fix` playbook; `dev-debug` only if named; mattpocock `diagnosing-bugs` for a hard bug in the quick lane | The others |
| Review in a lifecycle phase | `dev-review` | A second review pass on the same diff |
| Review outside a lifecycle phase | pstack `no-comments`, then `interrogate` if the design is contested; mattpocock `code-review` after commit, or addyosmani `code-review-and-quality` when named | `dev-review` |
| Brainstorm or prototype | `brainstorm` if asked; pstack `prototype` playbook when running something settles a fork | Asking the user to choose |
| Simplify | `dev-simplify` while the edit is local; addyosmani `code-simplification` only if `dev-simplify` is absent; switch to the `refactoring` playbook when it becomes structural | Both simplify skills |
| Document code | `document-code`; pstack `how`, `why`, `teach` to explain | The other pair |
| Retro or reflect | `dev-retro` after finished work if the user agrees; `reflect` when the user says reflect | The other one |
| Compact vs pause | `session-compact` for a long AI DevKit session; pstack pause safely or session pickup to resume | The other one |
| Security review | `security-review`; addyosmani `security-and-hardening` for auth, input or dependency changes | A third security pass |

## Upstream and downstream

A manual-only skill cannot be started by you. When a row calls for one, ask the user to run it, and continue if they decline.

- Before the lifecycle or a playbook, for an ambiguous or large goal: mattpocock `grill-with-docs` or `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `wayfinder`. Feed each sliced ticket to one lane.
- Once per repo: addyosmani `constraint-driven-development` for `CONSTRAINTS.md`.
- Before review: addyosmani `security-and-hardening`, `accessibility-engineering`, `performance-optimization` on matching changes.
- Do not install or load addyosmani `using-agent-skills` or mattpocock `ask-matt` as a router; this stack has one.
- mattpocock `implement` calls `code-review` before commit. Commit the slice first.

## Commit and PR

pstack Opening a PR owns commits and the PR for its run (small rebased commits). Otherwise `dev-commit` (no amend, no rebase) and `dev-pr`. Do not mix them in one run. mattpocock `pr` may shape the body inside the PR template.

## Approval

Do not stack two gates. Tracked lane: wait for approval as `dev-lifecycle` says. Quick lane: do reversible work and report; product direction still waits.

## Docs location

Feature docs go where `npx ai-devkit@latest lint` says (default `docs/ai`); create with `npx ai-devkit@latest docs init-feature <name>`. A pstack playbook gets no doc tree. If mattpocock skills are used: `GLOSSARY.md` for terms and `docs/adr/NNNN-*.md` for ADRs; skip addyosmani's duplicate decisions path. Keep a `show-me-your-work` trail local.

## Workers

Use the harness's own subagents (see the adapter). Start `ai-devkit agent` only for a harness this chat cannot spawn. Never give one slice to both.

## Fallback policy

1. A capability is required if the playbook lists it under `requires` in `.ai-devkit-buddy/stack/capabilities.json`; otherwise it is optional.
2. Optional and harness-specific (for example Cursor-only automations): skip with one line, `Skipped: <step>. <reason>.`
3. Required and missing (level `none`, or a shim that fails): do not skip silently. Run `figure-it-out` on that work, using only tools the harness has.
4. Then report briefly: what was missing; what you did instead; the result; your evaluation of whether it is good enough, or that another approach is needed and which.
5. Do not retry a failed capability more than once.
