# Agent Skills Deep Evaluation & Collaborative Workflow Blueprint

> **Evaluated Repositories (inspected from live GitHub pulls on 2026-11-28):**
> 1. **`pstack`** (`cursor/plugins/tree/main/pstack`, `v0.15.48`) — 554 files, 59 skills (35 workflow/utility skills + 22 playbooks + 24 principles), 2 subagents, 12 dormant automation files (`benny`), 2 deterministic TypeScript toolchains (`watch-pr`, `statechart`)
> 2. **`mattpocock/skills`** (`v1.3.2`, `bbadaa63`) — 191 files, 39 skills across 4 buckets (20 engineering, 7 productivity, 8 in-progress, 4 misc), 28 docs, 9 `.out-of-scope/` ADRs
> 3. **`addyosmani/agent-skills`** (`v0.6.18`) — 280 files, 26 skills, 5 reviewer personas, 10 commands across 3 hosts (30 files), 3 opt-in hook suites (9 files), 7 shared reference checklists (16 synced copies), 124 eval files & 354 unit tests

---

## 1. Executive Summary & Architectural Archetypes

Each repository solves a **fundamentally different layer** of the agentic software engineering problem:

| Dimension | `cursor/plugins/pstack` | `mattpocock/skills` | `addyosmani/agent-skills` |
|---|---|---|---|
| **Core Identity** | **Execution Engine, Swarm Orchestrator & Verification Runtime** | **Alignment, Domain Modeling & Vertical-Slicing Toolkit** | **Full-SDLC Governance, Anti-Rationalization & Quality-Gate Standard** |
| **Primary Question Answered** | *"How do I run parallel agents rigorously and prove the code actually works before/while landing PRs?"* | *"Are we solving the right problem, speaking one ubiquitous language, and keeping modules deep?"* | *"Did the agent clear every senior-engineering phase, safety gate, and production-readiness bar without cheating?"* |
| **Strongest SDLC Phases** | Build → Runtime Verification → Multi-Model Review → PR Babysitting → Bottom-Up Stack Merge → Self-Evolution | Discovery/Alignment → Domain Model → Specs/Tickets → Seam TDD → Architecture Deepening → Bug Diagnosis | Define → Plan → Build → Verify → Security/A11y/Perf Review → CI/CD, Observability, Migrations & Launch |
| **Intentional / Real Gaps** | Skips upfront specs/PRDs; lacks security threat modeling, DB migrations, observability, a11y, CI/launch gates | Zero in-repo evals; broken pre-commit review seam (`implement` vs `code-review`); thin post-build ops/security/PR-landing | High ceremony & description bloat (up to 880 chars); 23/26 skills are pure prose; no PR-stack merger or self-evolving skill loop |
| **Runtime & Tooling Philosophy** | **Deterministic scripts + Cursor primitives** (`watch-pr`, `statechart` TLA+, `worktree-audit.sh`, `log.sh`, `poteto-agent`, Custom Modes, `/loop`, Bugbot) | **Tracker-agnostic Markdown + human checkpoints** (`docs/agents/issue-tracker.md`, `grilling`, `wizard/template.sh`, `HTML-REPORT`, `dependency-cruiser`) | **Portable Agent-Skills spec + 3-tier CI evals** (spec-minimal `name`+`description`, `CONSTRAINTS.md`/`quality-gate.mjs`, `audit-a11y.sh`, TF-IDF + `claude -p` evals) |
| **Context Budget Strategy** | **Zero-autoload until invoked** (`58/59` skills use `disable-model-invocation: true`, routed via `/poteto-mode`) | **Split budget** (`16/27` promoted user-invoked, `11/27` model-invoked + near-empty `CLAUDE.md` pointers) | **Auto-discovery heavy** (all 26 skills auto-load descriptions, paired with 10 `disable-model-invocation: true` slash wrappers) |
| **Human-in-the-Loop Stance** | **Never block on reversible work**; prototype to decide; pause only for irreversible actions | **Align before code**; mandatory human decision gates (`grilling`, seams, ticket granularity, arch picks) | **Checkpoint per phase**; `/build auto` removes mid-task stops after plan approval while keeping per-slice TDD + verification |

### Key Takeaway on Collaboration
**Yes — all three repositories can and should be combined, NOT by dumping all 124 skills into one folder, but by composing them into a single layered pipeline with one active router and explicit precedence rules.**  
Running two meta-routers (`poteto-mode` + `using-agent-skills`), three conflicting `/tdd` policies, or competing git/PR workflows simultaneously causes routing collisions and context waste. When assigned distinct, non-overlapping layers, their strengths snap together cleanly:
- **`mattpocock/skills`** owns **Upstream Alignment, Ubiquitous Language (`GLOSSARY.md`), Slicing (`to-tickets`), Architecture Deepening, and Bug Diagnosis**.
- **`addyosmani/agent-skills`** supplies the **Hard Quality Floor (`CONSTRAINTS.md` / `quality-gate.mjs`), Production/Security/A11y/Perf/Migration/Observability Pillars, Anti-Rationalization Discipline, and 3-Tier CI Skill Evals**.
- **`cursor/plugins/pstack`** drives **Autonomous Execution (`poteto-mode` / `poteto-agent`), Multi-Model Adversarial Proof (`interrogate` / `arena` / `blast-radius`), Formal/Live Verification (`statechart`, `verify-<app>`), PR Stacking/Landing (`watch-pr`, `babysit`, `shipping`), and Continuous Skill Evolution (`reflect`, `correct`)**.

---

## 2. Deep Evaluation of Repository #1: `pstack` (`cursor/plugins/tree/main/pstack`)

### 2.1 Architecture & Packaging Snapshot
- **Version & Scope:** `v0.15.48` (by Lauren Tan / `@poteto`), MIT license, 554 files (~6.0 MB, of which ~2.45 MB / 356 files are TLA+ regression corpus fixtures under `skills/statechart/scripts/test/corpus/`).
- **Primary Targets:** Cursor (`/add-plugin pstack`) with full Custom Mode (`Option+Enter`/`Alt+Enter`), `/loop`, Cloud Agents, Bugbot, and Automations support; secondary partial distribution for Claude Code generated into `harness/pstack/claude-code/` via `scripts/generate-pstack-harness-trees.mjs` and checked by `scripts/check-pstack-docs.mjs`.
- **Component Breakdown:**
  - **2 Subagents (`agents/`):**
    - `poteto-agent.md` (`is_background: true`, `model: claude-opus-5-5-xhigh-fast`): mandatory worker wrapper reading `poteto-mode/SKILL.md` in full before executing delegated slices.
    - `comment-sicko.md`: specialized comment-stripping auditor distinguishing noise/history/workarounds/`eslint-disable` suppressions from justified invariants (checks `/why` first).
  - **1 Core Orchestrator (`skills/poteto-mode/`):** `SKILL.md` + `worker.md` + `references/bugbot-triage.md` + **22 playbooks** (`playbooks/*.md`) + **`watch-pr`** (12-file Bun/TS GraphQL PR/stack watcher with `@ts-expect-error` compile tests & unit suites) + **`worktree-audit.sh`**.
  - **34 Standalone/Utility Skills:** Onboarding/routing (`setup-pstack`, `poteto-help`, `automate-me`), prompt/problem framing (`in-your-own-words`, `sharpen`, `reframe`, `figure-it-out`), exploration/communication (`how`, `why`, `teach`, `recall`, `ketchup`, `ketchup-video`, `bro`, `unslop`, `technical-writing`), design & multi-model (`architect`, `arena`, `swarm`, `interrogate`, `blast-radius`, `typescript-best-practices`), verification & forensics (`tdd`, `benchmark-checklist`, `show-me-your-work`, `create-verification-skill`, `maintain-verification-skill`, `create-formal-verification-skill`, `maintain-formal-verification-skill`, `statechart`), cleanup & learning (`no-comments`, `reflect`, `correct`), and niche (`make-bot-ui`).
  - **24 Atomic Principle Skills (`skills/principle-*/SKILL.md`):** Indexed inline in `poteto-mode/SKILL.md` across Core (10), Architecture (6), Verification (5), Delegation (2), and Meta (1).
  - **Dormant Automation Pack (`automations/benny/`):** 12 files implementing a Slack → Reproduce-2x → Draft/Ready PR automation (`setup-benny`, `triage-issue-reports`, `reproduce-and-fix-issues`) using Cursor Automations.

### 2.2 Core Philosophy
1. **"Go deep first to go fast" & Anti-Slop:** Explicitly rejects LOC velocity in favor of smaller, deleted-first, domain-modeled diffs (`subtract-before-you-add`, `laziness-protocol`, `minimize-reader-load`).
2. **Code and Prototypes Over Abstract Planning:** Deliberately skips traditional PRD/planning skills (*"personally, i don't believe in planning. the best spec is code"*); resolves design forks via throwaway prototypes (`prototype.md`, `exhaust-the-design-space`).
3. **Empirical & Non-Author Proof:** Bans `"it compiles"` and author self-reports (`prove-it-works`). High-assurance workflows (`autopilot-full`, `shipping`, `interrogate`, `blast-radius`) require non-author verification, real UI/CLI runs, executed proof commands, and `git patch-id` commit matching before merge.
4. **Structural Enforcement Over Prose:** `correct` and `encode-lessons-in-structure` force fixes top-down: Architecture → Types → Lint/CI → Tests → Docs last.
5. **Multi-Model Diversity & Context Protection:** Delegates verbose work to fresh `poteto-agent` workers (`guard-the-context-window`, `worker.md`), reserves human pauses strictly for irreversible actions (`never-block-on-the-human`), and cross-checks high-stakes diffs across distinct model families (`arena`, `interrogate`).

