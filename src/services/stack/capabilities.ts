import fs from "fs-extra";
import { CAPABILITIES_FILE } from "../../constants";
import { ValidationError } from "../../util/errors";
import {
  HARNESS_IDS,
  type CapabilityMap,
  type HarnessId,
  type HarnessProvision,
  type PlaybookSupport,
  type Provision,
  type ProvisionSource,
} from "./types";

const PROVISIONS: readonly Provision[] = ["native", "mapped", "shim", "none"];
const SOURCES: readonly ProvisionSource[] = ["pstack-docs", "inferred", "tested"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idList(value: unknown, known: ReadonlySet<string>, where: string): string[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string")) {
    throw new ValidationError(`${where} must be a list of capability ids.`);
  }
  for (const id of value as string[]) {
    if (!known.has(id)) throw new ValidationError(`${where} names unknown capability "${id}".`);
  }
  return value as string[];
}

/** Validates raw JSON against the capability map contract and returns it typed. */
export function parseCapabilityMap(raw: unknown, where = "capability map"): CapabilityMap {
  if (!isRecord(raw)) throw new ValidationError(`${where}: expected a JSON object.`);
  if (raw.schemaVersion !== 1) throw new ValidationError(`${where}: schemaVersion must be 1.`);
  const pstack = raw.pstack;
  if (!isRecord(pstack) || typeof pstack.version !== "string" || typeof pstack.commit !== "string") {
    throw new ValidationError(`${where}: "pstack" needs string "version" and "commit".`);
  }
  const capabilities = raw.capabilities;
  if (!isRecord(capabilities) || !Object.keys(capabilities).length) {
    throw new ValidationError(`${where}: "capabilities" must map ids to descriptions.`);
  }
  if (Object.values(capabilities).some((text) => typeof text !== "string")) {
    throw new ValidationError(`${where}: every capability description must be a string.`);
  }
  const known = new Set(Object.keys(capabilities));

  const harnesses = raw.harnesses;
  if (!isRecord(harnesses)) throw new ValidationError(`${where}: "harnesses" must be an object.`);
  const parsedHarnesses = {} as Record<HarnessId, Record<string, HarnessProvision>>;
  for (const harness of HARNESS_IDS) {
    const table = harnesses[harness];
    if (!isRecord(table)) throw new ValidationError(`${where}: missing harness "${harness}".`);
    const out: Record<string, HarnessProvision> = {};
    for (const id of known) {
      const entry = table[id];
      if (!isRecord(entry)) throw new ValidationError(`${where}: harness "${harness}" has no entry for "${id}".`);
      if (!PROVISIONS.includes(entry.level as Provision)) {
        throw new ValidationError(`${where}: ${harness}.${id}.level must be one of ${PROVISIONS.join(", ")}.`);
      }
      if (!SOURCES.includes(entry.source as ProvisionSource)) {
        throw new ValidationError(`${where}: ${harness}.${id}.source must be one of ${SOURCES.join(", ")}.`);
      }
      if (entry.note !== undefined && typeof entry.note !== "string") {
        throw new ValidationError(`${where}: ${harness}.${id}.note must be a string.`);
      }
      out[id] = entry as unknown as HarnessProvision;
    }
    for (const id of Object.keys(table)) {
      if (!known.has(id)) throw new ValidationError(`${where}: harness "${harness}" names unknown capability "${id}".`);
    }
    parsedHarnesses[harness] = out;
  }

  const playbooks = raw.playbooks;
  if (!isRecord(playbooks) || !Object.keys(playbooks).length) {
    throw new ValidationError(`${where}: "playbooks" must be a non-empty object.`);
  }
  const parsedPlaybooks: CapabilityMap["playbooks"] = {};
  for (const [name, needs] of Object.entries(playbooks)) {
    if (!isRecord(needs)) throw new ValidationError(`${where}: playbook "${name}" must be an object.`);
    const requires = idList(needs.requires, known, `${where}: ${name}.requires`);
    const optional = needs.optional === undefined ? [] : idList(needs.optional, known, `${where}: ${name}.optional`);
    const overlap = requires.filter((id) => optional.includes(id));
    if (overlap.length) throw new ValidationError(`${where}: ${name} lists ${overlap.join(", ")} as required and optional.`);
    parsedPlaybooks[name] = { requires, ...(optional.length ? { optional } : {}) };
  }

  return {
    schemaVersion: 1,
    pstack: { version: pstack.version, commit: pstack.commit },
    capabilities: capabilities as Record<string, string>,
    harnesses: parsedHarnesses,
    playbooks: parsedPlaybooks,
  };
}

export async function loadCapabilityMap(file: string = CAPABILITIES_FILE): Promise<CapabilityMap> {
  let raw: unknown;
  try {
    raw = await fs.readJson(file);
  } catch (error) {
    throw new ValidationError(`${file} could not be read as JSON: ${(error as Error).message}`);
  }
  return parseCapabilityMap(raw, file);
}

/**
 * Support per playbook for one harness.
 * unsupported: a required capability is "none". partial: a required one needs a shim, or an optional one is missing.
 * full: everything required is native or mapped and nothing optional is lacking.
 */
export function evaluateSupport(map: CapabilityMap, harness: HarnessId): PlaybookSupport[] {
  const provided = map.harnesses[harness];
  return Object.entries(map.playbooks)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([playbook, needs]) => {
      const missing = needs.requires.filter((id) => provided[id].level === "none");
      const shims = needs.requires.filter((id) => provided[id].level === "shim");
      const optionalMissing = (needs.optional ?? []).filter(
        (id) => provided[id].level === "none" || provided[id].level === "shim"
      );
      const level = missing.length ? "unsupported" : shims.length || optionalMissing.length ? "partial" : "full";
      return { playbook, level, missing, shims, optionalMissing };
    });
}
