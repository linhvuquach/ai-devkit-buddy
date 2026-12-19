# Architectural & Routing Analysis of `pstack`'s Playbook Mechanism (`v0.15.48`)

> **Evaluated Source:** `cursor/plugins/pstack` (`v0.15.48`), inspected from `C:\Users\XPS\AppData\Local\Temp\skill-eval\cursor-plugins-pstack\pstack`. All file paths and line citations below reference files inside `pstack/` unless otherwise noted.

---

## TL;DR

- **Direct Verdict on the API-Gateway Question:** **No — `pstack` is not an API gateway.** `/poteto-mode` is an **LLM-interpreted Front Controller paired with an Embedded Workflow / Saga Orchestrator and Runbook Executor**; only its per-role `Task` model dispatch (`pstack-models.mdc` + fallback chain) resembles a thin LLM model router.
- **How Routing Actually Works:** There is **no deterministic routing table, regex parser, or code dispatcher**. The same parent chat LLM that receives `/poteto-mode` probabilistically matches user intent against prose rules and 22 comma-separated playbook names in `skills/poteto-mode/SKILL.md`, then executes the matched `.md` runbook itself.
- **Playbook Anatomy & Composition:** All 22 playbooks in `skills/poteto-mode/playbooks/` act as imperative Markdown state machines (ownership lead → numbered steps → skill/principle hooks → surface proof → `**Reply:**` schema) that compose recursively (`Feature`/`Bug fix` → `Opening a PR` ← `Autopilot-full` → `Babysit` + `Shipping`) and fall back to `skills/figure-it-out/SKILL.md` when no playbook fits.
- **Delegation & State Control Plane:** Context isolation and correctness rely on copying playbook steps verbatim into the session todo list, prepending `worker.md` to every spawned `poteto-agent` / `generalPurpose` child, enforcing non-author verification (`swarm`, `interrogate`, `git patch-id`), and persisting crash recovery in `decisions.tsv` (`show-me-your-work`) and Cursor `agent-transcripts/`.
- **Integration Implication:** Because `/poteto-mode` expects to own the front door, todo list, PR format (`worker.md`), and subagent dispatch, placing it in front of `mattpocock/skills` and `addyosmani/agent-skills` requires a **single-router rule** (`disable` `using-agent-skills` and `session-start.sh`, route upstream discovery/alignment to `mattpocock`, quality pillars/constraints to `addyosmani`, and execution/stack-landing to `pstack`).

---

## 1. End-to-End Request Lifecycle of `/poteto-mode <request>`

### 1.1 Ingress & Attachment Mechanics

`skills/poteto-mode/SKILL.md` (`lines 1–7`) declares `disable-model-invocation: true`, `icon: crown`, and `color: yellow`. Because `disable-model-invocation: true` blocks implicit natural-language activation, ingress is strictly explicit through one of three host mechanisms:

1. **Single-Turn Slash Attachment (`Enter` in Cursor):** Selecting `/poteto-mode` from the `/` menu and pressing `Enter` injects `skills/poteto-mode/SKILL.md` into that single turn; as the conversation continues, it fades out of active salience (`README.md:48-49,104`, `docs/guide/01-setup.md:64`, `skills/poteto-help/SKILL.md:53-54`).
2. **Persistent Custom Mode (`Option+Enter` / `Alt+Enter` in Cursor):** Using `Option+Enter` (macOS), `Alt+Enter` (Windows), or "Use as Mode" pins `poteto-mode/SKILL.md` into context on every turn across Cursor's Agents Window and CLI until the user exits the mode (`README.md:102-104`, `docs/guide/01-setup.md:62-64`, `skills/poteto-help/SKILL.md:55-58`). Mid-session topic shifts require typing `"new task"` so the LLM re-runs playbook classification instead of treating the new message as the next step of the active playbook (`docs/guide/02-poteto-mode.md:102-112`).
3. **Claude Code Adapter Path:** Installed via `/plugin install pstack@cursor-plugins` (from generated `harness/pstack/claude-code/`), invoked as `/pstack:poteto-mode`. Because Claude Code's `Skill` tool refuses most pstack skills, `docs/harness/claude-code.md:12` instructs the agent to `Read` `<pstack>/skills/poteto-mode/SKILL.md` directly and apply the harness translation table (`Task` → `Agent`, `.mdc` → `~/.claude/rules/pstack-models.md`, etc.).

### 1.2 Sequence of Execution Once Attached

Once `skills/poteto-mode/SKILL.md` enters context:

1. **Always-Applied Config Load:** `~/.cursor/rules/pstack-models.mdc` (already auto-loaded by Cursor because `setup-pstack/SKILL.md:52` writes `alwaysApply: true`; in Claude Code, `~/.claude/rules/pstack-models.md` loads per `docs/harness/claude-code.md:36`). The LLM checks for `# defaults: 3` (`skills/poteto-mode/SKILL.md:88`); if missing, it warns the user once to rerun `/setup-pstack`.
2. **Mandatory First-Message Framing & Principles Index Scan:** Per `Non-negotiables` (`skills/poteto-mode/SKILL.md:15-19`), the parent LLM reads the inline `## Principles` index (`lines 32-72`) and restates the user's goal and the smallest change that meets it. Before applying or citing any principle, it must `Read` that leaf `skills/principle-<title>/SKILL.md` in full (`line 15,32`).
3. **Playbook Classification:** The parent LLM matches the prompt against the 22 playbook names (`skills/poteto-mode/SKILL.md:110`), `Non-negotiables` trigger arrows (`lines 21-29`), and any explicit prompt qualifiers (`"don't change any code yet"`, `"repro first"`, `"new task"`, `"full autopilot"`).
4. **Playbook Load & Verbatim Todo Locking:**
   - **Matched:** The LLM opens `skills/poteto-mode/playbooks/<kebab-case-title>.md` and copies its steps verbatim into the todolist tool **first** (`skills/poteto-mode/SKILL.md:108`, `README.md:99`).
   - **No Match / Large / Cross-Cutting / Unattended:** `skills/poteto-mode/SKILL.md:108` routes to `../figure-it-out/SKILL.md`, which opens its own todolist (`Read Principles` + Phases A–E), frames a falsifiable predicate, designs custom phases, and logs via `show-me-your-work`.
   - **Multi-Match / Multi-Phase:** When a task spans multiple PRs or phases, `"plan"` routes to `playbooks/multi-phase-plan.md` (writes dependency graph + per-PR checklist and stops for approval), while unattended execution routes to `figure-it-out` or `autopilot-full`/`autopilot-stack`. During execution, an outer playbook delegates into sub-playbooks (`Feature` → `Opening a PR`; `Autopilot-full` → `Opening a PR`, `Babysit`, `Shipping`) or hands back at completion (`Prototype` → `Feature`; `Investigation`/`Forensics` → `Bug fix`/`Perf issue`; `Session pickup` → remaining playbook).

