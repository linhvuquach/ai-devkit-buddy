import fs from "fs-extra";
import path from "path";
import { STACK_TEMPLATES_DIR } from "../../constants";
import type { EnvironmentCode } from "../../types";
import { getSkillPath } from "../../util/env";
import { errorMessage, ValidationError } from "../../util/errors";
import { isInside, lstatOrNull } from "../../util/fs";
import { CONSTRAINTS_FILE, GATE_FILE } from "../gate/paths";
import {
  HARNESS_ENVIRONMENT,
  STACK_BLOCK_END,
  STACK_BLOCK_START,
  STACK_POLICY_SKILL,
  STACK_PROJECT_DIR,
  STACK_RULE_FILE_CLAUDE,
  STACK_RULE_FILE_CURSOR,
  type HarnessId,
} from "./types";

export type StackAction = "created" | "updated" | "unchanged";
export type StackItemKind = "adapter" | "rule" | "skill" | "capabilities" | "constraints" | "gate";

export interface StackItem {
  /** "all" for files shared by every harness. */
  harness: HarnessId | "all";
  kind: StackItemKind;
  /** Project-relative path. */
  path: string;
  action: StackAction;
}

export interface StackInitOptions {
  projectDir: string;
  harnesses: HarnessId[];
  dryRun?: boolean;
  /** Defaults to STACK_TEMPLATES_DIR. */
  templatesDir?: string;
  /** Also write CONSTRAINTS.md and the gate config, never over existing ones. */
  gates?: boolean;
}

export interface StackInitReport {
  dryRun: boolean;
  items: StackItem[];
}

const CURSOR_RULE_DESCRIPTION = "Stack policy: how skill sets, playbooks and agents coexist in this project";

export function harnessForEnvironment(code: EnvironmentCode): HarnessId | undefined {
  return (Object.keys(HARNESS_ENVIRONMENT) as HarnessId[]).find((id) => HARNESS_ENVIRONMENT[id] === code);
}

export function buildRuleText(ruleBody: string, harness: HarnessId): string {
  return `${ruleBody.trim()}\n\nHarness adapter: read ${STACK_PROJECT_DIR}/adapters/${harness}.md`;
}

function rel(projectDir: string, file: string): string {
  return path.relative(projectDir, file).split(path.sep).join("/");
}

/**
 * Resolves symlinks in `file` and refuses a result outside the project.
 * With followFinal a symlinked file is resolved too, so we edit the file it points to
 * (CLAUDE.md -> AGENTS.md) instead of replacing it. Without it the last name is kept,
 * so a symlinked folder is replaced by a real copy and its target is never touched.
 */