### 2.3 Pros & Cons of `pstack`

#### Strengths (Pros)
- **Real Deterministic Tooling, Not Just Prompts:**
  - `watch-pr/` (TypeScript + Bun) uses branded `PrNumber`, `NonEmpty<T>`, fail-closed GraphQL enum parsing, `Code Review Gate` separation (preventing human-approval deadlocks), schema-versioned JSON/NDJSON output, and `@ts-expect-error` type tests.
  - `statechart/` is a full TLA+ → IR → Mermaid/Pele compiler (`tla2tools.jar` via `mise`), including `fast-check` differential fuzzing against Java `ConfigOracle`, `regionsLie` faithfulness checks, a 500-state diagram cap, and SVG/XSS escaping.
  - `show-me-your-work/scripts/log.sh` neutralizes tabs, newlines, and spreadsheet formula prefixes (`=`, `+`, `-`, `@`) in `decisions.tsv`.
- **Self-Maintaining Repo Hygiene:** CI scripts (`check-pstack-docs.mjs`, `generate-pstack-harness-trees.mjs`, `validate-plugins.mjs`) keep counts, links, model configs, and Cursor/Claude Code trees synchronized.
- **Observer-Effect-Resistant Evals & Closed Learning Loop:** `playbooks/eval.md` blinds baseline vs candidate worktree runs and checks `agent-transcripts/*.jsonl` behavior; `/reflect` → `/correct` → `/automate-me` turns session friction into code/lints/personal modes.
- **Safety Guarantees in Autonomous Landing:** `autopilot-full` invalidates verification on any subsequent commit; `shipping` checks `git patch-id` and merges only the contiguous verified prefix bottom-up; `benny` locks Slack thread coordinates before fanning out workers.
- **Communication & Epistemic Rigor:** `/why` forbids guessing rationale from code when git/PR/issue logs are silent; `/ketchup` isolates actionable human decisions cleanly; `poteto-mode` enforces explicit epistemic tags (`measured`/`inferred`/`guess`) and anti-sycophancy.

#### Weaknesses & Risks (Cons)
- **Tight Cursor Lock-In & Proprietary Model Slugs:** Hardcodes futuristic/Cursor-specific model slugs (`claude-opus-5-5-xhigh-fast`, `claude-fable-5-2-high`, `gemini-4-neon-xhigh`) and relies on Cursor Custom Modes, `/loop`, Bugbot, Cloud VMs, `~/.cursor/projects/.../agent-transcripts/`, and unbundled `cursor-team-kit` (`/deslop`, `control-cli`, `control-ui`). Claude Code silently skips Bugbot, Automations, and Cloud VMs.
- **Cross-Platform (Windows) Friction:** `worktree-audit.sh`, `log.sh`, `watch-pr` wrapper, and `scripts/statechart` rely on POSIX `/bin/sh`, `sed`/`awk`, `jq`, `rg`, `du`, `stat`, and macOS `xcrun simctl` (`worktree-cleanup.md`).
- **Token & Latency Cost:** `poteto-mode` forbids citing any of the 24 principles without first reading its full leaf `SKILL.md`; defaults to `xhigh` reasoning; `arena`, `interrogate`, and `autopilot-full` verification swarms burn high tokens/time on routine tasks.
- **Metadata & Rule Contradictions:**
  - `typescript-best-practices/SKILL.md` combines `paths: ["**/*.ts", "**/*.tsx"]` with `disable-model-invocation: true`, preventing auto-loading (and `poteto-mode` fails to reference it).
  - `agents/comment-sicko.md` is documented as read-only (`README.md`) yet lacks `readonly: true` in frontmatter while its body instructs deleting comments and reporting counts.
  - `unslop` rule 26 bans words (`harness`, `surface`, `scaffolding`) that `pstack`'s own docs and skills repeatedly use.
- **Intentional SDLC Blind Spots:** No PRD/story discovery, no dedicated security/OWASP/SAST skill, no DB migration expand/contract safety, no production observability/incident-response/rollback playbooks, no accessibility/performance engineering outside traces/benchmarks, and `typescript-best-practices` is the sole language skill.
- **Plugin Footprint Bloat:** `skills/statechart/scripts/test/corpus/` ships 356 test fixtures (~2.45 MB, >40% of plugin bytes) inside the distributed plugin.

### 2.4 Complete Per-Skill & Component Pros & Cons (`pstack`)

#### Core Orchestrator, Subagents & Automations

| Component | Pros | Cons |
|---|---|---|
| **`poteto-mode`** (`+22` playbooks, `worker.md`, `watch-pr`, `worktree-audit.sh`) | Cohesive router copying verbatim playbook steps into todo list; strict `worker.md` isolation (no `AskQuestion` inside workers, `<=40`-line PR template); `watch-pr` separates `Code Review Gate` from human approvals; `worktree-audit.sh` safety gates. | High token overhead (mandatory full leaf `Read` before citing principles + `xhigh` model defaults); requires unbundled `cursor-team-kit` (`/deslop`, `control-*`) and Cursor `/loop`/Bugbot; ignores `typescript-best-practices`. |
| **`poteto-agent`** (subagent) | Ensures delegates read `poteto-mode/SKILL.md` + inline principles before running, preventing prompt drift. | Hardcodes `model: claude-opus-5-5-xhigh-fast` and `~/.cursor/plugins/` discovery path. |
| **`comment-sicko`** (subagent) + **`/no-comments`** | Ruthlessly trims stale AI narration, history comments, and `eslint-disable`/`@ts-ignore` workarounds while consulting `/why` before removing `IMPORTANT` warnings. | Frontmatter lacks `readonly: true` despite README calling it read-only; aggressive pruning risks deleting subtle invariants absent from git blame. |
| **`automations/benny/`** (dormant 12-file pack) | Strong concurrency invariants (freezes root Slack thread coords, bans child Slack writes, checks `verify-existing-fix.md` before duplicating PRs, 2x UI repro). | Strictly Cursor Automations + Slack + app-control adapter bound; dormant until deployed per repo. |

