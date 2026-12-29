import { spawn } from "child_process";
import type { GateCheck } from "./config";

export interface CheckResult extends GateCheck {
  /** null when the command was killed or could not start. */
  exitCode: number | null;
  ok: boolean;
}

/**
 * Runs one configured command through the shell. stdin is closed and CI is set so
 * test runners do not wait in watch mode. With `quietStdout` the child writes to
 * stderr, keeping our stdout clean for --json.
 */
export function runCheck(check: GateCheck, cwd: string, quietStdout: boolean): Promise<CheckResult> {
  return new Promise((resolve) => {
    const child = spawn(check.command, {
      cwd,
      shell: true,
      stdio: ["ignore", quietStdout ? 2 : "inherit", "inherit"],
      env: { ...process.env, CI: process.env.CI ?? "true" },
    });
    const done = (exitCode: number | null) => resolve({ ...check, exitCode, ok: exitCode === 0 });
    child.on("error", () => done(null));
    child.on("close", done);
  });
}
