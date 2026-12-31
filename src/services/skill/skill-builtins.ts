import { LEARNING_ROOT, TEMPLATES_ROOT } from "../../constants";
import type { DiscoveredSkill } from "../../types";
import { discoverRegistrySkills } from "./registry/registry-discovery";

/** Built-ins are whatever the bundled registry contains; there is no separate manifest. */
export function getBuiltinSkills(): Promise<DiscoveredSkill[]> {
  return discoverRegistrySkills(TEMPLATES_ROOT);
}

/** Optional personal-learning skills; never installed by `--built-in`. */
export function getLearningSkills(): Promise<DiscoveredSkill[]> {
  return discoverRegistrySkills(LEARNING_ROOT);
}