#### Individual Workflow & Utility Skills (`35` Registered Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`setup-pstack`** | Probes available models, picks budget (`large`/`medium`/`small`), cleanly migrates legacy `# defaults` rule schemas without dropping custom role overrides. | Hardcodes assumptions around `Opus`/`Fable`/`Gemini` model families. |
| **`poteto-help`** | Inspects live repo/user setup (`pstack-models.mdc`, verify skills) before answering and returns a ready-to-paste `/poteto-mode` prompt. | Manual `/poteto-help` trigger (`disable-model-invocation: true`) requires user awareness. |
| **`architect`** | Forces caller-facing interfaces, types, and module boundaries before writing implementation code. | Very terse (`11L`), minimal structural guidance for distributed or data-heavy architectures. |
| **`arena`** | 6-phase multi-model competition with cross-vendor judging and explicit grafting of winning ideas from losing attempts. | High token/latency cost (`N` parallel frontier runs + judge); weak ROI on straightforward CRUD tasks. |
| **`swarm`** | Disciplined multi-worker fan-out enforcing `PASS`/`ISSUES`/`BLOCKED` contracts and tracking dropouts/gaps into one unified report. | Relies on Cloud/worktree isolation overhead for small parallel checks. |
| **`interrogate`** | Multi-model adversarial review in isolated worktrees that strictly drops any finding not proven by an actual run—eliminating LLM lint noise. | Expensive (3+ models + worktrees); fails or stalls if uncommitted diffs require complex local env bootstrapping in fresh worktrees. |
| **`blast-radius`** | Goes beyond grep to trace callers, DB/wire/flag boundaries (`file:line`), climbs a 5-step certainty ladder, and executes proof code. | Executing full invariant proofs can be slow on tightly coupled legacy paths. |
| **`tdd`** | Pragmatic anti-dogma gate: runs strict Red-Green only when explicitly asked or when a bug has a cheap local test loop. | Loophole makes it easy for agents to declare useful harnesses "too expensive" and skip test-first discipline. |
| **`benchmark-checklist`** | Catches classic LLM benchmark traps (wrong bottleneck, asymmetric tuning flags, suppressed errors, single-shot variance, unrun dead code). | Pure checklist discipline—no automated runner harness enforcing variance statistics. |
| **`typescript-best-practices`** | High-signal TS reference (`patterns.md` 328L): constructive modeling, branded types, `satisfies`, exhaustiveness, real boundary parsing. | Broken auto-attach (`paths` combined with `disable-model-invocation: true`); TypeScript-only with no sibling language skills. |
| **`how`** | Clean cited (`file:line`) runtime-flow & ownership walkthrough without drifting into premature edits. | Read-only convenience; assumes codebase is locally searchable. |
| **`why`** | Gold-standard epistemic hygiene: answers solely from git blame/log, PRs, Slack, or trackers; quotes authors and flags unknowns explicitly. | Value drops sharply in repos with sparse commit history or without Slack/Linear/GitHub MCPs. |
| **`teach`** | Weaves `/how` + `/why` into progressive, diagram-by-diagram explanations tailored for human mental models. | Single-turn explainer rather than persistent spaced-repetition learning (unlike `mattpocock/teach`). |
| **`recall`** | Reconstructs live context across Cursor `agent-transcripts/`, git worktrees, TSV logs, and PRs into a compact state brief. | Tightly coupled to `~/.cursor/projects/<slug>/agent-transcripts/` layout. |
| **`in-your-own-words`** | Quick sanity check confirming the agent understood goal and underlying problem before writing code. | Manual trigger (`7L`) adds an extra turn if used routinely. |
| **`sharpen`** | Upgrades user prompts before execution (injects expert standards, raw materials, verification checks, prototype forks) without doing the work prematurely. | Manual trigger; easy for users to forget before complex prompts. |
| **`reframe`** | Disambiguates underspecified ideas into 8–12 ranked domain terms, verified reference links, and cross-field analogies (with explicit failure modes). | Heavy upfront analysis step unnecessary when domain terminology is already settled. |
| **`figure-it-out`** | Strong meta-playbook generator for uncharted/unattended migrations combining hypothesis loops, TSV logging, and end-to-end verification. | Quality depends heavily on the agent designing sound stopping & verification gates dynamically. |
| **`show-me-your-work`** | Append-only `decisions.tsv` audit trail with `log.sh` sanitizing tabs, newlines, and spreadsheet formula injection (`=`, `+`, `-`, `@`). | `log.sh` assumes POSIX `/bin/sh` + `awk`/`sed`; TSV files can clutter git status if not gitignored/scoped. |
| **`automate-me`** | Mines local transcripts and builds a personalized `<name>-mode` routing skill atop `pstack` via `/create-skill` + `/unslop`. | Depends on Cursor local transcripts and built-in `/create-skill`. |
| **`reflect`** | Extracts durable session recipes and patches existing skills directly (`encode-lessons-in-structure`). | Risk of overfitting general skills to one unusual session's edge case. |
| **`correct`** | Audits recurring mistake classes and forces fixes top-down (Architecture → Types → Lint/CI → Tests → Docs last) with rule-enforcement mapping. | Assumes user has clear history/transcript trail of repeated agent mistakes. |
| **`ketchup` & `ketchup-video`** | `/ketchup` delivers plain-English status + visuals + self-contained decision prompts; `/ketchup-video` builds subtitled slide summaries. | `/ketchup` explicitly accepts very long outputs when blockers stack up; `/ketchup-video` needs specialized video-generation support. |
| **`make-bot-ui`** | End-to-end checklist for Grok Bot webhook dashboards, sender-key handoff, and Tailscale access. | Highly niche/internal compared to general software workflows. |
| **`technical-writing`** | Concrete layered prose rubric combining Diátaxis, Google Developer Style, Simplified Technical English (STE), and Global English. | Heavy style stack for casual internal notes or rapid spikes. |
| **`unslop`** | Deterministic rule-numbered (`3..33`) AI-tell scrubber stripping filler, em-dashes, colon connectors, emojis, and buzzwords. | Rule 26 bans common technical terms (`harness`, `surface`, `scaffolding`) that `pstack` itself uses; can feel overly terse. |
| **`bro`** | Instant 7-line jargon translator restating dense AI output in plain human speech. | Purely reactive cleanup after a confusing turn. |
| **`create-verification-skill` & `maintain-verification-skill`** | Generates repo-local `.cursor/skills/verify-<app>/` + feature maps driving real UI/CLI/service flows and keeps them synced (`<=1` PR). | Upfront investment and maintenance burden as features evolve rapidly. |
| **`create-formal-verification-skill` & `maintain-formal-verification-skill`** | Targets high-risk concurrency/state/parsers with SHA-stamped formal models (TLA+/Alloy/Kani/Lean) distinguishing model drift from real bugs. | High skill/tooling barrier; bootstrapping formal harnesses can stall on complex build dependencies. |
| **`statechart`** | Full TLA+ compiler + `tla2tools.jar` runner emitting Mermaid (`<=500` states) / Pele SVGs with `regionsLie` and loop checks. | Ships `356` corpus files (`2.45 MB` bloat); heavy runtime chain (`mise` + Java 25 + `tla2tools` + POSIX wrapper). |
| **`principle-*` (`24` atomic skills)** | Crisp, modular rules across Core (10), Architecture (6), Verification (5), Delegation (2), and Meta (1). | Duplicated inline index in `poteto-mode` + mandatory full leaf `Read` before citing adds context churn. |

---

## 3. Deep Evaluation of Repository #2: `mattpocock/skills`

### 3.1 Architecture & Packaging Snapshot
- **Version & Scope:** `v1.3.2` (commit `bbadaa63`), MIT license, 191 files, 0 binary assets, 0 in-repo eval suites.
- **Directory Layout:**
  - **Promoted Plugin Skills (27 total in `.claude-plugin/plugin.json`):**
    - `skills/engineering/` (**20 skills:** 11 user-invoked, 9 model-invoked): `ask-matt`, `grill-with-docs`, `triage`, `improve-codebase-architecture`, `setup-matt-pocock-skills`, `to-spec`, `to-tickets`, `implement`, `implement-spec`, `wayfinder`, `retro`, `prototype`, `diagnosing-bugs`, `research`, `tdd`, `domain-modeling`, `codebase-design`, `code-review`, `pr`, `wizard`.
    - `skills/productivity/` (**7 skills:** 5 user-invoked, 2 model-invoked): `grill-me`, `handoff`, `teach`, `to-questionnaire`, `wait-what`, `grilling`, `writing-for-agents`.
  - **Experimental (`skills/in-progress/`, 8 user-invoked):** `chief-of-staff`, `claude-handoff`, `loop-me`, `setup-ts-deep-modules`, `software-factory`, `writing-beats`, `writing-fragments`, `writing-shape`.
  - **Frozen (`skills/misc/`, 4 model-invoked):** `git-guardrails-claude-code`, `migrate-to-shoehorn`, `scaffold-exercises`, `setup-pre-commit`.
  - **Governance & Docs:** `docs/` (28 pages detailing real-world failure modes), `.agents/` (ADRs & authoring rules), `.out-of-scope/` (9 rejected-feature ADRs), `GLOSSARY.md`, `CLAUDE.md` (`AGENTS.md` symlink), `scripts/` (`check-frontmatter.mjs`, `sync-plugin-version.mjs`, `link-skills.sh`, `list-skills.sh`).
- **Platform Reach:** Claude Code & Codex (`agents/openai.yaml` synced on 38/39 skills) auto-update via marketplace; Copilot CLI/VS Code; Gemini CLI; universal `npx skills@latest add mattpocock/skills` for Cursor/OpenCode/Windsurf/etc.

### 3.2 Core Philosophy
1. **Alignment Before Execution:** Failure mode #1 is building the wrong thing. `grilling` separates **facts** (resolved autonomously via fresh subagents) from **decisions** (surfaced as a frontier batch of numbered `❓` questions with `➡️` recommended answers, waiting explicitly on the human).
2. **Two-Budget Information Economics (`writing-for-agents`):** Trades **context load** (always-loaded `CLAUDE.md`/descriptions) against **cognitive load** (user remembering slash commands). Keeps `CLAUDE.md` near-empty (pointers only to `docs/agents/*.md`), hides 16 orchestrators behind `disable-model-invocation: true`, uses dense pretrained "leading words," strips "no-op sentences," and avoids "elephant negations."
3. **Ubiquitous Language & High-Gate ADRs (`domain-modeling`):** Updates `GLOSSARY.md` (with `_Avoid_` lists and cross-term bolding, zero implementation details) inline during planning; records `docs/adr/NNNN-*.md` only when hard-to-reverse, surprising, and involving a real trade-off.
4. **Tracer Bullets & Deep Modules:** `to-tickets` enforces demoable vertical slices (or expand-contract for wide refactors); `codebase-design` + `improve-codebase-architecture` apply Ousterhout's Deep Modules, Feathers' seams, and the deletion test to slow agent-driven entropy.
5. **Context Hygiene (`PHASE-BOUNDARIES.md`):** Strict transition hierarchy: **Continue** → **`/clear`** → **`/handoff`** (cross-harness/dir/colleague only) → **Fresh Subagent** (explicitly avoiding conversation forking) → **`/compact`** (last resort).
6. **Separation of Build vs. Review Pressure:** `tdd` builds at pre-agreed seams and intentionally **excludes refactoring**; `code-review` checks Standards (`CODING_STANDARDS.md` + 12 Fowler smells) and Spec in two parallel **unmerged** subagents; `retro` moves mechanical fixes out of `CLAUDE.md` into linters/hooks/CI.

### 3.3 Pros & Cons of `mattpocock/skills`

#### Strengths (Pros)
- **Best-in-Class Requirements Interrogation & Knowledge Layer:** `grilling` (batch frontier rounds with recommendations), `domain-modeling` (`GLOSSARY.md` + `GLOSSARY-MAP.md`), and `to-questionnaire` ("grill the send, not the subject") solve alignment and terminology drift better than either peer repo.
- **Clean Tracker Abstraction:** `setup-matt-pocock-skills` generates `docs/agents/{issue-tracker.md, domain.md, triage-labels.md}`, letting all 7 downstream workflow skills operate seamlessly across GitHub (`gh`), GitLab (`glab`), offline `.scratch/` Markdown, or custom MCP trackers (Jira/Linear).
- **Two-Axis Unblended Code Review:** Keeping **Standards** and **Spec** reports unmerged stops passing tests from hiding architectural mud or clean code from hiding missed requirements.
- **High-Craft Executable Helpers:** `wizard/template.sh` (Readline-safe prompts, `umask 077` `.env` escaping, `gh secret` automation), `prototype/{LOGIC,UI}.md` (pure-logic HTML sandboxes vs `?variant=` real-route UI comparisons), `HTML-REPORT.md` editorial diffs, and beta `setup-ts-deep-modules` (`dependency-cruiser` `$1` depth enforcement + live violation proof).
- **Radical Transparency in Docs:** Each of the 28 `docs/` files documents actual model failures, token traps, and open bugs candidly.