### 1.3 End-to-End Request Lifecycle Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Harness as Cursor / Claude Code Harness
    participant Rules as pstack-models.mdc / .md
    participant Parent as Parent Chat LLM (poteto-mode)
    participant Playbook as playbooks/<match>.md or figure-it-out
    participant Todo as Todolist Tool
    participant Child as poteto-agent / swarm / arena / interrogate
    participant Forge as Repo / App Surface / GitHub or Origin

    User->>Harness: /poteto-mode <request> (Enter = 1 turn, Alt/Opt+Enter = Custom Mode)
    Harness->>Parent: Inject skills/poteto-mode/SKILL.md
    Rules-->>Parent: Auto-loaded role->model overrides (# defaults: 3)
    Parent->>Parent: Read inline Principles + Non-negotiables; restate goal & smallest change

    alt Matches one of 22 playbooks (or "new task" re-match)
        Parent->>Playbook: Read skills/poteto-mode/playbooks/<title>.md
        Parent->>Todo: Copy playbook steps verbatim into todolist
    else No playbook matches OR large / cross-cutting / unattended
        Parent->>Playbook: Read skills/figure-it-out/SKILL.md
        Parent->>Todo: Create Phase A-E checklist + designed workflow steps
    end

    loop Per playbook step / phase
        Parent->>Playbook: Read leaf skills (principle-*, architect, tdd, why, unslop, etc.)
        opt Step requires delegation / fan-out / review
            Parent->>Child: Task(subagent_type, model from pstack-models.mdc, run_in_background=true)
            Note over Parent,Child: First kickoff line: "Read <path>/worker.md before anything else."
            Child->>Parent: Return diff, branch, PR, or PASS/ISSUES/BLOCKED verdict
        end
        Parent->>Forge: Verify on matching surface (control-ui / control-cli / watch-pr / command)
        Parent->>Todo: Update step completion
    end

    opt Code-producing playbook completes
        Parent->>Playbook: Chain into playbooks/opening-a-pr.md (+ babysit / shipping if requested)
        Parent->>Forge: /deslop -> /no-comments -> ready non-draft PR (<=40-line body)
    end

    Parent->>User: Reply per playbook **Reply:** contract + cited principles + epistemic labels
```

---

## 2. What the "Router" Actually Is

### 2.1 Location & Format of Routing Rules

Routing logic is **distributed prose**, not an executable table:

- **Primary Router (`skills/poteto-mode/SKILL.md`):**
  - `## Non-negotiables` (`lines 19-29`): Inline arrow triggers (`"A fork you could settle by running something → prototype it per playbooks/prototype.md"`, `"Across a function boundary → architect"`, `"PR status → the Babysit playbook, not Cursor's built-in babysit skill"`, `"Landing a green stack → the Shipping playbook"`).
  - `## Playbooks` (`lines 106-110`): A 2-sentence routing rule plus a **single comma-separated line of 22 capitalized names** (`Investigation, Bug fix, Perf issue, ... Opening a PR`), instructing the model to open `playbooks/<title>.md` in kebab case.
- **Secondary Disambiguation Hints:**
  - `skills/poteto-help/SKILL.md:122-130`: Explicit phrase-to-playbook mappings documented for users (`"babysit this pr"` / `"check on pr 123"` → `Babysit`; `"land the stack"` → `Shipping`; `"take over this branch"` → `Session pickup`; `"pause safely"` → `Pause safely`; `"full autopilot on this queue"` → `Autopilot-full`; `"autopilot, don't merge"` → `Autopilot-stack`; `"run the eval playbook"` → `Eval`).
  - **Self-disambiguating Playbook Preambles:** Individual playbooks open with scope boundaries (`hillclimb.md:3`: *"A one-off fix is Bug fix or Perf issue"*; `refactoring.md:3-5`: *"Distinct from Feature... and Bug fix... Large or cross-cutting structural work belongs to the figure-it-out skill"*; `trace-forensics.md:5`: *"Distinct from Runtime forensics"*; `pause-safely.md:3`: *"This is explicit only. On 'keep going'... do not pause"*).
- **Build-Time Linter vs. Runtime Router:** Repo-root `scripts/check-pstack-docs.mjs` statically verifies that slash mentions, file links, model IDs, and playbook/skill counts in `README.md` and `docs/guide/` match disk files, and `scripts/generate-pstack-harness-trees.mjs` builds `harness/pstack/claude-code/`. Neither script executes at runtime.

### 2.2 Who Executes Routing & Determinism Analysis

- **Executor:** The **parent chat LLM itself** (`skills/poteto-mode/SKILL.md:86`: *"The chat that receives `/poteto-mode` runs the playbook itself"*; `README.md:212`: *"that chat owns the playbook, the todo list, and every subagent spawn"*).
- **Deterministic vs. Probabilistic:** Playbook selection is **probabilistic semantic intent classification** by an LLM over Markdown prose. Only three surrounding invariants are hard/structural:
  1. `disable-model-invocation: true` on `58/59` skills (`setup-pstack` is the sole exception) prevents competing skills from hijacking turns before `/poteto-mode` sees them (`skills/poteto-help/SKILL.md:145`).
  2. Verbatim todolist copying (`skills/poteto-mode/SKILL.md:108`) pins the chosen path once selected.
  3. Built-in collision override (`skills/poteto-mode/SKILL.md:27`, `README.md:266`) explicitly instructs the LLM to pick `playbooks/babysit.md` over Cursor's built-in `/autopilot` (formerly `/babysit`).

| Dimension | Deterministic Software Router (e.g., Envoy / Express / Go `chi`) | `pstack` LLM-as-Router (`poteto-mode`) |
|---|---|---|
| **Rule Representation** | Compiled AST, radix trie, regex, or typed config table | Unstructured Markdown arrow triggers + 22-item name list (`SKILL.md:110`) |
| **Matching Semantics** | Exact path/header/predicate match; O(1)/O(log N) deterministic | Probabilistic LLM token inference over user phrasing + chat history |
| **Multi-Route / Fallback** | Strict priority order + explicit `404` / default route | Fuzzy split between 22 playbooks, `figure-it-out`, and sub-playbook chaining |
| **Execution Boundary** | Router **forwards** request to isolated downstream service & stays stateless | Parent LLM **absorbs and executes** the target playbook inline while managing subagents |
| **Failure Mode on Ambiguity** | Deterministic `400`/`404` or fixed precedence rule | Misrouting, continuing stale playbook across turns (needs `"new task"`), or step drift |

---

## 3. Playbook Anatomy & Complete 22-Playbook Inventory

### 3.1 Shared Structural Anatomy

Across the 22 `.md` files in `skills/poteto-mode/playbooks/`, playbooks follow a remarkably uniform 7-part template (with minor intentional omissions on specialized helpers):

1. **H3 Title (`### <Title>`):** Matches the kebab-case filename (only `worktree-cleanup.md` uses `### Worktree and simulator cleanup`, and `multi-phase-plan.md` uses `### Multi-phase or multi-PR plan`).
2. **Bold Ownership & Contract Lead (`19/22` files):** States accountability and boundary up front (e.g., `"You own the design. Plan, review, verify."` in `feature.md:3`; `"You own the merge frontier..."` in `babysit.md:3`; omitted in `autopilot-stack.md`, `opening-a-pr.md`, `worktree-cleanup.md`).
3. **Disambiguation & Discipline Framing:** Optional preamble pinning scope (`refactoring.md` vs `feature.md`/`bug-fix.md`), anti-bloat guardrails (`bug-fix.md` scientific rule), or inverted rules (`prototype.md` inverting Laziness Protocol; `eval.md` blinding rules).
4. **Numbered / Bulleted Procedure (`1..N`):** Imperative steps wired to:
   - Role model keys (`pstack-models.mdc`: `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, `swarm workers`, `arena runners`).
   - Internal workflow/principle skills (`architect`, `arena`, `swarm`, `interrogate`, `why`, `how`, `recall`, `tdd`, `benchmark-checklist`, `show-me-your-work`, `ketchup`, `no-comments`, `unslop`, `technical-writing`, `principle-*`).
   - External dependencies (`cursor-team-kit`'s `/deslop`, `control-ui`, `control-cli`; Cursor `/loop`; `gh` / `origin` CLI; bundled `scripts/watch-pr/watch-pr` and `scripts/worktree-audit.sh`).
5. **Surface Verification / Anti-Shortcut Gate:** Demands running the actual UI/CLI/profile (`"Inconclusive" or wrong-surface is not a pass`), `git patch-id` SHA verification, non-author verification, or read-only audit before acting.
6. **Chaining / Hand-off Step:** Most implementation playbooks conclude by invoking `Opening a PR`, while diagnostic/design playbooks return findings to `Bug fix`, `Perf issue`, or `Feature`.
7. **`**Reply:**` Output Contract (`18/22` files):** Explicit checklist of fields the final user reply must contain (omitted in `opening-a-pr.md` where PR body serves as output, `babysit.md`, `worktree-cleanup.md`? — correction: `worktree-cleanup.md` *does* have `**Reply:**` on line 12, whereas `autopilot-stack.md`, `babysit.md`, and `opening-a-pr.md` omit/modify it).

### 3.2 Complete Inventory of All 22 Playbooks (`skills/poteto-mode/playbooks/`)

| Playbook (`Lines/Bytes`) | Trigger / Intent | Condensed Steps | Skills / Principles / Subagents Invoked | Artifacts Read / Written | Exit / Stop Conditions | Chains Into |
|---|---|---|---|---|---|---|
| `authoring-a-skill.md` (`12L / 843B`) | Write or edit a `SKILL.md` | 1. Use Cursor `/create-skill`. 2. Validate frontmatter & links. 3. Test structural cases. 4. Ship PR. | Cursor `/create-skill`, `encode-lessons-in-structure`, `poteto-mode` routing proposal | Reads/writes `SKILL.md` + referenced scripts/links | Validated skill + PR opened | `Opening a PR` |
| `autonomous-run.md` (`13L / 1,990B`) | Drive one long task unattended to predicate | 1. State checkable predicate. 2. Arm `/loop` watcher/heartbeat. 3. Iterate minimal verified commits; fix side drift. 4. Log TSV. 5. Stop on predicate or true dead end. | Cursor `/loop`, `sequence-verifiable-units`, `show-me-your-work`, `poteto-mode` (for side fixes) | Writes `decisions.tsv`, commits, out-of-band fix PRs | Predicate satisfied or true dead end (never relax predicate) | `Opening a PR` (on side/final PRs, implied if shipped) |
| `autopilot-full.md` (`25L / 6,857B`) | Run independent PR queue end-to-end to merged | 1. Enforce operator grants. 2. Spawn 1 cloud `poteto-agent` owner per PR off trunk (`/deslop`, `/no-comments`, push early, log trail). 3. Rebase & run non-author `swarm` verify on code-ready head. 4. Rebase & merge only verified patch on green CI. 5. Root `/loop 1h` probes stuck agents via side effects & `/ketchup` on changes. 6. Stand down on operator stop. | Cloud `poteto-agent` owners, `swarm` verifiers, `/deslop`, `control-ui`/`control-cli`, `/no-comments`, `show-me-your-work`, Cursor `/loop`, `ketchup`, `gh` / `origin pr` | Root agent store (agent IDs, state, `stuck-after`, countersigns), `decisions.tsv`, branches, PRs | All queue PRs merged (except operator-owned/outside-queue items stop at merge-ready), or operator hold | `Opening a PR`, `Babysit`, `Shipping` (uses `patch-id` rule) |
| `autopilot-stack.md` (`8L / 862B`) | Build & verify PR queue or stack without merging | Runs `Autopilot-full`, replacing step 5 (stop at verified & green; zero pushes after handoff) and allowing PR stacking (restack child branches; keep verdict if `git patch-id` unchanged). | Inherits `Autopilot-full` stack (`poteto-agent`, `swarm`, `/deslop`, `/no-comments`, `/loop`, `ketchup`) | Same as `Autopilot-full`, stacked PR branches | Every PR verified & green at head; handed to human before merge | Modifies `Autopilot-full` (`Opening a PR`, `Babysit`) |
| `babysit.md` (`10L / 1,808B`) | Drive open PR(s) to merge-ready (`drive`/`threads-only`/`check`) | 1. Declare mode first line. 2. Poll via `scripts/watch-pr/watch-pr` (`gh`) or `origin pr`. 3. Handle conflicts (report branch & stop) → review threads (`bugbot-triage.md` disproof/fix) → CI (1 rerun on flake, fix diff failures). Never rebase/force-push/merge. | `poteto-agent` delegates (fix/reply), `bugbot-triage.md`, `watch-pr` / `origin pr` | Reads PR checks/threads; writes `payload.json`/reply commits | Merge-ready (owner approval wait), conflict/stale base blocker, or 1 pass in `check` mode | Terminal (hands off to human or `Shipping`) |
| `bug-fix.md` (`15L / 2,362B`) | Reproduce, root-cause, fix & verify defect | 1. Repro live via control skill. 2. Binary-search cause + trace + `/why` + instrumentation (`/loop` if stubborn). 3. `/architect` if cross-boundary + delegate fix (`bug-fix` model). 4. Verify repro passes. 5. Stage failing-repro commit before fix (`/tdd` if cheap). 6. Open PR. | `control-ui`/`control-cli`, `why`, Cursor `/loop`, `architect`, `poteto-agent` (`bug-fix` model), `tdd`, `sequence-verifiable-units` | Instrumentation logs (cleaned), failing test/repro commit, fix commit | Repro passes on original surface & PR opened | `Opening a PR` |
| `eval.md` (`25L / 2,720B`) | Blinded A/B evaluation of skill/prompt variants | 1. Frame rubric (withhold from candidates). 2. Prep sanitized dirs. 3. Write organic prompt. 4. Spawn blinded `arena` candidates (`poteto-agent`). 5. Spawn different-vendor `arena` judge. 6. Verify chain-following via workspace `agent-transcripts/`. 7. Read all outputs & synthesize. | `arena` (Phases B & C), `poteto-agent` (dispatchers on `medium-fast`), cross-vendor judge | Sanitized temp dirs, candidate code, `agent-transcripts/*.jsonl` | All candidates judged, transcripts audited, promote/reject synthesis delivered | None (terminal evaluation report) |
| `feature.md` (`21L / 2,821B`) | Build new/changed behavior cleanly | 1. Trace subsystem. 2. `/architect` shape. 3. Write 4-item throughput checkpoint todo. 4. Delegate code (`feature` model + `model-the-domain` shape) or `/arena` if multi-shape. 5. Verify on real surface. 6. Rebase into ordered units (`sequence-verifiable-units`). 7. `/interrogate` if contested. 8. Open PR. | `architect`, `separate-before-serializing-shared-state`, `model-the-domain`, `poteto-agent` (`feature` model), `arena`, `sequence-verifiable-units`, `interrogate`, `control-*` | Source files, 4-todo checkpoint, ordered commits | Verified on real surface & PR opened | `Opening a PR` |
| `hillclimb.md` (`21L / 4,487B`) | Iterative scientific optimization of one metric vs target | 1. Ground workload, metric & target+min-attempts stop predicate. 2. Build, test sensitivity & freeze lever (`benchmark-checklist`) + baseline. 3. Open `decision.tsv`. 4. Ground hypotheses (borrow `Perf issue` mantra order). 5. Loop 1 hypothesis/worktree (`hillclimb` model): measure, keep/commit win or revert. 6. Pivot on plateaus. 7. Stop on predicate/diminishing returns. 8. Open PR. | `prove-it-works`, `build-the-lever`, `benchmark-checklist`, `show-me-your-work`, `poteto-agent` (`hillclimb` model), `guard-the-context-window`, `separate-before-serializing-shared-state`, `sequence-verifiable-units`, `laziness-protocol` | Frozen benchmark harness, gitignored `decision.tsv`, 1 commit per win | Target + min-attempt predicate met, or marginal ideas exhausted / stuck surfaced | `Opening a PR` (with stacked win commits) |
| `investigation.md` (`14L / 934B`) | Read-only answer, walkthrough, or tradeoffs recommendation | 1. Trace code (`+ /why` for motivation). 2. Set 1-line `throughput checkpoint: n/a`. 3. Output structured walkthrough or tradeoffs table. 4. Apply `/unslop`. | `why`, (`how` implicitly via trace), parallel read-only readers, `unslop` | Read-only codebase/git/PR inspection | Cited explanation or candid judgment delivered (no edits, no PR) | Hands back to `Bug fix` or `Feature` if user proceeds |
| `multi-phase-plan.md` (`11L / 1,550B`) | Write phased / multi-PR checklist plan without coding | 1. Skip if 1–2 obvious files. 2. Settle open forks via `Prototype` first. 3. Write plan file (PR IDs, dep graph, files, unit/live/perf verification boxes). 4. Require trunk baseline for perf & human review box for interaction changes. 5. Hand back path & stop. | `sequence-verifiable-units`, `Prototype` | Plan Markdown file (`<path>` returned to user) | Plan file written & handed back; waits for explicit go | Calls `Prototype` during step 2; waits to feed `Feature` / `Autopilot-*` |
| `opening-a-pr.md` (`9L / 854B`) | Package verified work into clean ready PR | 1. Use worktree off trunk. 2. Rebase into small commits. 3. `/deslop` diff. 4. Format `type(scope): subject` + `<=40`-line 6-heading body (`/technical-writing`, `/unslop`, `/no-comments` via `poteto-mode`). 5. Stack via base branch; create non-draft PR (`gh` / `origin pr` / built-in). | `/deslop` (`cursor-team-kit`), `no-comments`, `technical-writing`, `unslop` (via `poteto-mode`), `gh` / `origin pr` | Git worktree, rebased commits, non-draft PR URL | Ready (`draft: false`) PR created (does **not** start `Babysit`) | Terminal sub-playbook (called by 9+ playbooks) |
| `pause-safely.md` (`10L / 1,145B`) | Explicit clean stop & crash-free checkpoint | 1. Finish/revert current atomic step; cancel nested subagents. 2. No PR/unpushed side effects. 3. Commit WIP (`wip: ...`). 4. Write `/tmp/<slug>-resume.md` (or point to `decisions.tsv`). | `show-me-your-work` (if trail exists) | `wip:` git commit, `/tmp/<slug>-resume.md` | Clean checkpoint committed & resume state reported (disabled by `"keep going"`) | Feeds future `Session pickup` |
| `perf-issue.md` (`25L / 1,564B`) | Fix measured one-off latency/CPU/memory regression | 1. Capture baseline trace + `/benchmark-checklist`. 2. Trace code; apply 7 perf mantras cheapest-first (stop once target met). 3. `/architect` if cross-boundary; delegate fix (`perf-issue` model); capture post-fix trace (`sequence-verifiable-units`). 4. Diff artifacts (JSON→sqlite). 5. Cite numbers & open PR. | `control-*`, `benchmark-checklist`, `architect`, `poteto-agent` (`perf-issue` model), `sequence-verifiable-units` | Baseline & post-fix traces, sqlite query diffs, PR | Target met & verified delta cited in opened PR | `Opening a PR` (or `Hillclimb` for sustained loop) |
| `prototype.md` (`14L / 2,175B`) | Cheap throwaway spike to settle UI/behavioral fork | 1. Scope exact decision (else route to `Feature`). 2. Gather references/moodboard if open. 3. Build throwaway in isolated scratch dir (no prod abstractions/tests). 4. Put options behind 1 switcher (`exhaust-the-design-space`). 5. Screenshot/log observations on matching surface. 6. Recommend direction. | `exhaust-the-design-space`, `control-ui`/`control-cli` | Isolated scratch directory, variant screenshots / timing logs | Decision + throwaway artifact presented | Hands direction to `Feature` (or `architect`); else stops |
| `refactoring.md` (`16L / 3,259B`) | Behavior-preserving structural reshape | 1. Pin behavior with tests/equivalence harness first. 2. Identify missing structure (`model-the-domain`). 3. Name target shape (`/architect` if cross-boundary). 4. `subtract-before-you-add` + `laziness-protocol`. 5. Migrate & delete legacy APIs in one wave (`refactoring` model). 6. Prove equivalence on real artifact. 7. Confirm lower reader load (else revert). 8. Ordered commits → PR. | `model-the-domain`, `foundational-thinking`, `redesign-from-first-principles`, `architect`, `subtract-before-you-add`, `laziness-protocol`, `migrate-callers-then-delete-legacy-apis`, `poteto-agent` (`refactoring` model), `prove-it-works`, `minimize-reader-load`, `sequence-verifiable-units` | Characterization pin tests, equivalence diff script, ordered commits | Zero behavior diff + lower reader load + PR opened (escalates large work to `figure-it-out`) | `Opening a PR` (or splits out `Feature`/`Bug fix`) |
| `runtime-forensics.md` (`11L / 1,298B`) | Diagnose live glitch, leak, or CPU spin | 1. Capture live artifact via control skill (CPU/heap/CDP). 2. Reduce large capture in subagent (`guard-the-context-window`). 3. Prove mechanism via live CDP eval/hotfix probe. 4. Map to `file:line`. 5. 1-line `throughput checkpoint: n/a`. | `control-*`, `guard-the-context-window`, subagent parser | Live profile/heap/CDP capture, temp probe (removed/noted) | Cited live mechanism & source line delivered (no fix) | Hands back to `Bug fix` or `Perf issue` |
| `session-pickup.md` (`11L / 1,766B`) | Resume or take over prior agent's branch/chat | 1. Read workspace `agent-transcripts/` / cloud URL / branch (bulk parsed in subagent). 2. Reconstruct branch, git diff, todos, `decisions.tsv` as authoritative. 3. Diff done vs pending without redoing work. 4. Re-route to target playbook. 5. Verify inherited claims on real artifact. | `guard-the-context-window`, `prove-it-works`, `recall` (implicitly / referenced in guide), subagent reader | Reads `agent-transcripts/*.jsonl`, `decisions.tsv`, git state | Resume point established & control transferred to execution playbook | Re-routes to `Feature` / `Bug fix` / `Autonomous run` / etc. |
| `shipping.md` (`12L / 4,440B`) | Independently verify & merge verified stack bottom-up | 1. Resolve `origin pr` / `gh`. 2. Spawn 1 cloud non-author verifier per PR (`PASS`/`PASS+NOTES`/`FAIL`). 3. Compute contiguous verified prefix from bottom. 4. Re-verify `git patch-id` after parent merges/rebases. 5. Merge lowest PR (`--squash` / `origin pr merge`), read back PR state, retarget next PR to trunk & restack. 6. Watch via `watch-pr --queued-stack` under `/loop` until `COMPLETE` at ceiling. | Cloud verifier agents (`control-ui`/`control-cli`), `watch-pr --queued-stack`, Cursor `/loop`, `gh` / `origin pr` | Verifier PR comments, `git patch-id` checks, merged PRs | Contiguous verified prefix merged up to ceiling PR (stops at first unverified gap) | Terminal landing playbook (called by `Autopilot-full`) |
| `trace-forensics.md` (`14L / 1,854B`) | Diagnose pre-captured CPU/heap/spindump file | 1. Load capture via subagent parser (`guard-the-context-window`). 2. Normalize samples/nodes into queryable SQLite DB. 3. Query hot path / GC retainer chain / blocked wait reason. 4. Resolve symbols to `file:line`. 5. Diff paired before/after capture if present. 6. 1-line throughput checkpoint. | `guard-the-context-window`, subagent trace parser | Captured trace file, derived SQLite query DB | Cited source diagnosis (or explicit unmapped-symbol limit; no fix) | Hands back to `Bug fix` or `Perf issue` |
| `visual-parity.md` (`11L / 1,208B`) | Pixel-exact UI match against frozen baseline | 1. Capture/freeze visual regression screenshot baseline first. 2. Lock anti-tampering rules (never edit baseline/harness to pass). 3. Migrate 1 component/worktree (`separate-before-serializing-shared-state`), shared primitives first. 4. Run image diff via control skill + `/loop` per component until `0` diff. 5. Open PR(s). | `separate-before-serializing-shared-state`, `control-ui`, Cursor `/loop`, parallel worktree agents | Frozen baseline screenshots, pixel-diff images, PR(s) | Pixel diff = `0` across components & PR(s) opened | `Opening a PR` |
| `worktree-cleanup.md` (`12L / 2,932B`) | Safely reclaim disk from worktrees & iOS simulators | 1. Run `df -h /` + `scripts/worktree-audit.sh`. 2. Cross-check pinned/active chats from user/sidebar. 3. Fan subagents to inspect `verify-recent-chat` transcripts (`guard-the-context-window`). 4. Pause on `wip:N` tracked edits or active chats; auto-prune clean+merged+unused. 5. Run `git worktree remove --force` + `prune`. 6. Clean `xcrun simctl` / Xcode / Cursor / pkg caches; check `df -h /`. | `build-the-lever`, `encode-lessons-in-structure`, `prove-it-works`, `guard-the-context-window`, `worktree-audit.sh`, subagent transcript readers | Reads `git worktree list`, `gh`/`origin pr`, `agent-transcripts/`; deletes confirmed stale dirs/simulators | Confirmed safe items pruned; risky `wip:N` / in-use held back & reported | Terminal maintenance playbook |

---

## 4. Playbook Composition Graph

Playbooks compose in four distinct ways:
1. **Sequential Hand-off / Chain (`chains into`):** 9 build/change playbooks terminate by running `Opening a PR`. Diagnostic playbooks (`Investigation`, `Runtime forensics`, `Trace forensics`) and `Prototype` hand back decisions/causes to `Bug fix`, `Perf issue`, or `Feature`. `Session pickup` restores context and hands control to whichever operational playbook remains.
2. **Hierarchical Orchestration (`invokes`):** `Autopilot-full` (and `Autopilot-stack` overriding its merge step) composes `Opening a PR`, `Babysit`, and `Shipping` across a fleet of cloud PR owners.
3. **Rule / Sub-routine Borrowing (`borrows`):** `Hillclimb` explicitly borrows the 7-mantra order from `Perf issue` (`hillclimb.md:10`) and the `/loop` wake mechanism from `Autonomous run` (`hillclimb.md:15`). `Eval` borrows Phase B/C machinery from `skills/arena/SKILL.md`. `Autopilot-full` borrows the `git patch-id` verdict-preservation rule from `Shipping`.
4. **Fallback / Escalation (`escalates`):** Unmatched, cross-cutting, or unattended tasks escape the 22-playbook set into `skills/figure-it-out/SKILL.md`; `Refactoring` explicitly escalates large/cross-cutting work to `figure-it-out`.

```mermaid
flowchart TD
    Router(["/poteto-mode Router<br/>(skills/poteto-mode/SKILL.md)"])

    %% Fallback & Intake
    Router -->|"No match / large / unattended"| FIO["figure-it-out<br/>(Custom Phase Designer)"]
    Router -->|"Explicit pause"| PS["Pause safely<br/>(wip: commit + resume.md)"]
    PS -.->|"Resumed later by"| SP["Session pickup<br/>(Read transcripts + diff)"]
    Router -->|"Take over branch/chat"| SP

    %% Read-only & Design Upstream
    Router -->|"Read-only Q"| INV["Investigation"]
    Router -->|"Live glitch/leak"| RF["Runtime forensics"]
    Router -->|"Saved profile/heap"| TF["Trace forensics"]
    Router -->|"Design/empirical fork"| PRO["Prototype"]
    Router -->|"Multi-PR plan"| MPP["Multi-phase plan"]
    MPP -->|"Step 2: settle forks"| PRO

    %% Hands back / re-routes
    SP -->|"Re-routes remaining work"| FEAT
    SP -->|"Re-routes remaining work"| BUG
    INV -.->|"If proceeding to code"| BUG
    INV -.->|"If proceeding to code"| FEAT
    RF -.->|"Root cause found"| BUG
    RF -.->|"Hot path found"| PERF
    TF -.->|"Root cause found"| BUG
    TF -.->|"Hot path found"| PERF
    PRO -->|"Chosen direction"| FEAT

    %% Execution Playbooks
    Router -->|"New behavior"| FEAT["Feature"]
    Router -->|"Defect"| BUG["Bug fix"]
    Router -->|"One-off slowness"| PERF["Perf issue"]
    Router -->|"Sustained metric loop"| HC["Hillclimb"]
    Router -->|"Behavior-preserving"| REF["Refactoring"]
    REF -.->|"Too large/cross-cutting"| FIO
    Router -->|"Pixel diff UI"| VP["Visual parity"]
    Router -->|"Write/edit skill"| AUTH["Authoring a skill"]
    Router -->|"Single unattended predicate"| AUTO["Autonomous run"]

    %% Borrowed routines
    HC -.->|"Borrows mantra order (step 4)"| PERF
    HC -.->|"Borrows /loop wake (step 5)"| AUTO

    %% PR & Fleet Orchestration
    FEAT --> OPR["Opening a PR<br/>(Worktree, /deslop, <=40L PR)"]
    BUG --> OPR
    PERF --> OPR
    HC --> OPR
    REF --> OPR
    VP --> OPR
    AUTH --> OPR
    AUTO --> OPR

    Router -->|"Queue to merged"| APF["Autopilot-full"]
    Router -->|"Queue/stack, no merge"| APS["Autopilot-stack"]
    APS -->|"Wraps & suppresses step 5 merge"| APF
    APF -->|"Per owner: open PR"| OPR
    APF -->|"Per owner: clear threads/CI"| BAB["Babysit"]
    APF -->|"Step 5 & patch-id rule"| SHIP["Shipping"]

    Router -->|"PR status / green"| BAB
    Router -->|"Land verified stack"| SHIP

    %% Standalone terminals
    Router -->|"A/B test skill"| EVAL["Eval<br/>(Uses arena B/C)"]
    Router -->|"Disk reclaim"| WTC["Worktree cleanup"]
```

---

## 5. Delegation & Fan-Out Layer

### 5.1 Agent Wrapper & First-Line Contract

`skills/poteto-mode/SKILL.md:86` separates **orchestration** from **delegation**:
- **Orchestrator:** The chat receiving `/poteto-mode` owns the playbook, todo list, verification review, and all `Task` spawns (`README.md:211-212`).
- **Standard Worker (`subagent_type: "poteto-agent"`):** Defined in `agents/poteto-agent.md` (`is_background: true`, `model: claude-opus-5-5-xhigh-fast`). Before doing any work, `poteto-agent` must read `poteto-mode/SKILL.md` in full (via parent-supplied absolute path or by scanning `~/.cursor/plugins/` for the highest `version` in `.cursor-plugin/plugin.json`). Substituting `generalPurpose` skips that read (`agents/poteto-agent.md:5`).
- **Exception for `inherit-parent`/`auto` & Routed Skills:** When `~/.cursor/rules/pstack-models.mdc` sets a role to `inherit-parent` or `auto`, the parent omits `model` and spawns `generalPurpose` instead of `poteto-agent` (because `poteto-agent.md` hardcodes `model: claude-opus-5-5-xhigh-fast`, `skills/poteto-mode/SKILL.md:88`). Routed skills (`swarm`, `interrogate`) explicitly require `generalPurpose`.
- **Mandatory `worker.md` Kickoff Contract (`skills/poteto-mode/SKILL.md:20`, `worker.md:1-11`):** Every spawned `Task` subagent or Project worker must receive `Read <path>/worker.md before anything else.` as line 1 of its prompt. `worker.md` locks in 7 global invariants:
  1. Work for the **human operator**, not the parent agent.
  2. Kickoff's bar is the whole bar (add no extra gates/sign-offs).
  3. Hold/block only for failing runs at HEAD or user-hitting bugs.
  4. **Never call `AskQuestion`** inside a worker; decide reversible choices and explain; stop only on deploys, data deletion, shared force-push, or external messages.
  5. Open PRs **non-draft** (`draft: false`), never draft.
  6. Title format: `type(scope): subject`.
  7. PR body: `<=40` lines, exact `##` heading sequence (`Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`, dropping empties), offloading bulky tables/logs to files or PR comments.

### 5.2 Fan-Out Engines (`swarm`, `arena`, `interrogate`)

| Engine | Target Shape | `subagent_type` & Environment | Output Contract & Aggregation | Failure / Dropout Handling |
|---|---|---|---|---|
| **`swarm`** (`skills/swarm/SKILL.md`) | Partitioned slices, coverage matrices, gauntlets, or declared races (`first pass` / `rank all` / `best-of`) | `generalPurpose`, `environment: "cloud"` (`run_in_background: true`, `cloud_base_branch` if non-trunk) | Workers return `PASS`, `ISSUES`, or `BLOCKED` + exact SHAs + method; parent builds 1 consolidated table | Missing SHA/method → drop & respawn **once**; second miss or dropout → recorded as explicit `gap` (never counts as `PASS`) |
| **`arena`** (`skills/arena/SKILL.md`) | N competing implementations/designs for 1 identical brief (`arena runners`, default 3, min 2) | `run_in_background: true` (configured runners); separate worktrees or `/tmp/arena-<slug>/candidate-<n>/` | Cross-vendor readonly judge (`arena cross-judge pool`) scores rubric by path label; parent reads all end-to-end, picks base, **manually grafts** winning parts, verifies | Dropout → proceed with `N-1`; no cross-vendor judge available → parent skips Phase C and notes it |
| **`interrogate`** (`skills/interrogate/SKILL.md`) | Adversarial diff/design stress-test (`interrogate reviewers`) | `generalPurpose` in isolated worktrees with uncommitted changes copied | Adversaries must run code/repro; parent **reruns** every command, drops all unexecuted/style/speculative claims, merges root causes | Outputs **Findings** + per-adversary **Dropped** counts + reasons (`"no verified findings"` is valid) |

### 5.3 Context Isolation, Concurrency Limits & Model Routing

- **Context Isolation (`principle-guard-the-context-window`, `principle-separate-before-serializing-shared-state`):**
  - Default `Task` parameters: `run_in_background: true`, `readonly: false` (`readonly strips MCP`, `poteto-mode/SKILL.md:88`), file pointers rather than inlined file contents (`line 88`).
  - Bulk consumers (`trace-forensics`, `runtime-forensics`, `session-pickup`, `worktree-cleanup`, `automate-me`, `eval`) explicitly dispatch raw JSONL/profile/heap/transcript parsing to subagents so the parent holds only condensed summaries.
  - Shared-write avoidance: `swarm` mandates separate writable outputs; `arena`/`interrogate`/`hillclimb`/`visual-parity` mandate separate git worktrees, scratch dirs, or cloud VMs (`docs/guide/02-poteto-mode.md:114-126`).
- **Concurrency Limits (Important Reality Check):** `pstack` has **no programmatic concurrency cap or semaphore**. Concurrency is bounded only by soft prose and configuration heuristics:
  - Panel counts (`arena`, `interrogate`) equal the comma-separated list length in `pstack-models.mdc` (`setup-pstack/SKILL.md:40`, default `3`).
  - `figure-it-out/SKILL.md:31` warns *"Don't over-fan."*
  - `docs/guide/02-poteto-mode.md:123` notes *"a laptop runs only a handful at once."*
  - `autopilot-full.md` runs arbitrary parallel PR owners off trunk and relies on `/loop 1h` heartbeat probing against `stuck-after` runtimes logged in the root store rather than a hard `max_parallel` cap.
- **Model Selection (`~/.cursor/rules/pstack-models.mdc` & `poteto-mode/SKILL.md:88-96`):**
  - Defaults (`# defaults: 3`, `budget: large`): `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, `judgment and prose` → `claude-opus-5-5-xhigh-fast`; `swarm workers` → `claude-opus-5-5-high-fast`; `arena runners` & `interrogate reviewers` → `[claude-fable-5-2-high, claude-opus-5-5-high-fast, gemini-4-neon-xhigh]`; `arena cross-judge pool` → `[claude-opus-5-5-high-fast, gemini-4-neon-xhigh]`.
  - **Fable 5.2 Gate (`line 94`):** Restricted outside review/design panels unless user explicitly named Fable or **two** Opus 5.5 xhigh runs of the same brief failed its check.
  - **Dynamic Scaling & Rejection Chain (`line 96`):** Parent adjusts effort ±1–2 steps within the role's family (never above `xhigh`; Opus always keeps `-fast`). If `Task` rejects a slug, never retry it—fall back through: role rule/default → calling skill fallback → closest valid slug in same family → omit `model`.

---

## 6. State & Control Plane

### 6.1 Ephemeral Execution State (Session Todolist)

- Every `/poteto-mode` invocation starts by copying the selected playbook's steps verbatim into Cursor's todolist tool (or `TodoWrite` / reply-tracked list in Claude Code per `docs/harness/claude-code.md:11`).
- `feature.md:7-11` requires an explicit **4-item throughput checkpoint** inside the todo list (`Blocking first steps`, `Independent workstreams`, `Shared mutable state`, `Smallest safe decomposition`), requiring `n/a: <reason>` rather than deletion and rewriting at phase boundaries (`line 19`). `figure-it-out` dynamically inserts concrete per-unit steps between Phase C and Phase D todos.

### 6.2 Durable & Crash-Recoverable State

| State Store | Written / Read By | Structure & Integrity Controls |
|---|---|---|
| **`decisions.tsv` / `.audit/<task-slug>.tsv`** | `show-me-your-work`, `autonomous-run`, `hillclimb`, `figure-it-out`, `autopilot-full`, `pause-safely`, `session-pickup` | Append-only 6-column TSV (`ts`, `phase`, `decision`, `why`, `evidence`, `result`). `scripts/log.sh` flattens tabs/newlines and neutralizes spreadsheet formulas (`=`, `+`, `-`, `@`). Multi-run resumes write a `phase=start` fence row; end-of-run checks audit rows against `agent-transcripts/` and run a cross-vendor reviewer emitting an `Attention` section (`show-me-your-work/SKILL.md:54-75`). |
| **Root Agent Store** | `autopilot-full.md:12,20` | Stores child agent IDs, states, `stuck-after` runtimes, and root countersigns for loosened gates (path supplied by Cursor system prompt). |
| **Git Branches, Worktrees & `wip:` Commits** | `opening-a-pr`, `pause-safely`, `session-pickup`, `autopilot-full`, `worktree-cleanup` | Cloud owners push early and push every unit (`--force-with-lease` pinned to last pushed SHA). `pause-safely` commits uncommitted work as `wip:` + `/tmp/<slug>-resume.md`. `shipping` validates `git patch-id` across rebases so stacked verdicts survive intact SHA changes only when code is identical. |
| **Workspace `agent-transcripts/`** | `eval.md`, `show-me-your-work`, `session-pickup`, `recall`, `automate-me`, `worktree-cleanup` | JSONL session logs scoped strictly to the active workspace's directory (`~/.cursor/projects/<slug>/agent-transcripts/` or `~/.claude/projects/<slug>/`); global `~/.cursor/projects/*/` globs are explicitly banned (`eval.md:23`, `session-pickup.md:5`). |
| **`watch-pr` State (`QueueState`)** | `babysit.md`, `shipping.md` | Pure TypeScript/Bun state machine tracking `PrContext` / `PrSnapshot`, exponential query-error backoff (`60s`→`300s`), `maxQueryErrors: 5`, and semantic exit codes (`0` ready/complete/status, `2` conflicts, `3` threads, `4` CI, `5` timeout, `6` merge-gate, `7` query error, `64` usage). |

### 6.3 Scheduling & Human-in-the-Loop (HITL) Gates

- **Loop Wake Engine:** Built atop Cursor's `/loop` (`autonomous-run.md:6` uses event watchers + heartbeat fallback or fixed intervals; `autopilot-full.md:22` runs `/loop 1h` re-reading the playbook from trunk each tick to cure context drift; `shipping.md:9` watches `watch-pr --queued-stack`; `visual-parity.md:8` loops until pixel diff = `0`).
- **Autonomous vs. Always-Pause Boundary (`poteto-mode/SKILL.md:76-82`, `worker.md:7`):**
  - **Autonomous (Never Block):** Code/test edits, MCP reads/writes, team chat, ticket updates, kicking off evals, pruning clean merged unused worktrees. Workers inside `Task` **never** call `AskQuestion`.
  - **Hard Pause Gates:** Force-pushing to shared branches, deploys, data deletion (including `wip:N` tracked uncommitted worktrees in `worktree-cleanup.md:6`), external customer messages (`SKILL.md:78`); security/privacy/auth/billing/migration/ambiguous Bugbot threads (`bugbot-triage.md:79-82`); `Multi-phase plan` before coding (`multi-phase-plan.md:9`); explicit operator `"stop"` zero-writes hold (`autopilot-full.md:24`).
  - **Session Overrides (`SKILL.md:80`):** Phrases like `"Don't stop"`, `"going to bed"`, `"run until done"`, `"be fully autonomous"` suppress optional confirmation prompts and disable `Pause safely`, while irreversible gates remain active unless pre-authorized (`07-overnight.md:25-33`).

---

## 7. Rigorous Evaluation of the API Gateway Analogy

### 7.1 Concept-by-Concept Mapping Table

| Gateway Concept | `pstack` Counterpart | Fidelity | Evidence & Exact Behavior |
|---|---|---|---|
| **Request Ingress** | `/poteto-mode` slash attachment or `Option/Alt+Enter` Custom Mode | **Moderate** | Single entry surface (`SKILL.md` + `poteto-help`); Custom Mode keeps the "listener" active across turns (`docs/guide/01-setup.md:62-64`). |
| **AuthN / AuthZ** | Autonomy rules + `worker.md` permission boundary + `autopilot-full` operator grants | **Low–Moderate** | No identity verification, but strict capability/permission gates: workers cannot call `AskQuestion` or merge (`worker.md:7`, `babysit.md:10`), root countersigns gate relaxations (`autopilot-full.md:20`), and irreversible actions pause (`SKILL.md:78`). |
| **Routing Table** | `SKILL.md:110` 22-name list + `Non-negotiables` triggers (`19-29`) + `poteto-help:122-130` | **Low (Breaks)** | Pure natural-language prose interpreted probabilistically by an LLM, not a deterministic lookup table or predicate matcher. |
| **Request Transformation / Normalization** | Goal restatement (`SKILL.md:19`) + `/sharpen` + `/reframe` + `/in-your-own-words` | **Moderate** | Normalizes messy prompts into goal + smallest change + done predicate + real constraints before downstream steps (`docs/guide/02-poteto-mode.md:40-85`). |
| **Rate Limiting / Concurrency Limits** | Panel list lengths + prose guidance (`"Don't over-fan"`, `"handful at once"`) + budget ladder | **Very Low (Weak)** | **No programmatic queue depth, token bucket, or `max_parallel` cap.** `autopilot-full` launches parallel PR owners unbounded in spec. |
| **Load Balancing / Backends (Models)** | `~/.cursor/rules/pstack-models.mdc` role mapping + `arena` cross-vendor judging + slug fallback chain | **High** | Closest gateway-like subsystem: maps logical roles (`bug-fix`, `swarm workers`, panels) to backend model slugs (`Opus`, `Fable`, `Gemini`), adjusts reasoning levels (`xhigh`→`low`), and falls back on rejected slugs (`SKILL.md:88-96`). |
| **Service Registry / Discovery** | `../<name>/SKILL.md` relative layout + `poteto-agent.md` `~/.cursor/plugins/` version scan + `scripts/check-pstack-docs.mjs` | **Moderate** | Self-contained directory convention (`SKILL.md:11`) plus `poteto-agent` version-max plugin discovery and `setup-pstack` live model probing (`setup-pstack/SKILL.md:14`). |
| **Middleware / Plugins Chain** | `Non-negotiables` cross-cutting triggers (`/deslop`, `/no-comments`, `/unslop`, `/technical-writing`, `worker.md`) | **High** | Cross-cutting pre/post hooks wrapped around almost every playbook: pre-task goal restate, worker kickoff `worker.md`, pre-commit `/deslop` + `/no-comments`, reply `/unslop` + epistemic labels. |
| **Circuit Breaker / Retries / Timeouts** | `watch-pr` backoff & `maxQueryErrors: 5`; `autopilot-full` `stuck-after` probe; `Fable 5.2` 2-fail escalation; `autonomous-run` dead-end escape | **Moderate–High** | Deterministic retry/backoff/timeout in `watch-pr/policy.ts`; heuristic circuit breaking in `autopilot-full` (`/loop 1h` probes side effects past `stuck-after` and replaces agent) and `SKILL.md:94` (escalates to Fable after 2 Opus failures). |
| **Observability / Logging / Tracing** | `decisions.tsv` (`show-me-your-work/scripts/log.sh`), `agent-transcripts/*.jsonl`, `/ketchup`, root agent store | **High** | Structured TSV audit trail, raw transcript auditing (`eval.md`, `show-me-your-work`), and operator catch-up summaries (`/ketchup`). |
| **Response Aggregation** | `swarm` Phase C/D table, `arena` Phase D/E graft, `interrogate` root-cause merge, `autopilot-full` `/ketchup` | **High** | Synthesizes `N` parallel subagent artifacts/verdicts into one non-dumped report (`guard-the-context-window`). |
| **Caching** | `git patch-id` verdict reuse (`shipping.md`, `autopilot-stack.md`), `bootstrap.ts` install hash | **Low (Domain-specific)** | No prompt/response cache; `shipping` caches expensive human/swarm verification across clean rebases via `git patch-id` equivalence. |
| **Versioning** | `.cursor-plugin/plugin.json` (`0.15.48`), `# defaults: 3` schema marker in `pstack-models.mdc`, `watch-pr` `schemaVersion: 1` | **High** | Explicit schema migration logic in `setup-pstack/SKILL.md:21-29` (`# defaults: 3`, `# defaults: 2`, `# budget: unlimited` → `large`), plus version-sorted plugin lookup in `poteto-agent.md:10`. |
| **Schema Validation / Contracts** | Playbook `**Reply:**` schemas, `worker.md` PR spec, `swarm` `PASS/ISSUES/BLOCKED` + SHA check, `watch-pr/types.ts` | **Moderate–High** | Strong static/runtime schemas inside TS scripts (`watch-pr`, `statechart`); soft LLM-enforced schemas for prose outputs (`**Reply:**`, PR 40-line 6-heading rule, `swarm` respawn-once on missing SHA). |
| **Idempotency** | `principle-make-operations-idempotent`, `setup-pstack` full overwrite, `worktree-audit.sh`, `log.sh` `>>` header check, `shipping` read-back | **Moderate** | Explicitly mandated as a design principle (`SKILL.md:54`) and implemented in helper scripts (`setup-pstack:48`, `shipping.md:8`), though mid-chat LLM steps are inherently stateful rather than replay-idempotent. |

### 7.2 Where the Analogy Holds vs. Where It Breaks

**Where it holds:**
1. **Single Front Door + Cross-Cutting Middleware:** Like a gateway terminating TLS and enforcing auth/logging/headers before upstream handlers, `/poteto-mode` wraps every task in goal restatement, `worker.md` delegation contracts, `/deslop`/`/no-comments` hygiene, `/unslop`, and epistemic reply formatting.
2. **Backend Model Pool Selection & Fallback:** `pstack-models.mdc` + `poteto-mode/SKILL.md:88-96` acts like an **LLM Gateway** routing logical roles (`feature`, `swarm workers`, panels) to concrete vendor endpoints with effort tiers and error-driven fallback chains.
3. **Scatter-Gather Aggregation:** `swarm`, `arena`, and `interrogate` behave like API composition gateways that fan out sub-requests in parallel and normalize/merge responses.

**Where it fundamentally breaks:**
1. **No Router/Backend Separation (The Router *Is* the Executor):** An API gateway forwards bytes to an upstream microservice and stays out of business logic (`SKILL.md:86` explicitly says *"The chat that receives `/poteto-mode` runs the playbook itself"*). Here, the parent LLM parses the prompt, picks the playbook, writes code/runs tools directly, spawns workers, reviews diffs, and authors the final answer inside one mutable context window.
2. **Probabilistic Prose Interpretation vs. Deterministic Routing:** Gateways route deterministically on HTTP verb/path/headers. `poteto-mode` classifies free-form intent against comma-separated names and prose triggers, meaning subtle wording shifts (`"check on pr 123"` vs `"land the stack"` vs `"repro this bug"`) change the execution graph probabilistically.
3. **Long-Lived Stateful Control Loop, Not Request-Response:** Playbooks are multi-hour/multi-turn sagas (`/loop 1h`, `wip:` checkpoints, `Session pickup`, `Hillclimb` loops, bottom-up stack merges) with recursive cross-playbook transitions—completely alien to stateless HTTP proxying.
4. **No Wire Isolation or Hard Quotas:** All routing state, rules, and user turns share one LLM context buffer; there is no hard rate limiter, circuit isolation, or schema validator rejecting malformed LLM tool-loops before tokens are spent.

### 7.3 Architectural Verdict

- **API Gateway?** **Weak fit (only ~25% applicable, specifically on `pstack-models.mdc` backend model routing + middleware triggers).** Using the API-gateway mental model misleads engineers into assuming deterministic route matching, isolated upstream workers, and hard concurrency quotas that `pstack` does not have.
- **Front Controller + Embedded Workflow / Saga Orchestrator + Runbook Executor?** **Best fit (~90% accurate):**
  - **Front Controller** (`poteto-mode/SKILL.md`): Single entry point (`Option/Alt+Enter` Custom Mode) enforcing global policies (`Non-negotiables`, `Principles`, `Autonomy`, `Writing the reply`) before dispatching to concrete handlers.
  - **Runbook Executor** (`playbooks/*.md` + verbatim todolist copy): Operational SOP checklists executed step-by-step by the parent LLM.
  - **Workflow / Saga Orchestrator** (`Feature`, `Autopilot-full`, `Shipping`, `Hillclimb`, `figure-it-out`): Coordinates long-running distributed units (`poteto-agent` cloud workers, `git worktree` isolation, `watch-pr`, `decisions.tsv` audit logs, `wip:` compensating checkpoints on pause/failure, and bottom-up `git patch-id` stack landing).

### 7.4 LLM-as-Router Failure Modes & `pstack`'s Mitigations

| Failure Mode | How It Manifests in `pstack` | `pstack` Mitigation & Evidence | Residual Risk |
|---|---|---|---|
| **Misrouting / Built-in Collision** | User asks `"check on pr 123"` and Cursor invokes built-in `/autopilot` instead of `Babysit`, or `"repro this"` triggers `Bug fix` edits instead of read-only `Investigation`. | Explicit negative route rule (`SKILL.md:27`: *"Babysit playbook, not Cursor's built-in babysit skill"*); `disable-model-invocation: true` on `58/59` skills; `"don't change any code yet"` / `"new task"` cues (`02-poteto-mode.md:102-112`). | Still probabilistic if user omits qualifiers or runs outside Custom Mode. |
| **Context Amnesia / Skipped Steps** | Mid-playbook turns drift away from `Opening a PR`, skip `no-comments`, or drop verification steps under context pressure. | Verbatim todolist copy (`SKILL.md:108`); `Feature` 4-item throughput checkpoint forbidding silent drops (`feature.md:7`); `autopilot-full` `/loop 1h` re-reading the playbook from trunk each tick (`autopilot-full.md:22`). | `poteto-mode` still lets main context swell if LLM reads 24 leaf principle files (`SKILL.md:15,32`). |
| **Delegated Subagent Rule Drift** | Spawned `generalPurpose` agents ignore `poteto-mode`'s non-draft PR rules, ask blocking `AskQuestion`s, or pad PR bodies. | Mandatory line 1 `Read <path>/worker.md before anything else.` (`SKILL.md:20`); `poteto-agent` requires reading `poteto-mode/SKILL.md` in full (`agents/poteto-agent.md:10`). | `swarm` & `interrogate` spawn `generalPurpose` (unless parent manually adds `worker.md`), and `poteto-agent` hardcodes `~/.cursor/plugins/`. |
| **False-Positive / Author-Biased Verification** | Agent claims `"done"` from `"it compiles"` or checks its own buggy code blindly. | `prove-it-works`; non-author `swarm` verifiers + `git patch-id` matching (`autopilot-full.md`, `shipping.md`); `interrogate` drops any finding lacking an executed repro; `eval.md` audits `agent-transcripts/` instead of self-reports. | High token/latency multiplier; local worktrees in `interrogate` can still fail to boot without cloud env parity. |
| **Unintended Auto-Loading / Metadata Drift** | Individual skill triggers unexpectedly or frontmatter disagrees with behavior. | `disable-model-invocation: true` on `58/59` skills; `check-pstack-docs.mjs` enforces doc/tree parity in CI. | `typescript-best-practices/SKILL.md` mixes `paths: ["**/*.ts", "**/*.tsx"]` with `disable-model-invocation: true`, silently disabling auto-attach (`05-build-and-clean.md:53`). |

---

## 8. Practical Implications: Extending, Overriding & Integrating `pstack`

### 8.1 Adding a New Custom Playbook or Route

Depending on whether you want **project-local** customization or a **forked `pstack` plugin**:

1. **Forking `pstack` (First-Class Playbook):**
   - Create `pstack/skills/poteto-mode/playbooks/<kebab-name>.md` following the 7-part playbook anatomy (`### Title`, bold ownership lead, numbered steps naming model roles/`principle-*`/`worker.md`, surface verification gate, `Opening a PR` hand-off if code-producing, and `**Reply:**` schema).
   - Add `<Title>` to the comma-separated list in `pstack/skills/poteto-mode/SKILL.md:110` (and add a trigger arrow in `Non-negotiables` or `poteto-help/SKILL.md` if it needs phrase disambiguation or overrides a Cursor built-in).
   - Add its link/entry to `pstack/README.md` (`check-pstack-docs.mjs:121` fails CI if `README.md` misses any playbook link) and run `node scripts/generate-pstack-harness-trees.mjs` + `node scripts/check-pstack-docs.mjs` from repo root so `harness/pstack/claude-code/` stays synced.
2. **Project-Local Extension (Recommended Without Forking `pstack`):**
   - **Personal `<handle>-mode` wrapper (`/automate-me`):** `skills/automate-me/SKILL.md` generates `.cursor/skills/<handle>-mode/SKILL.md` (with `disable-model-invocation: true`) layering your custom playbooks/routes atop `pstack` by path reference (`docs/guide/09-make-it-yours.md:9-20`).
   - **Standalone Repo Skill + Rule Pointer:** Author `.cursor/skills/<workflow>/SKILL.md` via `playbooks/authoring-a-skill.md`, then add a 1-line routing trigger in `.cursor/rules/workflow.mdc` (`alwaysApply: true`) directing `/poteto-mode` to route `<intent>` to `.cursor/skills/<workflow>/SKILL.md` instead of `figure-it-out`.

### 8.2 Overriding Routing & Execution Behavior

- **Prompt-Level Overrides (`docs/guide/02-poteto-mode.md`, `skills/poteto-help/references/prompting.md`):**
  - *Force re-classification mid-mode:* Start with `"new task"`.
  - *Pin read-only `Investigation`:* Append `"don't change any code yet"`.
  - *Force specific sub-skills:* Name explicit overrides (`"if there's a cheap test path, /tdd it"`, `"use /verify-<app>"`, `"answer open questions with prototypes"`, `"let me review before proceeding"`, `"autopilot, don't merge"`).
  - *Steer by principle name:* `"apply subtract before you add"`, `"apply prove it works"` (`docs/guide/08-principles.md:7-25`).
- **Model & Cost Overrides (`~/.cursor/rules/pstack-models.mdc`):**
  - Re-run `/setup-pstack` (`budget: medium` or `small`), set specific roles to `auto` / `inherit-parent` (runs on parent chat model via `generalPurpose`), or shorten `arena runners` / `interrogate reviewers` lists to reduce fan-out (`docs/guide/01-setup.md:45-53`).
- **Claude Code Harness Overrides:** Use `~/.claude/rules/pstack-models.md` (`<model> <effort>`, no frontmatter) and read `docs/harness/claude-code.md` once per session (`pstack` skips Cursor Automations/Bugbot creation cleanly).

### 8.3 Integrating `/poteto-mode` in Front of `mattpocock/skills` & `addyosmani/agent-skills`

Placing `/poteto-mode` as the Front Controller in front of `mattpocock/skills` and `addyosmani/agent-skills` works cleanly **only if you eliminate router, TDD, and PR-format collisions explicitly**:

| Conflict Area | Why Naive Co-Installation Collides | Concrete Resolution Pattern |
|---|---|---|
| **1. Competing Meta-Routers** | `poteto-mode`, `addyosmani/using-agent-skills` (+ `hooks/session-start.sh`), and `mattpocock/ask-matt` all claim top-level routing. | **One Front Controller:** Use `/poteto-mode` (Cursor) as sole router. **Do not install** `addyosmani/using-agent-skills` or `hooks/session-start.sh`; keep `mattpocock` skills as explicit phase tools invoked manually or from a thin `.cursor/rules/workflow.mdc` table. |
| **2. Upfront Alignment vs. "No Planning"** | `pstack` skips PRDs/stories (*"the best spec is code"*); `mattpocock` enforces `grill-with-docs` → `GLOSSARY.md` → `to-spec` → `to-tickets`; `addyosmani` enforces `spec-driven-development` + `planning-and-task-breakdown`. | **Upstream / Downstream Split:** Run `mattpocock` (`grill-with-docs`, `domain-modeling`, `to-spec`, `to-tickets`) **before** starting `/poteto-mode` on ambiguous features, then feed each sliced ticket to `/poteto-mode` (`Feature`, `Bug fix`, or `Autopilot-stack`). Use `addyosmani/constraint-driven-development` (`CONSTRAINTS.md` + `quality-gate.mjs`) once per repo as the automated floor. |
| **3. Context Description Bloat & Auto-Firing** | `addyosmani` leaves all `26` skills auto-discoverable (`198-880` chars each), and `mattpocock` leaves `11` model-invocable, causing them to fire unexpectedly mid-playbook (e.g., `mattpocock/prototype` firing on `/implement`). | Set `disable-model-invocation: true` on imported `addyosmani` / `mattpocock` skills you only want called deliberately, and reference them explicitly by path/name from `.cursor/rules/workflow.mdc`. |
| **4. Three Competing TDD Rules** | `pstack/tdd` = bug/cheap-path only; `mattpocock/tdd` = seam-based Red-Green (no mid-loop refactor); `addyosmani/test-driven-development` = strict RGR + refactor + 80/15/5. | Declare **one** TDD policy in `.cursor/rules/workflow.mdc` (e.g., `mattpocock/tdd` for product features, `addyosmani` RGR for `core/` infra, and `pstack` live verification via `verify-<app>` / `control-ui` as the final merge bar). |
| **5. Commit & PR Format Clashes** | `pstack/worker.md` mandates non-draft PRs, `<=40`-line 6-heading body (`Why..Verification`), and stacked follow-ups (`shipping.md`); `mattpocock/pr` wants Visual + Evidence + Door/Blast Radius; `addyosmani/git-workflow-and-versioning` pushes atomic trunk commits; `mattpocock/implement` calls `code-review` pre-commit (`...HEAD` bug). | Keep `pstack` (`opening-a-pr`, `babysit`, `shipping`) as the **git/PR execution engine**, optionally embedding `mattpocock/pr`'s `Before/After Evidence` & `Door` check into `Verification`/`Blast Radius` within `worker.md`'s 40-line budget; require committing slices *before* calling `mattpocock/code-review`. |
| **6. Non-Overlapping Review & Ops Pillars** | `pstack` lacks dedicated security/a11y/DB-migration/observability skills and `typescript-best-practices` fails to auto-attach due to `disable-model-invocation: true`. | Chain **non-overlapping lenses** in `.cursor/rules/workflow.mdc` before `Opening a PR`: (a) `pstack` `/no-comments` + `/interrogate` (proof-only runtime bugs), (b) `mattpocock/code-review` (post-commit Standards + Spec), (c) `addyosmani/security-and-hardening`, `accessibility-engineering`, `deprecation-and-migration`, and `observability-and-instrumentation` on matching domains. Either remove `disable-model-invocation: true` on `typescript-best-practices` or list it explicitly in your `Feature` override rule. |
