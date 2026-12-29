import { countLevel, renderReport } from "../services/doctor/doctor.render";
import { runDoctor } from "../services/doctor/doctor.service";

export interface DoctorFlags {
  harness?: string;
  json?: boolean;
  global?: boolean;
}

export async function doctor(flags: DoctorFlags, projectDir: string): Promise<void> {
  const report = await runDoctor(projectDir, { harness: flags.harness, global: flags.global });
  if (flags.json) console.log(JSON.stringify(report, null, 2));
  else renderReport(report);
  if (countLevel(report.findings, "error") > 0) process.exitCode = 1;
}