#### Weaknesses & Risks (Cons)
- **Zero Evals & Partial CI:** No behavioral/trigger evals; `.github/workflows/check.yml` checks `check-frontmatter.mjs` only (which itself breaks on Windows paths via `new URL("..", import.meta.url).pathname`), missing plugin-version checks, `openai.yaml` checks (missing on `software-factory`), `no em-dashes`, and doc parity.
- **Broken Seams in the Core Build Chain:**
  - `implement` calls `code-review` *before* `git commit`, while `code-review` diffs `...HEAD` (ignoring staged/working-tree edits).
  - `implement` never closes tickets or ticks acceptance criteria; `to-spec` stamps `ready-for-agent` on the parent spec (tripping AFK pollers); `setup-matt-pocock-skills` creates state labels but skips `bug`/`enhancement`/`wayfinder:*` labels; `docs/engineering/setup-matt-pocock-skills.md` & `triage.md` still falsely claim setup doesn't run `gh label create`.
  - `implement-spec` has no retry cap on the review-fix loop (documented 4-hour spin) and GitHub's `blocked_by` count stays stale until mid-run PRs merge.
- **Fragile Multi-Skill Chaining & Dependency Gaps:** `grill-with-docs` and `grill-me` depend on models calling `Skill` twice (`grilling` + `domain-modeling`), yet models often skip `domain-modeling` or fail when installed selectively via `npx skills --skill`. `ask-matt` sometimes hallucinates that hidden `disable-model-invocation: true` skills aren't installed.
- **Unbounded Subagent Recursion & Model Sensitivity:** Deliberate refusal to add recursion guards (`.out-of-scope/subagent-recursion.md`) has caused >50-subagent `code-review` storms and 450k-token duplicate `research` runs. `wayfinder` lets agents edit the same `## Notes` block that carries "plan, don't do" limits.
- **SDLC & Platform Gaps:** No security review/SAST/secrets scanning, no CI/CD/deployment/rollback, no DB migration safety, no observability/alerting, no a11y/web-perf audits, no PR review-comment/CI-flake loop (noted missing in `pr.md`), heavy JS/TS + POSIX bash bias, CDN dependency in `improve-codebase-architecture`, and internal glossary collision (`software-factory` uses `Ticket tracker` / `_Avoid_: issue tracker`, opposite promoted `GLOSSARY.md`).

### 3.4 Complete Per-Skill Pros & Cons (`mattpocock/skills`, 39 Skills)

#### Bucket 1: Promoted Engineering (`skills/engineering/`, 20 Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`ask-matt`** | Cuts cognitive load across 16 user-invoked skills; forces reading target `SKILL.md` first; `PHASE-BOUNDARIES.md` offers a crystal-clear context-reset ladder. | Manual routing lags edits; harnesses hiding `disable-model-invocation: true` skills cause false "not installed" warnings; ignores external skills. |
| **`grill-with-docs`** | Zero-bloat `7L` bridge uniting `grilling` and `domain-modeling` (`GLOSSARY.md` + `docs/adr/`). | Models often skip `domain-modeling` (`Skill` called once instead of twice); breaks on partial `npx skills --skill` installs. |
| **`triage`** | Clean state machine (`needs-triage` → `ready-for-agent`/`needs-info`/`wontfix`) checking `.out-of-scope/*.md`, repro steps, and AI disclosure headers. | Lacks `blocked`, `deferred`, and `implemented` states; skips fetching issue comments in initial listings; doc disagrees with setup on `gh label create`. |
| **`improve-codebase-architecture`** | YAGNI `git log` hotspot filter + deletion test + crisp editorial HTML report (`HTML-REPORT.md`) before touching code. | Relies on external Tailwind/Mermaid CDNs (fails offline/CSP); weaker models skip the HTML step; lacks automated TS enforcement on its own. |
| **`setup-matt-pocock-skills`** | Cleanly decouples downstream skills via `docs/agents/*.md` across GitHub, GitLab, local `.scratch/`, or custom MCP trackers; creates state labels. | Writes to `CLAUDE.md` over `AGENTS.md` unconditionally; forgets `bug`/`enhancement`/`wayfinder:*` labels; docs still stale on label creation. |
| **`to-spec`** | Pure synthesis (no redundant re-interview); negotiates minimal/highest test seams early; avoids brittle file paths. | User-story template fits pure architecture refactors poorly; stamps `ready-for-agent` on parent spec; truncates huge issues on refetch. |
| **`to-tickets`** | Strong vertical tracer-bullet slicing + expand-contract exception for wide refactors; interactive granularity quiz; blocker-first publishing. | Prone to over-slicing or subtle horizontal cuts on large specs; doesn't verify failing criteria against base commit. |
| **`implement`** | Focused (`17L`); disambiguates ticket titles before coding, runs `tdd` at seams, typechecks continuously, commits cleanly. | Calls `code-review` *before* committing (`code-review` diffs `...HEAD`, missing uncommitted changes); never closes tickets/checkboxes; unsafe concurrently. |
| **`implement-spec`** | Task-graph frontier scheduling across isolated worktrees with tip sync, draft/ready PR lifecycle, and shared external exploration notes. | Unbounded post-review fix loop (4-hour spin risk); GitHub `blocked_by` stays stale until PR merge; worktrees skip gitignored fixtures silently. |
| **`wayfinder`** | Strong `fog of war` / `frontier` / `map` metaphor separating HITL decisions from parallel AFK `research/<name>` agents. | Heavy prose grilling overhead; agent writes `## Notes` holding its own "plan, don't do" guardrail; branch pruning breaks ticket links. |
| **`retro`** | High-leverage systems feedback: prefers deterministic lint/CI checks over prose and hunts `AGENTS.md` bloat/no-ops without auto-editing. | Single-session bias; doesn't prune obsolete checks; eagerly loads `writing-for-agents` (`13.7KB`) every run. |
| **`prototype`** | Clean split between pure-logic shareable HTML (`LOGIC.md`) and structurally distinct `?variant=` UI routes (`UI.md`), archived on `prototype/<name>`. | Auto-trigger invites prototyping when `/implement` was meant; non-production prototype code risks leaking into real branches. |
| **`diagnosing-bugs`** | Top-tier 6-phase discipline: mandatory red-capable tight loop gate, 10-tier repro hierarchy, secret redaction, `[DEBUG-xxxx]` grep, mutation `diff`. | Over-triggers on quick debugging Q&A on some models; no explicit pause before fixing after instrumentation; bash-only HITL template. |
| **`research`** | Concise (`12L`) background delegation anchoring claims in primary docs/code/specs rather than blog summaries. | Vulnerable to unbounded recursive/duplicate subagent runs (`.out-of-scope/subagent-recursion.md`); saved Markdown isn't auto-indexed later. |
| **`tdd`** | Crisp (`38L`), pre-agreed seams, anti-tautology/anti-coupling rules; cleanly defers refactoring out of loop to prevent mid-slice drift. | Frontmatter description still claims `"red-green-refactor"`; lacks explicit skip rule for pure config/glue; blind to sibling tickets. |
| **`domain-modeling`** | Inline `GLOSSARY.md` (`_Avoid_` lists, bolded terms, code cross-check), `GLOSSARY-MAP.md` monorepo routing, strict 3-gate ADRs. | Often ignored when paired implicitly; models bloat `GLOSSARY.md` into full specs; conflicts with teams using existing ADR paths. |
| **`codebase-design`** | Unifies Ousterhout Deep Modules, seams, leverage, deletion test, and `DESIGN-IT-TWICE` parallel interface exploration. | Standalone `/codebase-design` lacks stopping criteria (~100k token burn risk); zero language-specific tooling enforcement. |
| **`code-review`** | Fail-fast `git rev-parse`, parallel non-blended **Standards** (repo + 12 Fowler smells) & **Spec** subagents (<400 words). | Collides with built-in `/code-review`; blind to uncommitted changes; recursive subagent risk (`#573`); non-convergent smell nitpicking. |
| **`pr`** | High-signal PR body: smallest visual (`show-me`), Before/After Evidence, explicit Door (`one-way`/`two-way`) + Blast Radius. | Ignores `.github/PULL_REQUEST_TEMPLATE.md`; self-grades Merge Danger optimistically; doesn't create/update PRs or answer comments. |
| **`wizard`** | Safe human-step escape hatch: inspects `.env*`/CI secrets, static `bash -n`/`shellcheck` check, `umask 077` `.env` & `gh secret` automation. | No back-navigation mid-wizard; POSIX bash required (Git Bash/WSL on Windows); cannot inspect existing remote dashboard secrets. |

