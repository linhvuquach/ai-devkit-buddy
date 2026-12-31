import pc from "picocolors";
import { ui } from "../../util/terminal-ui";
import type { DoctorReport, Finding, FindingLevel, SupportReport } from "./doctor.types";

const LEVELS: Array<{ level: FindingLevel; style: (text: string) => string }> = [
  { level: "error", style: pc.red },
  { level: "warn", style: pc.yellow },
  { level: "info", style: pc.dim },
];

export function countLevel(findings: readonly Finding[], level: FindingLevel): number {
  return findings.filter((finding) => finding.level === level).length;
}

export function renderFindings(findings: readonly Finding[]): void {
  const problems = findings.filter((finding) => finding.level !== "info");
  if (!findings.length) {
    ui.success("No collisions found.");
    return;
  }
  for (const { level, style } of LEVELS) {
    for (const finding of findings.filter((item) => item.level === level)) {
      ui.info(`${style(level.padEnd(5))} ${pc.bold(finding.code)} ${finding.message}`);
    }
  }
  const errors = countLevel(findings, "error");
  const warnings = countLevel(findings, "warn");
  const line = `${errors} error(s), ${warnings} warning(s)`;
  if (problems.length) ui.text(line, { breakline: true });
  else ui.success(line);
}


export function renderSupport(support: SupportReport): void {
  ui.text(`pstack ${support.pstack.version} (${support.pstack.commit}) on ${support.harness}:`, { breakline: true });
  const list = (ids: string[]) => ids.join(", ");
  ui.table({
    headers: ["Playbook", "Level", "Missing", "Shim", "Optional missing"],
    rows: support.playbooks.map((p) => [p.playbook, p.level, list(p.missing), list(p.shims), list(p.optionalMissing)]),
    columnStyles: [pc.cyan, (text) => text, pc.red, pc.yellow, pc.dim],
  });
  const count = (level: string) => support.playbooks.filter((p) => p.level === level).length;
  ui.text(
    `${support.playbooks.length} playbook(s): ${count("full")} full, ${count("partial")} partial, ${count("unsupported")} unsupported`,
    { breakline: true }
  );
}

export function renderReport(report: DoctorReport): void {
  renderFindings(report.findings);
  if (report.support) renderSupport(report.support);
}

