import fs from "fs-extra";
import path from "path";
import type { EnvironmentCode } from "../../types";
import { lstatOrNull } from "../../util/fs";

export const AI_DEVKIT_CONFIG_FILE = ".ai-devkit.json";
export const AI_DEVKIT_REGISTRY = "codeaholicguy/ai-devkit";

export type AiDevkitConfigAction = "created" | "updated" | "unchanged" | "unreadable";

/**
 * `ai-devkit` lists skills only for the environments in its own config. Without it, lifecycle
 * skills conclude nothing is installed and offer to install everything.
 */
export async function ensureAiDevkitEnvironments(
  projectDir: string,
  environments: readonly EnvironmentCode[]
): Promise<AiDevkitConfigAction> {
  const file = path.join(projectDir, AI_DEVKIT_CONFIG_FILE);
  const stat = await lstatOrNull(file);
  if (!stat) {
    await fs.writeJson(file, { environments, phases: [] }, { spaces: 2 });
    return "created";
  }
  const config = stat.isFile() ? await fs.readJson(file).catch(() => null) : null;
  if (!config || typeof config !== "object" || Array.isArray(config)) return "unreadable";
  const current: unknown = config.environments ?? [];
  if (!Array.isArray(current)) return "unreadable";
  const missing = environments.filter((code) => !current.includes(code));
  if (!missing.length) return "unchanged";
  await fs.writeJson(file, { ...config, environments: [...current, ...missing] }, { spaces: 2 });
  return "updated";
}
