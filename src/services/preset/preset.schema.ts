import { ValidationError } from "../../util/errors";
import { isValidSkillName, validateRegistryId, validateSkillName } from "../skill/skill-validation";

export interface PresetGroup {
  registry: string;
  names: string[];
  /** Install as copies with `disable-model-invocation: true`. */
  manualOnly?: boolean;
}

export interface Preset {
  name: string;
  description: string;
  skills: PresetGroup[];
}

const PRESET_KEYS = ["name", "description", "skills"];
const GROUP_KEYS = ["registry", "names", "manualOnly"];

function objectWithKeys(raw: unknown, allowed: string[], where: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ValidationError(`${where}: expected a JSON object.`);
  }
  const unknown = Object.keys(raw).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new ValidationError(`${where}: unknown field(s): ${unknown.join(", ")}.`);
  return raw as Record<string, unknown>;
}

function nonEmptyList(raw: unknown, where: string): unknown[] {
  if (!Array.isArray(raw) || !raw.length) throw new ValidationError(`${where}: expected a non-empty list.`);
  return raw;
}

/** `expectedName` is the file name, so `preset apply <name>` and the file always agree. */
export function parsePreset(raw: unknown, expectedName: string, where: string): Preset {
  const preset = objectWithKeys(raw, PRESET_KEYS, where);
  if (preset.name !== expectedName) {
    throw new ValidationError(`${where}: "name" must be "${expectedName}" to match the file name.`);
  }
  if (typeof preset.description !== "string" || !preset.description.trim()) {
    throw new ValidationError(`${where}: "description" must be a non-empty string.`);
  }

  // Skills share one folder per environment, so a name may appear only once across all registries.
  const seen = new Set<string>();
  const skills = nonEmptyList(preset.skills, `${where}: "skills"`).map((rawGroup, index): PresetGroup => {
    const at = `${where}: skills[${index}]`;
    const group = objectWithKeys(rawGroup, GROUP_KEYS, at);
    if (typeof group.registry !== "string") throw new ValidationError(`${at}: "registry" must be a string.`);
    validateRegistryId(group.registry);
    if (group.manualOnly !== undefined && typeof group.manualOnly !== "boolean") {
      throw new ValidationError(`${at}: "manualOnly" must be true or false.`);
    }
    const names = nonEmptyList(group.names, `${at}.names`).map((name) => {
      if (typeof name !== "string") throw new ValidationError(`${at}.names: every name must be a string.`);
      validateSkillName(name);
      if (seen.has(name)) throw new ValidationError(`${at}.names: "${name}" is listed more than once.`);
      seen.add(name);
      return name;
    });
    return { registry: group.registry, names, ...(group.manualOnly ? { manualOnly: true } : {}) };
  });

  return { name: expectedName, description: preset.description, skills };
}

export function isValidPresetName(name: string): boolean {
  return isValidSkillName(name);
}