#### Bucket 2: Promoted Productivity (`skills/productivity/`, 7 Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`grill-me`** | Ultra-lightweight (`7L`), domain-agnostic design-tree interrogation wrapper. | Fails if `grilling` isn't installed; prolonged interviews risk rubber-stamping `"yes"` answers. |
| **`handoff`** | Compact (`16L`), argument-tailored, pointer-only (zero duplication), secret-redacting session bridge. | OS temp paths (`/tmp`, `%TEMP%`) vanish across reboots/sandboxes; risks presenting inferred state as verified fact. |
| **`teach`** | Rich multi-session pedagogy: primary `RESOURCES.md`, ZPD (`learning-records/`), reusable-component Tufte HTML, spaced retrieval quizzes. | No entry diagnostic assessment; systematically places quiz answer `A` first (`#335`); `SKILL.md` omits `GLOSSARY-FORMAT.md`. |
| **`to-questionnaire`** | Clever "grill the send, not the subject" prompt producing clear async single-idea Markdown questionnaires with *"I don't know"* exits. | Single-recipient linear flow only; requires staying in the active thread to inherit context. |
| **`wait-what`** | Masterclass in `7L` simplicity: ASD-STE100 plain-English re-pitch grounded in `GLOSSARY.md`. | Purely reactive rescue; complex domain nuances can compress unevenly under strict STE. |
| **`grilling`** | Shared frontier-batch engine (`❓`/`➡️`) cutting round-trips ~4x while offloading factual checks to fresh subagents. | Frontier ordering is LLM-estimated (intra-round dependencies leak occasionally); recommendations sometimes invert polarity. |
| **`writing-for-agents`** | Deep theoretical backbone (context vs cognitive load, 3-tier hierarchy, leading words, no-op pruning, environment-as-SSOT). | 100% manual discipline with zero automated linter or eval checks. |

#### Bucket 3: Experimental (`skills/in-progress/`, 8 Skills, Excluded from Plugin)

| Skill | Pros | Cons |
|---|---|---|
| **`chief-of-staff`** | Clean orchestrator + dated commit-cited LLM wiki (`index.md`, `repo@sha`, supersede-never-overwrite) + 1/5 `retro` sampling. | Reads sibling skills via `../<name>/SKILL.md` paths (violating `.agents/invocation.md` and breaking custom installs); wiki upkeep adds churn. |
| **`claude-handoff`** | Zero-friction background spawning via `claude --bg --name`. | Strictly Claude Code CLI locked; inherits OS temp-file fragility. |
| **`loop-me`** | Surfaces recurring personal/team loops into complete `workflows/*.md` specs (`Trigger`, `Checkpoint`, `Push right`, `Brief`). | High interview cost; outputs Markdown specs without an execution runtime. |
| **`setup-ts-deep-modules`** | Mechanizes Ousterhout depth via `dependency-cruiser` `$1` back-references + live "prove the rules bite" verification. | TypeScript/JS + flat `src/packages/<name>/` convention only; anti-barrel stance can clash with monorepo `exports`. |
| **`software-factory`** | Rigorously researched (`2026-10`) vendor taxonomy (`GIT-HOSTS`, `RUNNERS`, `OBSERVABILITY`, `TICKET-TRACKERS`) + 3 throttling brakes. | Missing `agents/openai.yaml`; vocabulary (`Ticket tracker` / `_Avoid_: issue tracker`) clashes directly with promoted `GLOSSARY.md`; `43KB` docs risk staleness. |
| **`writing-beats`** | Enforces concept-grounding dependency order while preserving user edits via disk re-reads. | High turn-by-turn latency; relies on manual LLM concept-list tracking. |
| **`writing-fragments`** | Captures authentic raw voice and "leading words" silently onto disk without premature outlining. | Pure scratchpad with no built-in deduplication/clustering step. |
| **`writing-shape`** | Combines concept grounding with explicit formatting debates (prose vs list vs table vs callout) while keeping raw pile read-only. | Paragraph-by-paragraph loop feels slow for long-form drafting. |

#### Bucket 4: Frozen (`skills/misc/`, 4 Skills, Unmaintained)

| Skill | Pros | Cons |
|---|---|---|
| **`git-guardrails-claude-code`** | Deterministic `PreToolUse` safety block against `git push`, `reset --hard`, `clean -f`. | Known unfixed bypasses (`git -C <dir> push`, fails open without `jq`); Claude Code + bash only; frozen. |
| **`migrate-to-shoehorn`** | Clean recipe (`fromPartial`, `fromAny`, `fromExact`) eliminating `as` casts in TS tests. | Hyper-specific library; regex `grep` misses multiline assertions; frozen. |
| **`scaffold-exercises`** | Encodes exact course repo directory & linter rules. | Useless outside `pnpm ai-hero-cli internal lint` workspaces; frozen. |
| **`setup-pre-commit`** | Fast Husky v9 + `lint-staged` + Prettier + test/typecheck setup. | Assumes JS/TS/Prettier and runs full tests on every commit (slow on large repos); frozen. |

---

## 4. Deep Evaluation of Repository #3: `addyosmani/agent-skills`

### 4.1 Architecture & Packaging Snapshot
- **Version & Scope:** `v0.6.18` (by Addy Osmani, Federico Bartoli, Joan León), MIT license, 280 files. Zero external `npm` runtime dependencies (validators use Node 24 built-ins only).
- **Component Breakdown:**
  - **26 Skills (`skills/`):** All strictly use spec-only frontmatter (`name` + `description`, 133–402 lines per `SKILL.md`, descriptions 198–880 chars).
    - *Meta (1):* `using-agent-skills`
    - *Define (4):* `interview-me`, `idea-refine`, `spec-driven-development`, `constraint-driven-development`
    - *Plan (1):* `planning-and-task-breakdown`
    - *Build (7):* `incremental-implementation`, `test-driven-development`, `context-engineering`, `source-driven-development`, `doubt-driven-development`, `frontend-ui-engineering`, `api-and-interface-design`
    - *Verify (2):* `browser-testing-with-devtools`, `debugging-and-error-recovery`
    - *Review (5):* `code-review-and-quality`, `code-simplification`, `security-and-hardening`, `performance-optimization`, `accessibility-engineering`
    - *Ship (6):* `git-workflow-and-versioning`, `ci-cd-and-automation`, `deprecation-and-migration`, `documentation-and-adrs`, `observability-and-instrumentation`, `shipping-and-launch`
  - **5 Reviewer Personas (`agents/`):** `code-reviewer`, `security-auditor`, `test-engineer`, `web-performance-auditor`, `accessibility-auditor` (strict `## Composition` boundaries; personas cannot invoke personas).
  - **10 Lifecycle Commands (`30` files):** Synced across `.claude/commands/*.md`, `.gemini/commands/*.toml`, and `commands/*.toml` (`/spec`, `/constraints`, `/plan`[`/planning`], `/build` [+ `auto`], `/test`, `/review`, `/code-simplify`, `/webperf`, `/a11y`, `/ship`).
  - **3 Opt-In Hook Suites (`hooks/`, 9 files):** `session-start.sh`, `sdd-cache-{pre,post}.sh` (`ETag`/`Last-Modified` `WebFetch` caching), `simplify-ignore.sh` (placeholder swap protecting `simplify-ignore-start` blocks).
  - **7 Root Checklists (`references/`):** Copied cleanly into `skills/*/references/shared/` (16 copies via `sync-shared-references.js`, Windows-safe without symlinks).
  - **3-Tier Eval & Test Framework (`scripts/`, `evals/`, 124 eval files):**
    - *Tier 1:* 7 structural validators + **354/354 passing Node unit tests**.
    - *Tier 2:* Deterministic TF-IDF routing & collision checks (**164 checks, 107/107 rank-1 accuracy**).
    - *Tier 3:* Headless `claude -p` behavioral trace evals (`evals/plugin/`) testing pressure compliance & negative firing (e.g., `tdd-stays-quiet-on-debug`, `simplify-stays-quiet-on-make-it-fast`).

### 4.2 Core Philosophy
1. **Senior-Engineering Discipline Across Every SDLC Phase:** Codifies Google SWE practices (Hyrum's Law, Beyoncé Rule, 80/15/5 test pyramid, Chesterton's Fence, trunk-based development, Shift Left, Code-as-Liability) from Define through Post-Launch.
2. **Anti-Rationalization & Red Flags:** Every skill preemptively lists LLM excuses (time pressure, sunk cost, *"I'll add tests later"*) with rebuttals, backed by behavioral pressure fixtures.
3. **Strict Evidence & Metric Honesty:** Commands/personas forbid fabricating metrics (`web-performance-auditor`), require named assistive-tech tags (`accessibility-auditor`), use `"UNVERIFIED"` (`source-driven-development`), and degrade to `"can't tell"` on shallow git history (`documentation-and-adrs`).
4. **Externalized Quality Floor (`constraint-driven-development`):** Moves quality thresholds out of prompt memory into `CONSTRAINTS.md`, fail-closed `quality-gate.mjs`, ratchets, and `floor-guard.md` anti-cheat diff checks (`eslint-disable`, `@ts-ignore`, `.skip`, threshold lowering).
5. **Layered Separation & Untrusted Inputs:** *Skills* = how, *Personas* = who, *Commands* = when; fetched web docs, DOM/browser data, and stderr/error traces are explicitly treated as untrusted prompt-injection surfaces.

### 4.3 Pros & Cons of `addyosmani/agent-skills`

#### Strengths (Pros)
- **Unmatched SDLC Completeness:** Uniquely covers production pillars largely absent from both `pstack` and `mattpocock`: `security-and-hardening` (STRIDE, SSRF DNS-rebinding TOCTOU, install-script gates, OWASP/LLM Top 10 2025), `accessibility-engineering` (WCAG 2.2 AA + fail-closed `audit-a11y.sh`), `api-and-interface-design` (atomic DB idempotency keys + 409/202/wait matrix), `deprecation-and-migration` (DB Expand/Migrate/Contract), `observability-and-instrumentation` (RED/USE + `entryPoint` attribution + 3-line runbooks), `ci-cd-and-automation`, and `shipping-and-launch` (error budgets & canary rollback).
- **Tested Like Production Software:** Only repo of the three shipping catalog-wide Tier 1/2/3 evals + 354 unit tests, preventing description collisions and routing regressions.
- **True Multi-Host Portability & Windows-Friendly Packaging:** Spec-pure frontmatter (`name`+`description`), 10 host setup guides, honest bug documentation (`docs/comparison.md`, Cursor `#494`), and copied shared references instead of brittle symlinks.
- **High-Leverage Constraints Architecture:** `constraint-driven-development` (`CONSTRAINTS.md` + `floor-guard.md` + `quality-gate.mjs`) achieves strong quality enforcement with near-zero per-turn prompt bloat once installed.

