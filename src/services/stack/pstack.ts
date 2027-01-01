import fs from "fs-extra";
import os from "os";
import path from "path";

function claudeHome(): string {
  return process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude");
}

async function readObject(file: string): Promise<Record<string, unknown>> {
  const value = await fs.readJson(file).catch(() => null);
  return value && typeof value === "object" ? value : {};
}

const realPath = (file: string) => fs.realpath(file).catch(() => path.resolve(file));

/** An install made for another project is not loaded here, whatever the settings say. */
async function appliesTo(projectDir: string, records: unknown): Promise<boolean> {
  const here = await realPath(projectDir);
  for (const record of Array.isArray(records) ? records : []) {
    if (record?.scope === "user" || record?.scope === "managed") return true;
    if (typeof record?.projectPath === "string" && (await realPath(record.projectPath)) === here) return true;
  }
  return false;
}

/** True when Claude Code has pstack installed and turned on for this project. */
export async function isPstackEnabledForClaude(projectDir: string): Promise<boolean> {
  const installed = await readObject(path.join(claudeHome(), "plugins", "installed_plugins.json"));
  const plugins = (installed.plugins ?? {}) as Record<string, unknown>;
  // Later files override earlier ones, as Claude Code applies them.
  const enabled: Record<string, unknown> = {};
  for (const file of [
    path.join(claudeHome(), "settings.json"),
    path.join(projectDir, ".claude", "settings.json"),
    path.join(projectDir, ".claude", "settings.local.json"),
  ]) {
    Object.assign(enabled, (await readObject(file)).enabledPlugins ?? {});
  }
  for (const [id, records] of Object.entries(plugins)) {
    if (id.startsWith("pstack@") && enabled[id] === true && (await appliesTo(projectDir, records))) return true;
  }
  return false;
}
