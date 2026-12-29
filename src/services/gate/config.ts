import fs from "fs-extra";
import path from "path";
import { CLI_NAME } from "../../constants";
import { ConfigNotFoundError, errorMessage, ValidationError } from "../../util/errors";
import { lstatOrNull } from "../../util/fs";
import { resolveWithin } from "../stack/stack.service";
import { GATE_FILE } from "./paths";

export interface GateCheck {
  name: string;
  command: string;
}

export interface GateConfig {
  checks: GateCheck[];
}

const HOW_TO_CREATE = `Create it with \`${CLI_NAME} stack init --gates\`, or write it yourself: {"checks":[{"name":"test","command":"npm run test"}]}`;

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

export async function loadGateConfig(projectDir: string): Promise<GateConfig> {
  const file = await resolveWithin(projectDir, path.join(projectDir, GATE_FILE), true);
  if (!(await lstatOrNull(file))) throw new ConfigNotFoundError(`No ${GATE_FILE} found. ${HOW_TO_CREATE}`);
  let data: unknown;
  try {
    data = JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    throw new ValidationError(`Cannot read ${GATE_FILE}: ${errorMessage(error)}`);
  }
  const checks = (data as { checks?: unknown } | null)?.checks;
  if (!Array.isArray(checks) || !checks.every((c) => isText(c?.name) && isText(c?.command))) {
    throw new ValidationError(`${GATE_FILE} must be {"checks":[{"name":"...","command":"..."}]} with non-empty strings.`);
  }
  return { checks: checks.map(({ name, command }) => ({ name, command })) };
}