export async function resolveWithin(projectDir: string, file: string, followFinal: boolean): Promise<string> {
  const root = await fs.realpath(projectDir);
  const missing: string[] = followFinal ? [] : [path.basename(file)];
  let current = followFinal ? file : path.dirname(file);
  while (!(await lstatOrNull(current))) {
    missing.unshift(path.basename(current));
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  let real: string;
  try {
    real = await fs.realpath(current);
  } catch {
    throw new ValidationError(`Cannot write ${rel(projectDir, file)}: it is a broken symlink.`);
  }
  const resolved = path.join(real, ...missing);
  if (resolved !== root && !isInside(root, resolved)) {
    throw new ValidationError(`Refusing to write ${rel(projectDir, file)}: it resolves outside the project (${resolved}).`);
  }
  return resolved;
}

async function readOrNull(projectDir: string, file: string): Promise<string | null> {
  const real = await resolveWithin(projectDir, file, true);
  const stat = await lstatOrNull(real);
  if (!stat || !stat.isFile()) return null;
  return fs.readFile(real, "utf8");
}

async function writeFileIfChanged(
  projectDir: string,
  file: string,
  content: string,
  dryRun: boolean
): Promise<StackAction> {
  const current = await readOrNull(projectDir, file);
  if (current === content) return "unchanged";
  if (!dryRun) await fs.outputFile(await resolveWithin(projectDir, file, true), content);
  return current === null ? "created" : "updated";
}

/** Inserts or replaces the managed block, leaving everything else byte for byte. */
export function applyManagedBlock(existing: string | null, ruleText: string): string {
  const eol = existing?.includes("\r\n") ? "\r\n" : "\n";
  const block = [STACK_BLOCK_START, ruleText.replace(/\r\n/g, "\n"), STACK_BLOCK_END].join("\n").replace(/\n/g, eol);
  if (existing === null || existing === "") return `${block}${eol}`;
  const start = existing.indexOf(STACK_BLOCK_START);
  if (start !== -1) {
    const endMarker = existing.indexOf(STACK_BLOCK_END, start);
    if (endMarker === -1) {
      throw new ValidationError(
        `${STACK_RULE_FILE_CLAUDE} has a stack start marker but no end marker. Remove the marker or restore the end marker, then run stack init again.`
      );
    }
    return existing.slice(0, start) + block + existing.slice(endMarker + STACK_BLOCK_END.length);
  }
  const separator = existing.endsWith(`${eol}${eol}`) ? "" : existing.endsWith("\n") ? eol : `${eol}${eol}`;
  return `${existing}${separator}${block}${eol}`;
}

export function buildCursorRule(ruleText: string): string {
  return `---\ndescription: ${CURSOR_RULE_DESCRIPTION}\nalwaysApply: true\n---\n\n${ruleText}\n`;
}

async function listFiles(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out.sort();
}

async function dirsEqual(source: string, target: string): Promise<boolean> {
  const stat = await lstatOrNull(target);
  if (!stat || !stat.isDirectory()) return false;
  const [a, b] = await Promise.all([listFiles(source), listFiles(target)]);
  if (a.join("\n") !== b.join("\n")) return false;
  for (const file of a) {
    const [x, y] = await Promise.all([fs.readFile(path.join(source, file)), fs.readFile(path.join(target, file))]);
    if (!x.equals(y)) return false;
  }
  return true;
}

async function copyDirIfChanged(
  projectDir: string,
  source: string,
  declaredTarget: string,
  dryRun: boolean
): Promise<StackAction> {
  const target = await resolveWithin(projectDir, declaredTarget, false);
  if (await dirsEqual(source, target)) return "unchanged";
  const existed = (await lstatOrNull(target)) !== null;
  if (!dryRun) {
    await fs.remove(target);
    await fs.copy(source, target, { dereference: true });
  }
  return existed ? "updated" : "created";
}

/** Writes a file the user owns from then on: an existing entry of any kind is left alone. */
async function createIfMissing(projectDir: string, file: string, content: string, dryRun: boolean): Promise<StackAction> {
  const target = await resolveWithin(projectDir, file, false);
  if (await lstatOrNull(target)) return "unchanged";
  if (!dryRun) await fs.outputFile(target, content, { flag: "wx" });
  return "created";
}

const GATE_SCRIPTS = ["typecheck", "lint", "test"];

/** gate.json prefilled from the package.json scripts that exist. */
async function buildGateConfig(projectDir: string): Promise<string> {
  const raw = await readOrNull(projectDir, path.join(projectDir, "package.json"));
  let scripts: Record<string, unknown> = {};
  try {
    scripts = (raw === null ? {} : JSON.parse(raw).scripts) ?? {};
  } catch (error) {
    throw new ValidationError(`Cannot read package.json: ${errorMessage(error)}`);
  }
  const checks = GATE_SCRIPTS.filter((name) => {
    const script = scripts[name];
    // npm's placeholder test script always fails.
    return typeof script === "string" && !script.includes("no test specified");
  }).map((name) => ({ name, command: `npm run ${name}` }));
  return `${JSON.stringify({ checks }, null, 2)}\n`;
}

const ENV_OF = (harness: HarnessId): EnvironmentCode => HARNESS_ENVIRONMENT[harness];

export async function stackInitProject(options: StackInitOptions): Promise<StackInitReport> {
  const { projectDir, harnesses } = options;
  const dryRun = options.dryRun ?? false;
  const templates = options.templatesDir ?? STACK_TEMPLATES_DIR;
  const ruleBody = await fs.readFile(path.join(templates, "rule.md"), "utf8");
  const policyDir = path.join(templates, "policy");
  const items: StackItem[] = [];
  // Read up front so a bad package.json fails before anything is written.
  const gateFiles: [StackItemKind, string, string][] = options.gates
    ? [
        ["constraints", CONSTRAINTS_FILE, await fs.readFile(path.join(templates, CONSTRAINTS_FILE), "utf8")],
        ["gate", GATE_FILE, await buildGateConfig(projectDir)],
      ]
    : [];

  const capabilitiesTarget = path.join(projectDir, STACK_PROJECT_DIR, "capabilities.json");
  const capabilities = await fs.readFile(path.join(templates, "capabilities.json"), "utf8");
  items.push({
    harness: "all",
    kind: "capabilities",
    path: rel(projectDir, capabilitiesTarget),
    action: await writeFileIfChanged(projectDir, capabilitiesTarget, capabilities, dryRun),
  });

  for (const harness of harnesses) {
    const record = (kind: StackItemKind, file: string, action: StackAction) =>
      items.push({ harness, kind, path: rel(projectDir, file), action });

    const adapterTarget = path.join(projectDir, STACK_PROJECT_DIR, "adapters", `${harness}.md`);
    const adapter = await fs.readFile(path.join(templates, "adapters", `${harness}.md`), "utf8");
    record("adapter", adapterTarget, await writeFileIfChanged(projectDir, adapterTarget, adapter, dryRun));

    const ruleText = buildRuleText(ruleBody, harness);
    if (harness === "claude-code") {
      const target = path.join(projectDir, STACK_RULE_FILE_CLAUDE);
      const next = applyManagedBlock(await readOrNull(projectDir, target), ruleText);
      record("rule", target, await writeFileIfChanged(projectDir, target, next, dryRun));
    } else {
      const target = path.join(projectDir, STACK_RULE_FILE_CURSOR);
      record("rule", target, await writeFileIfChanged(projectDir, target, buildCursorRule(ruleText), dryRun));
    }

    const skillTarget = path.join(getSkillPath(ENV_OF(harness), projectDir), STACK_POLICY_SKILL);
    record("skill", skillTarget, await copyDirIfChanged(projectDir, policyDir, skillTarget, dryRun));
  }
  for (const [kind, file, content] of gateFiles) {
    const action = await createIfMissing(projectDir, path.join(projectDir, file), content, dryRun);
    items.push({ harness: "all", kind, path: file, action });
  }
  return { dryRun, items };
}
