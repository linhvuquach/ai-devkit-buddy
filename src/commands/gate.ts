import { loadGateConfig } from "../services/gate/config";
import { GATE_FILE } from "../services/gate/paths";
import { runCheck, type CheckResult } from "../services/gate/run";
import { existsInBase, resolveBase, scanDiff } from "../services/gate/scan";
import { ui } from "../util/terminal-ui";

export interface GateFlags {
  base?: string;
  json?: boolean;
}

export async function gate(flags: GateFlags, projectDir: string): Promise<void> {
  const base = flags.base ?? "HEAD";
  const json = flags.json ?? false;
  // Load and validate everything before any configured command runs.
  const config = await loadGateConfig(projectDir);
  const sha = await resolveBase(projectDir, base);

  if (!config.checks.length) ui.warn(`${GATE_FILE} lists no checks: only the diff is scanned.`);
  if (!(await existsInBase(projectDir, sha, GATE_FILE))) {
    ui.warn(`${GATE_FILE} is not in ${base}: commit it so that changes to it can be detected.`);
  }

  const checks: CheckResult[] = [];
  for (const check of config.checks) {
    const banner = `[${check.name}] $ ${check.command}`;
    if (json) console.error(banner);
    else ui.heading(banner);
    checks.push(await runCheck(check, projectDir, json));
  }
  // Scanned after the checks, so edits made by a command (lint --fix) are seen too.
  const findings = await scanDiff(
    projectDir,
    sha,
    config.checks.map((c) => c.command)
  );

  const failed = checks.filter((c) => !c.ok);
  const ok = !failed.length && !findings.length;
  if (!ok) process.exitCode = 1;

  if (json) {
    console.log(JSON.stringify({ ok, base, checks, findings }, null, 2));
    return;
  }
  for (const c of failed) ui.error(`Check failed: ${c.name} (exit ${c.exitCode ?? "none"})`);
  for (const f of findings) {
    ui.error(`${f.rule}: ${f.file}${f.line ? `:${f.line}` : ""}${f.text ? `  ${f.text}` : ""}`);
  }
  if (ok && !checks.length) ui.warn(`Gate passed with no checks: nothing was built or tested.`);
  else if (ok) ui.success(`Gate passed: ${checks.length} check(s), no weakening against ${base}.`);
  else ui.error(`Gate failed: ${failed.length} check(s), ${findings.length} finding(s).`);
}