#### Weaknesses & Risks (Cons)
- **Process Weight & Context/Description Bloat:** Running `/spec` → `/plan` → `/build` → `doubt-driven-development` → `/review` → `/ship` consumes heavy turns and tokens for simple tasks. All 26 auto-discovered skills carry 198–880-character descriptions in always-on context.
- **Mostly Prompt-Only Adherence Limits:** 23/26 skills lack deterministic execution scripts. Its own `evals/README.md` shows `test-driven-development` failing its `"failing test first"` behavioral eval half the time (`2/4`, then `3/6` after tuning) and dropping `6/6 → 1/6` across model updates.
- **Uneven Multi-Host Parity (Claude Code Bias):** Commands, subagent personas, and hooks work natively mainly on Claude Code. On Cursor, `agents/` do not auto-load, slash wrappers don't install natively, and `.opencode/skills` checks out as a 10-byte symlink text file on Windows; on Gemini, `/a11y`, `/webperf`, `/ship` fall back to main-context simulation.
- **Operational & Hook Hazards:** `hooks/simplify-ignore.sh` mutates files on disk with `BLOCK_<hash>` placeholders (risking corruption under crashes, IDE file watchers, or concurrent agents). `sdd-cache` keys on URL without prompt keys.
- **Verified Internal Drifts & Bugs:**
  - Newly added `constraint-driven-development` is missing from `using-agent-skills` Lifecycle Sequence & Quick Reference, `CLAUDE.md`, and `.github/ISSUE_TEMPLATE/skill-gap.yml`; its axe example still cites `wcag21aa` (`:181`).
  - **WCAG mismatch:** `accessibility-engineering` & `accessibility-auditor` require WCAG 2.2 AA, while `frontend-ui-engineering:180` and `shipping-and-launch:55` still say 2.1 AA.
  - **Persona broken paths & label mismatch:** `agents/accessibility-auditor.md:125` and `agents/web-performance-auditor.md:175` link repo-root `references/` (broken if copied standalone); `code-review-and-quality` uses `(no prefix)` for Required fixes while `code-reviewer.md` prefixes `Required`; `idea-refine:76` leaks Claude's `AskUserQuestion`; `audit-a11y.sh` quotes `$TEMP_DIR` unsafely in `node -e` (fragile on Windows Git Bash); `docs/comparison.md:54` contradicts `ship.md` on `web-performance-auditor`.
- **Stack Gravity:** Examples strongly assume Node/TS/React/Express/Postgres/GitHub Actions.

### 4.4 Complete Per-Skill & Component Pros & Cons (`addyosmani/agent-skills`)

#### Meta, Define & Plan (`6` Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`using-agent-skills`** (`194L`) | Crisp 6 operating rules + phase routing tree; links `definition-of-done.md`. | Stale (omits `constraint-driven-development` from sequence & quick-ref); redundant or actively collides on hosts with native routing or external meta-routers. |
| **`interview-me`** (`235L`) | Disciplined 1-question + guess per turn, "want vs should want" probe, explicit `"yes"` confirmation & `"Out of scope"` boundary. | Slower than `mattpocock/grilling` frontier batches; subjective ~95% confidence stop test; interactive-only. |
| **`idea-refine`** (`195L` + 4 files) | Clean progressive disclosure (`frameworks.md`, `refinement-criteria.md`, `examples.md`), anti-sycophancy, mandatory `"Not Doing"` list. | Leaks Claude-specific `AskUserQuestion` (`:76`); overlaps `interview-me`; trivial 15-line helper script. |
| **`spec-driven-development`** (`307L`) | Clear V1 boundary + deferred list, capability maps for multi-module work, delta specs (`Status:`), Phase 1 stop gate, yields gracefully to OpenSpec. | Heavy 6-area template for small changes; 4 supported spec locations (`SPEC.md`, `docs/SPEC.md`, `spec/`, `SPEC-<change>.md`) need explicit `/build auto` alignment. |
| **`constraint-driven-development`** (`319L` + `floor-guard.md` + `quality-gate.mjs`) | ≤4-question interview with sane defaults, `CONSTRAINTS.md`, ratchets, anti-cheat diff guard, fail-closed `quality-gate.mjs` (`exit 2`), near-zero per-turn prompt bloat once installed. | Longest description (`880` chars); missing from `using-agent-skills` / `CLAUDE.md` / issue template; axe snippet omits `wcag22aa`; Step 4 assumes `package.json`; guard regexes JS/Python-skewed. |
| **`planning-and-task-breakdown`** (`259L`) | Read-only planning phase, vertical slices, XS–XL sizing, dependency checkpoints, protects unchecked tasks, yields to Jira/Linear/GitHub/`bd`. | `tasks/plan.md` & `tasks/todo.md` fork truth against Cursor Plan mode or issue trackers unless overridden; `~5`-file cap forces awkward splits on cross-cutting refactors. |

#### Build & Verify (`9` Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`incremental-implementation`** (`249L`) | Thin ~100L slices, `"NOTICED BUT NOT TOUCHING"` scope guard, revertable steps, feature-flag guidance. | Commit-per-slice fights stacked-PR or squash workflows; overlaps `test-driven-development` and `git-workflow-and-versioning`. |
| **`test-driven-development`** (`400L` + `testing-patterns.md`) | "Discover the stack first" eliminates npm assumptions; Prove-It bug pattern; 80/15/5 pyramid; DAMP over DRY; real > fake > stub > mock. | Lengthy (`400L`); own evals report `2/4`–`3/6` `"failing test first"` reliability; refactor-inside-loop conflicts with `mattpocock/tdd`; JS/TS-only shared examples. |
| **`context-engineering`** (`353L`) | Concrete 5-level hierarchy, Liu et al. recency budget ordering, restartable session boundaries, untrusted config/doc boundary. | `CLAUDE.md` template Node/React biased; mentions legacy `.cursorrules`; lacks automated token-budget telemetry hooks. |
| **`source-driven-development`** (`217L`) | Strong `DETECT→FETCH→IMPLEMENT→CITE` flow, authority hierarchy, web prompt-injection defense, honest `UNVERIFIED` fallback. | Latency/token cost on stable APIs; offline environments fall back to `UNVERIFIED`; omits Context7/MCP doc tools here. |
| **`doubt-driven-development`** (`245L`) | Bounded 3-cycle `CLAIM→EXTRACT→DOUBT→RECONCILE→STOP`, strips orchestrator `CLAIM` bias, catches `"Doubt theater"`, safe stdin piping for `codex`/`gemini` CLIs. | Very slow/expensive (mandatory interactive cross-model prompt per cycle); degrades to self-questioning inside subagents; CLI flags risk bitrot. |
| **`frontend-ui-engineering`** (`346L`) | Colocation, state hierarchy, reference-led UI contract, crisp "Anti-AI Aesthetic" table, 4 responsive breakpoints, optimistic UX. | React/Tailwind/React Query heavy; cites **WCAG 2.1 AA** (drifting from `accessibility-engineering` **2.2 AA**); overlaps a11y basics. |
| **`api-and-interface-design`** (`369L`) | Hyrum's Law, One-Version Rule, boundary validation, standout DB-backed **Idempotency Key** matrix (`409`/`202`/wait + DLQ TTL), TS unions/brands. | REST + TS/Zod heavy (light on GraphQL/gRPC/tRPC and cursor vs offset pagination trade-offs). |
| **`browser-testing-with-devtools`** (`319L`) | Security-first `--isolated` profile guidance (warning against `--autoConnect` exposing live cookies), untrusted browser boundary, read-only JS, settle rule. | Coupled to `chrome-devtools-mcp` (ineffective when using Playwright MCP); overlaps TDD's embedded DevTools summary (`314–343`). |
| **`debugging-and-error-recovery`** (`300L`) | Stop-the-Line rule, Reproduce → `git bisect` → Reduce → Fix → Guard → Verify, non-repro handling, untrusted error-output framing. | Jest/React examples (`--runInBand`); delegates distributed prod tracing to observability; strict "repro first" slows trivial typo fixes. |

#### Review & Ship (`11` Skills)

