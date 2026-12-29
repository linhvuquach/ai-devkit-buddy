import type { HarnessId, PlaybookSupport } from "../stack/types";

export type FindingLevel = "error" | "warn" | "info";

export interface Finding {
  level: FindingLevel;
  code: string;
  message: string;
  skills?: string[];
}

export interface ScannedSkill {
  name: string;
  description: string;
  modelInvocable: boolean;
  realPath: string;
  scope: "project" | "global";
  /** Environment folder it was found in, so claude and cursor copies are not compared with each other. */
  environment: string;
  /** Hash of SKILL.md without the disable-model-invocation line, to tell real differences from a manual-only copy. */
  contentHash: string;
}

export interface SupportReport {
  harness: HarnessId;
  pstack: { version: string; commit: string };
  playbooks: PlaybookSupport[];
}

export interface DoctorReport {
  findings: Finding[];
  support?: SupportReport;
}
