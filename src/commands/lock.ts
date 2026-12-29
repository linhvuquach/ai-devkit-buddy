import { LOCK_FILE } from "../constants";
import { lockProject } from "../services/lock/lock.service";
import { ui } from "../util/terminal-ui";

export async function lock(flags: { update?: boolean }, projectDir: string): Promise<void> {
  const report = await lockProject(projectDir, { update: flags.update });
  for (const action of ["added", "updated", "removed"] as const) {
    for (const { registry, name, commit } of report[action]) {
      ui.info(`${action.padEnd(9)} ${registry}/${name}${commit ? ` @ ${commit.slice(0, 12)}` : ""}`);
    }
  }
  const total = report.added.length + report.updated.length + report.kept.length;
  ui.info(`Wrote ${LOCK_FILE} (${total} skill${total === 1 ? "" : "s"}).`);
}