| Skill | Pros | Cons |
|---|---|---|
| **`code-review-and-quality`** (`402L`) | Staff-engineer approval bar, diff + `~1000L` total-file guards, structural remedies, caller-guard verification, single-package dep updates. | Longest skill (`402L`); review diff-mutation slows PRs; `(no prefix)` vs `Required` drift with `agents/code-reviewer.md`; `"one business day"` team SLA misplaced for AI. |
| **`code-simplification`** (`331L`) | Chesterton's Fence (`git blame`), crisp complexity/naming tables, incremental test-after-edit, Rule of 500 codemods, anti-over-inlining guard. | TS/JS/Python/React examples only; `SKILL.md` doesn't document `simplify-ignore-start` blocks directly; "separate PR" rule clashes with tidy-as-you-go flows. |
| **`security-and-hardening`** (`216L` + 2 files) | Threat-model-first STRIDE + abuse cases, SSRF DNS-rebinding TOCTOU, symlink/ownership checks, npm install-script gates, OWASP/LLM Top 10 2025. | Multi-hop loading across 3 files (`~800L` total); Node/Express snippets. |
| **`performance-optimization`** (`267L` + 2 files) | Empirical baseline parity, single-variable isolation, **"neutral is a revert"**, `PERF.md` reverted-attempt ledger, DB pool/cache-stampede guidance, `@lhci/cli` check. | Node/React/SQL centric; thin on Go/Rust/Python/JVM profilers; `PERF.md` adds repo maintenance if unadopted. |
| **`accessibility-engineering`** (`133L` + `audit-a11y.sh`) | Clean creation-vs-audit split, WCAG 2.2 AA (SC 2.5.8), manual keyboard/AT/zoom checks, fail-closed `audit-a11y.sh` pinning `@axe-core/cli` + `pa11y`. | `$TEMP_DIR` unescaped inside single-quoted `node -e` breaks on Windows/quotes; first run needs `npx` download; file-mode skips axe. |
| **`git-workflow-and-versioning`** (`355L`) | Trunk-based workflow, worktrees, Save Point commits, structured diff summary, `--name-only` staged secret scan, SemVer + human changelogs. | Atomic non-squashed trunk commits conflict with stacked-PR/squash teams; secret regex noisy on normal auth code and misses high-entropy secrets. |
| **`ci-cd-and-automation`** (`395L`) | Concrete GitHub Actions YAML (Node, Postgres, Playwright, safe `env:` `workflow_dispatch` rollback, Dependabot), Shift Left, <10m CI tree. | Pure GitHub Actions + Vercel + Node (`'22'` vs CI `'24'`); minimal GitLab/Buildkite/monorepo cache or OIDC keyless deploy depth. |
| **`deprecation-and-migration`** (`252L`) | Code-as-liability mindset, Hyrum's Law, Churn Rule, Strangler/Flags, thorough DB Expand/Migrate/Contract (`CREATE INDEX CONCURRENTLY`, batched backfills). | High-level code snippets; assumes reversible `down` DB scripts rather than forward-only or event/CDC schemas. |
| **`documentation-and-adrs`** (`320L`) | Respects existing ADR dirs before `docs/decisions/`, Prose Review against code, append-only changelogs, `git merge-base` doc-drift check (`"can't tell"` fallback). | `git merge-base` drift check degrades to `"can't tell"` in shallow clones and squash-merged histories; JS/TS JSDoc + OpenAPI focused. |
| **`observability-and-instrumentation`** (`238L` + checklist) | Question-first telemetry, JSON logs + correlation ID + **`entryPoint`** (avoiding ECS `source.*` clash), RED/USE cardinality rules, OTel, 2-tier symptom alerts + 3-line runbooks. | TS/Express/`prom-client`/OTel snippets only; thin on serverless cold-start or RUM trace correlation. |
| **`shipping-and-launch`** (`336L` + 4 checklists) | 6-axis pre-launch gate, staged rollout (`5→25→50→100%`) thresholds, Error Budget Release Gate (<20% / freeze), 1h post-launch checklist, rollback template. | Pulls 4 checklists (heavy context); cites **WCAG 2.1 AA** (`:55`); React `ErrorBoundary` / Express assumptions. |

#### Personas (`agents/`, `5`), Commands (`30`) & Hooks (`9`)

| Component | Pros | Cons |
|---|---|---|
| **`agents/` (`5` reviewer personas)** | Sharp `## Composition` isolation ("personas don't invoke personas"); `web-performance-auditor` Metric-Honesty & `accessibility-auditor` AT-pair rules curb hallucination. | `accessibility-auditor` & `web-performance-auditor` link repo-root `references/` (breaks standalone copies); `code-reviewer` drifts from skill severity syntax; ignored by Cursor natively. |
| **Commands (`10` × 3 host dirs)** | `disable-model-invocation: true` stops router loops in Claude Code; `/build auto` checks clean baselines & `Source spec:`; `/ship` parallelizes 3 auditors cleanly. | 3-way sync debt; Antigravity `.toml` wrappers broken in `agy 1.1.x`; Gemini degrades `/a11y`, `/webperf`, `/ship` to single-context simulation; `.opencode/commands/` missing. |
| **`hooks/session-start.sh`** | Clean injection for hosts without native skill discovery, explicitly warning against double-routing. | Double-injects instructions if enabled on Claude Code/Cursor/Codex or paired with `pstack`/`mattpocock`. |
| **`hooks/sdd-cache-{pre,post}.sh`** | Smart HTTP `ETag`/`Last-Modified` `304` revalidation instead of stale TTL caching. | Cache keys on URL only (ignores prompt variations); SSRF private-IP filtering untested/unverified. |
| **`hooks/simplify-ignore.sh` (`463L`)** | Carefully handles bash `3.2`–`5.2` and git-revert recovery for `simplify-ignore-start` blocks. | Mutates files on disk (`BLOCK_<hash>`)—unsafe with crashes, IDE formatters, file watchers, or parallel worktree agents; Ubuntu/macOS tested only. |

---

## 5. Cross-Repo Matrix: Overlap, Friction & Complementarity

| Capability / Concern | `pstack` | `mattpocock/skills` | `addyosmani/agent-skills` | Verdict / Winner for Combined Stack |
|---|---|---|---|---|
| **Primary Router & Subagent Harness** | `poteto-mode` + `poteto-agent` (22 playbooks) | `ask-matt` / `chief-of-staff` (beta) | `using-agent-skills` + 10 slash commands | **Pick 1 only:** `poteto-mode` inside Cursor (with model overrides), or `addyosmani` commands/skills cross-IDE |
| **Requirements Discovery & Domain Glossary** | Minimal (`sharpen`, `reframe`, `in-your-own-words`) | **`grilling` + `grill-with-docs` + `domain-modeling` (`GLOSSARY.md`)** | `interview-me`, `idea-refine` | **`mattpocock`** (`grilling` frontier batches + `GLOSSARY.md` + 3-gate ADRs) |
| **Upfront Spec & Quality Floor** | Intentionally omitted | `to-spec` (seam-first) + `to-tickets` (vertical tracer bullets) + `wayfinder` | `spec-driven-development` + **`constraint-driven-development`** | **Hybrid:** `mattpocock` (`to-spec` / `to-tickets` / `wayfinder`) + **`addyosmani` (`CONSTRAINTS.md` / `quality-gate.mjs`)** |
| **Architecture & Type Discipline** | `architect`, `blast-radius`, `typescript-best-practices`, `statechart` | `codebase-design`, `improve-codebase-architecture`, `setup-ts-deep-modules` | `api-and-interface-design`, `frontend-ui-engineering`, `source-driven-development` | **All 3 (complementary scopes):** Macro depth (`mattpocock`) + Boundary/Proof (`pstack`) + API/UI/Idempotency (`addyosmani`) |
| **TDD & Slice Execution** | `tdd` (pragmatic/bug-only), `swarm`, `arena`, `autopilot-stack` | `tdd` (seam-based, no refactor in loop), `implement-spec` | `test-driven-development` (strict RGR, 80/15/5), `incremental-implementation` | **Collision zone — pick 1 TDD rule** + use `pstack` parallel worktree execution (`poteto-agent` / `swarm`) |
| **Debugging & Forensics** | `trace-forensics`, `runtime-forensics`, `benchmark-checklist` | **`diagnosing-bugs` (6-phase red-loop gate)** | `debugging-and-error-recovery`, `browser-testing-with-devtools` | **Combined:** `mattpocock/diagnosing-bugs` (general) + `pstack` (profilers/benchmarks) + `addyosmani` (DevTools MCP) |
| **Code Review & Anti-Slop** | `interrogate` (proof-only), `no-comments`, `unslop` | `code-review` (unblended Standards + Spec) | `code-review-and-quality`, `doubt-driven-development`, `code-simplification` | **Layered (distinct lenses):** `pstack/no-comments`+`interrogate` → `mattpocock/code-review` → `addyosmani` (targeted `doubt` / `simplify`) |
| **Security, Perf & Accessibility** | Basic (`benchmark-checklist`) | Absent | **`security-and-hardening`, `performance-optimization`, `accessibility-engineering`** | **`addyosmani` wins cleanly** (zero overlap, huge value) |
| **Git, PRs, Babysit & Merge** | **`opening-a-pr`, `babysit` (`watch-pr`), `shipping` (`patch-id`)** | `pr` (Visual + Evidence + Door/Blast Radius) | `git-workflow-and-versioning` (trunk + atomic commits) | **Conflict zone:** Use **`pstack` (`watch-pr`/`shipping`) + `mattpocock/pr` body style**; override `addyosmani` atomic-commit rule if stacking |
| **Production Ops, Migrations & Launch** | `make-bot-ui`, `benny` (Slack) | `wizard` (human creds/setup) | **`deprecation-and-migration`, `ci-cd-and-automation`, `observability-and-instrumentation`, `shipping-and-launch`** | **`addyosmani` + `mattpocock/wizard`** |
| **Skill Maintenance & Evals** | `eval.md`, `reflect`, `correct`, `automate-me` | `retro`, `writing-for-agents` | **3-tier evals (`validate-skills`, TF-IDF `run-evals`, `claude -p`)** | **Combine all 3:** `mattpocock/retro` + `pstack/correct` + `addyosmani` CI eval gates |

---

## 6. Recommended Collaborative Workflow (`Hybrid Unified Stack`)

