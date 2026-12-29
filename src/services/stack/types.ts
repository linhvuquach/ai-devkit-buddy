import type { EnvironmentCode } from "../../types";

/** Harnesses the stack layer knows about. Codex is deliberately out of scope for now. */
export type HarnessId = "claude-code" | "cursor";

export const HARNESS_IDS: readonly HarnessId[] = ["claude-code", "cursor"];

export const HARNESS_ENVIRONMENT: Record<HarnessId, EnvironmentCode> = {
  "claude-code": "claude",
  cursor: "cursor",
};

/**
 * How a harness provides a capability a playbook needs.
 * - native: the harness has it as pstack expects.
 * - mapped: a different tool does the job and a documented mapping exists.
 * - shim: needs a substitute that buddy does not ship yet. Counts as partial support.
 * - none: not available. A playbook that requires it is unsupported.
 */
export type Provision = "native" | "mapped" | "shim" | "none";

/** Where a provision claim comes from. Only "tested" means it was observed by running it. */
export type ProvisionSource = "pstack-docs" | "inferred" | "tested";

export interface HarnessProvision {
  level: Provision;
  source: ProvisionSource;
  note?: string;
}

export interface PlaybookNeeds {
  /** Capability ids the playbook cannot do without. */
  requires: string[];
  /** Capability ids that improve the run; a missing one is skipped with one line. */
  optional?: string[];
}

export interface CapabilityMap {
  schemaVersion: 1;
  pstack: { version: string; commit: string };
  /** Capability id -> one-line description. The only place ids are declared. */
  capabilities: Record<string, string>;
  harnesses: Record<HarnessId, Record<string, HarnessProvision>>;
  /** Playbook file name without `.md`, for example `bug-fix`. */
  playbooks: Record<string, PlaybookNeeds>;
}

export type SupportLevel = "full" | "partial" | "unsupported";

export interface PlaybookSupport {
  playbook: string;
  level: SupportLevel;
  /** Required capabilities the harness lacks (level none). */
  missing: string[];
  /** Required capabilities that need a shim buddy does not ship yet. */
  shims: string[];
  /** Optional capabilities the harness lacks. */
  optionalMissing: string[];
}

/** Project-relative folder `stack init` writes into. */
export const STACK_PROJECT_DIR = ".ai-devkit-buddy/stack";

/** Markers around the block `stack init` manages inside CLAUDE.md. */
export const STACK_BLOCK_START = "<!-- ai-devkit-buddy:stack:start -->";
export const STACK_BLOCK_END = "<!-- ai-devkit-buddy:stack:end -->";

/** Project-relative files `stack init` writes the always-on rule into. */
export const STACK_RULE_FILE_CLAUDE = "CLAUDE.md";
export const STACK_RULE_FILE_CURSOR = ".cursor/rules/stack-policy.mdc";

/** Name of the on-demand policy skill `stack init` installs. */
export const STACK_POLICY_SKILL = "stack-policy";
