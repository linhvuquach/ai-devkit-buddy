import pc from "picocolors";
import { diagnose } from "../services/doctor/doctor.service";
import { ui } from "../util/terminal-ui";

export async function doctor(projectDir: string): Promise<void> {
  const { checked, findings } = await diagnose(projectDir);
  for (const { level, message } of findings) {
    ui.info(level === "error" ? `${pc.red("error  ")} ${message}` : `${pc.yellow("warning")} ${message}`);
  }
  const errors = findings.filter((finding) => finding.level === "error").length;
  ui.info(`Checked ${checked} skill(s): ${errors} error(s), ${findings.length - errors} warning(s).`);
  if (errors) process.exitCode = 1;
}