### 6.1 Core Integration Principle: "One Router, Clear Precedence, On-Demand Specialists"
Never install all three repos unfiltered. Instead, build a **curated project/user skill stack** governed by one short precedence rule (≤30 lines in `.cursor/rules/workflow.mdc` or project `AGENTS.md`) so the agent never guesses which rule wins.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ PHASE 0: PROJECT CONSTITUTION (once per repo)                                │
│  • mattpocock/setup-matt-pocock-skills  -> docs/agents/issue-tracker.md      │
│  • addyosmani/constraint-driven-dev     -> CONSTRAINTS.md + quality-gate.mjs │
│  • pstack/setup-pstack                  -> ~/.cursor/rules/pstack-models.mdc │
│  • Unified Precedence Rule (.cursor/rules/workflow.mdc)                      │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: DEFINE & MODEL (Human-Aligned)                                      │
│  • Ambiguous goal?       -> mattpocock: grill-with-docs -> GLOSSARY.md/ADRs  │
│  • Huge/foggy initiative?-> mattpocock: wayfinder + research + prototype     │
│  • Spec & slice:         -> mattpocock: to-spec + to-tickets (vertical cuts) │
│  • API / UI contracts:   -> addyosmani: api-and-interface-design / frontend  │
│  • Boundary types/proof: -> pstack: architect + blast-radius (+ statechart)  │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ PHASE 2: BUILD & VERIFY (Execution Engine + Hard Gates)                      │
│  • Primary Runner:   pstack /poteto-mode (Cursor) OR /build auto (non-Cursor)│
│  • TDD Policy:       Pick ONE (mattpocock/tdd OR addyosmani strict RGR)      │
│  • High-Risk Check:  addyosmani doubt-driven-development + source-driven-dev │
│  • Hard Bugs/Perf:   mattpocock diagnosing-bugs + pstack trace-forensics     │
│  • E2E Proof:        pstack verify-<app> + addyosmani browser-testing/a11y   │
│  • Anti-Cheat Gate:  addyosmani floor-guard + quality-gate.mjs               │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ PHASE 3: MULTI-LENS REVIEW (Zero-Overlap Gates)                              │
│  1. Hygiene & Proof: pstack /no-comments + /interrogate (drop unexecuted)    │
│  2. Spec & Smells:   mattpocock /code-review (post-commit, unmerged 2-axis)  │
│  3. Prod Pillars:    addyosmani security-and-hardening + perf + a11y         │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ PHASE 4: SHIP, OPERATE & EVOLVE                                              │
│  • Human Setup/Secrets: mattpocock /wizard                                   │
│  • Migrations/Ops/Gate: addyosmani deprecation-and-migration, observability, │
│                         ci-cd-and-automation, shipping-and-launch            │
│  • PR & Merge Engine:   mattpocock /pr format -> pstack opening-a-pr /       │
│                         babysit (watch-pr) / shipping (git patch-id merge)   │
│  • Continuous Feedback: mattpocock /retro -> pstack /correct -> addyosmani   │
│                         Tier-1/2/3 skill evals + pstack blinded /eval        │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 6.2 Explicit Conflict Resolutions (Must Declare Up Front)

1. **Single Meta-Router Rule:**
   - **If primarily in Cursor:** Use `pstack`'s `/poteto-mode` (set `disable-model-invocation: true` on any imported auto-skills you don't want firing spontaneously, and **omit** `addyosmani/using-agent-skills` + `hooks/session-start.sh`).
   - **If cross-IDE (Claude Code / Codex / Gemini / OpenCode):** Use `addyosmani`'s command set (`/spec`, `/build`, `/ship`) + `mattpocock` slash skills (`/grill-with-docs`, `/to-tickets`, `/diagnosing-bugs`), and pull only standalone `pstack` tools (`interrogate`, `blast-radius`, `statechart`, `watch-pr`) rather than `poteto-mode`'s Cursor-bound playbooks.
2. **TDD Precedence (Choose One Mode per Repo):**
   - **Mode A — Fast Product/Feature Repos:** `mattpocock/tdd` (pre-agreed seams, refactoring deferred to review) + `pstack/create-verification-skill` (real end-to-end app verification).
   - **Mode B — Regulated / Core Infra / Library Repos:** `addyosmani/test-driven-development` (strict Red-Green-Refactor + 80/15/5 + DAMP) + `pstack/create-formal-verification-skill` / `statechart`.
3. **Commit & PR Topology:**
   - **Stacked PR Workflow (`pstack` wins):** Disable `addyosmani/incremental-implementation`'s *"one commit per slice straight to trunk"* rule; build vertical slices onto stacked branches and land bottom-up with `pstack`'s `watch-pr` + `shipping`.
   - **Trunk-Based Single-PR Workflow (`addyosmani` wins):** Keep atomic slice commits and use `mattpocock/pr` structure (`Summary visual` + `Before/After Evidence` + `Merge Danger`) adapted to `.github/PULL_REQUEST_TEMPLATE.md`.
4. **ADR & Spec Location (Single Source of Truth):**
   - Store domain terminology in `GLOSSARY.md` (`mattpocock/domain-modeling`), ADRs in `docs/adr/NNNN-*.md` (`mattpocock` 3-gate standard — omit `addyosmani`'s duplicate `docs/decisions/` path), standing rules in `CONSTRAINTS.md` (`addyosmani`), and active issue tracking in `docs/agents/issue-tracker.md` (`mattpocock` — omit `tasks/todo.md` when a real tracker exists).
5. **Known Upstream Bugs to Patch When Adopting:**
   - **`pstack/typescript-best-practices`:** Remove `disable-model-invocation: true` if you want `paths: ["**/*.ts", "**/*.tsx"]` auto-attachment to actually work, or invoke manually from `poteto-mode`.
   - **`pstack/comment-sicko.md`:** Add `readonly: true` if you want strict read-only auditing before edits.
   - **`mattpocock/implement` → `code-review`:** Commit WIP/slice before calling `code-review`, since `code-review` runs `git diff <ref>...HEAD`.
   - **`mattpocock/to-spec`:** Remove `ready-for-agent` from the parent spec once `to-tickets` slices it into child issues.
   - **`addyosmani` Hooks & Docs:** Do **not** install `hooks/simplify-ignore.sh` on shared/parallel worktrees or Windows; standardize UI rules on **WCAG 2.2 AA** (fixing `frontend-ui-engineering`'s 2.1 AA drift).
   - **Windows + Multi-Model Adaptation:** If running on Windows (PowerShell) or without Cursor's `opus-5-5`/`fable-5-2` slugs, run `pstack/setup-pstack` to map roles to your real available models, run POSIX shell scripts (`watch-pr`, `worktree-audit.sh`, `wizard/template.sh`, `audit-a11y.sh`) through Git Bash/WSL or replace with Node/Bun equivalents, and copy `addyosmani/skills/*/references/shared/` directly (no symlinks).

### 6.3 Minimal Ready-to-Use `.cursor/rules/workflow.mdc` Precedence Template

```markdown
---
description: Precedence contract unifying pstack, mattpocock/skills, and addyosmani/agent-skills
alwaysApply: true
---

# Unified Engineering Workflow Precedence

1. **Router & Execution**: Use `poteto-mode` (`pstack`) as the primary execution orchestrator. Do not load `using-agent-skills` or `session-start.sh`.
2. **Discovery & Domain**: Before building ambiguous features, run `grill-with-docs` (`mattpocock`) to update `GLOSSARY.md` and `docs/adr/NNNN-*.md` (canonical ADR location).
3. **Quality Floor**: Enforce `CONSTRAINTS.md` (`constraint-driven-development`). Never silence lints/types/tests or weaken thresholds to go green.
4. **TDD & Verification**: Use `mattpocock/tdd` at pre-agreed seams (or strict RGR in `core/`), proved against the real running app and `blast-radius` invariants.
5. **Review Lenses (No Overlap)**: Run `no-comments` + `interrogate` (proof-only) -> `mattpocock/code-review` (post-commit Standards + Spec) -> `addyosmani/security-and-hardening` on auth/input/deps changes.
6. **Git, PR & Landing**: Follow `mattpocock/pr` format (Visual Summary, Before/After Evidence, Door/Blast Radius) inside `.github/PULL_REQUEST_TEMPLATE.md` when present; stack and land PRs via `pstack` (`babysit`/`watch-pr` + `shipping`).
```

---

## 7. Quick Adoption Roadmap (Recommended Next Steps)

1. **Phase A (Day 1 — Zero-Bloat Foundation):** Install `addyosmani/constraint-driven-development` (creates `CONSTRAINTS.md` + `quality-gate.mjs`), `mattpocock/grill-with-docs` + `domain-modeling` + `diagnosing-bugs`, and `pstack` (`setup-pstack` + `poteto-mode` + `interrogate` + `no-comments`). Add the 6-rule precedence file above.
2. **Phase B (Week 1 — PR & Production Safety):** Add `mattpocock/to-spec` + `to-tickets` + `pr`, `addyosmani/security-and-hardening` + `api-and-interface-design` (plus `frontend-ui-engineering` + `accessibility-engineering` for UI apps), and `pstack/watch-pr` + `babysit` + `shipping`.
3. **Phase C (Week 2+ — Hardening & Self-Evolution):** Add `addyosmani/deprecation-and-migration` + `observability-and-instrumentation` + `shipping-and-launch`, `pstack/create-verification-skill` (plus `statechart` / formal verification for critical state machines), and validate your assembled `.cursor/skills/` catalog in CI using `addyosmani`'s `validate-skills.js` + `run-evals.js` collision detector alongside `pstack/reflect` + `correct`.
