import { execFile } from "child_process";
import fs from "fs-extra";
import path from "path";
import { promisify } from "util";
import { ValidationError } from "../../util/errors";
import { lstatOrNull } from "../../util/fs";
import type { GateCheck } from "./config";
import { CONSTRAINTS_FILE, GATE_FILE } from "./paths";
import { isCodeFile, isTestFile, matchLine, type LineRule } from "./rules";

export type FindingRule = LineRule | "deleted-test" | "gate-changed" | "no-checks";

export interface Finding {
  rule: FindingRule;
  file: string;
  line?: number;
  text?: string;
}

const DIFF_FLAGS = ["--relative", "--find-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--text"];

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", ["--literal-pathspecs", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  return stdout;
}

const succeeds = (cwd: string, ...args: string[]) =>
  git(cwd, ...args).then(
    () => true,
    () => false
  );

/** Turns --base into an object id, so nothing user supplied reaches later git calls. */
export async function resolveBase(projectDir: string, base: string): Promise<string> {
  if (!base || base.startsWith("-")) throw new ValidationError(`Invalid --base "${base}": expected a branch, tag or commit.`);
  if (!(await succeeds(projectDir, "rev-parse", "--is-inside-work-tree"))) {
    throw new ValidationError("gate needs a git repository to scan the diff. Run: git init");
  }
  try {
    const sha = (await git(projectDir, "rev-parse", "--verify", "--quiet", "--end-of-options", `${base}^{commit}`)).trim();
    // Without a common ancestor (or a HEAD) the commit itself is the base.
    return (await git(projectDir, "merge-base", sha, "HEAD").catch(() => sha)).trim();
  } catch {
    // A repository with no commit yet: compare against the empty tree.
    if (base === "HEAD") return (await git(projectDir, "hash-object", "-t", "tree", "/dev/null")).trim();
    throw new ValidationError(`Invalid --base "${base}": git does not know this commit.`);
  }
}

export const existsInBase = (projectDir: string, sha: string, file: string) =>
  succeeds(projectDir, "cat-file", "-e", `${sha}:./${file}`);

async function checksAt(read: () => Promise<string>): Promise<GateCheck[] | null> {
  try {
    const checks = JSON.parse(await read())?.checks;
    return Array.isArray(checks) ? checks : null;
  } catch {
    return null;
  }
}

const baseChecks = (projectDir: string, sha: string) =>
  checksAt(() => git(projectDir, "show", `${sha}:./${GATE_FILE}`));

/** Adding a check is fine; removing or rewriting one that `sha` has is not. */
async function dropsCheck(projectDir: string, sha: string, cached: boolean): Promise<boolean> {
  const before = await baseChecks(projectDir, sha);
  const now = await checksAt(() =>
    cached ? git(projectDir, "show", `:./${GATE_FILE}`) : fs.readFile(path.join(projectDir, GATE_FILE), "utf8")
  );
  if (!before || !now) return true;
  return before.some((old) => !now.some((c) => c?.name === old?.name && c?.command === old?.command));
}

/** Installed skills and dependencies can carry test files that are not the project's. */
const isProjectFile = (file: string) => !file.split("/").some((part) => part === "node_modules" || /^\.(cursor|claude|codex|agents|ai-devkit-buddy)$/.test(part));

/** With no checks, a project that has tests would pass without running any of them. */
async function noCheckFindings(projectDir: string): Promise<Finding[]> {
  const files = (await git(projectDir, "ls-files", "--cached", "--others", "--exclude-standard", "-z")).split("\0");
  for (const file of files.filter((f) => isProjectFile(f) && isCodeFile(f) && isTestFile(f))) {
    if (!(await lstatOrNull(path.join(projectDir, file)))) continue;
    return [{ rule: "no-checks", file: GATE_FILE, text: `${file} exists but no check runs it; add one to "checks"` }];
  }
  return [];
}

interface AddedLine {
  line: number;
  text: string;
}

/** Added lines of a patch, minus those that only moved or were re-indented. */
function addedLines(patch: string): AddedLine[] {
  const added: AddedLine[] = [];
  const removed = new Map<string, number>();
  let next = 0;
  let inHunk = false;
  for (const row of patch.split("\n")) {
    const hunk = /^@@ -\S+ \+(\d+)/.exec(row);
    if (hunk) {
      next = Number(hunk[1]);
      inHunk = true;
    } else if (row.startsWith("diff --git ")) inHunk = false;
    else if (inHunk && row.startsWith("+")) added.push({ line: next++, text: row.slice(1) });
    else if (inHunk && row.startsWith("-")) {
      const key = row.slice(1).trim();
      removed.set(key, (removed.get(key) ?? 0) + 1);
    }
  }
  return added.filter(({ text }) => {
    const count = removed.get(text.trim()) ?? 0;
    if (count) removed.set(text.trim(), count - 1);
    return !count;
  });
}

function lineFindings(file: string, lines: AddedLine[]): Finding[] {
  return lines.flatMap(({ line, text }) => matchLine(text, isTestFile(file)).map((rule) => ({ rule, file, line, text: text.trim() })));
}

/** Findings for one view of the diff: `cached` is what would be committed, otherwise the working tree. */
async function diffFindings(projectDir: string, sha: string, cached: boolean): Promise<Finding[]> {
  const view = cached ? ["--cached"] : [];
  const fields = (await git(projectDir, "diff", ...view, ...DIFF_FLAGS, "--name-status", "-z", sha, "--")).split("\0");
  const findings: Finding[] = [];
  for (let i = 0; i < fields.length - 1; ) {
    const status = fields[i++][0];
    const from = fields[i++];
    const to = status === "R" || status === "C" ? fields[i++] : from;

    if (status !== "A" && status !== "C" && from === CONSTRAINTS_FILE) findings.push({ rule: "gate-changed", file: from });
    if (status !== "A" && status !== "C" && from === GATE_FILE && (await dropsCheck(projectDir, sha, cached))) {
      findings.push({ rule: "gate-changed", file: from });
    }
    if (isTestFile(from) && (status === "D" || (status === "R" && !isTestFile(to)))) {
      findings.push({ rule: "deleted-test", file: from });
    }
    if (status !== "D" && isCodeFile(to)) {
      const paths = from === to ? [to] : [from, to];
      const patch = await git(projectDir, "diff", ...view, ...DIFF_FLAGS, "--unified=0", sha, "--", ...paths);
      findings.push(...lineFindings(to, addedLines(patch)));
    }
  }
  return findings;
}

async function untrackedFindings(projectDir: string): Promise<Finding[]> {
  const files = (await git(projectDir, "ls-files", "--others", "--exclude-standard", "-z")).split("\0");
  const findings: Finding[] = [];
  for (const file of files.filter(isCodeFile)) {
    const full = path.join(projectDir, file);
    if (!(await lstatOrNull(full))?.isFile()) continue;
    const lines = (await fs.readFile(full, "utf8")).split("\n");
    findings.push(...lineFindings(file, lines.map((text, i) => ({ line: i + 1, text: text.replace(/\r$/, "") }))));
  }
  return findings;
}

const RUN_SCRIPT = /(?<![\w-])(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?([\w:.-]+)/g;

async function scriptsAt(read: () => Promise<string>): Promise<Record<string, string>> {
  try {
    return JSON.parse(await read())?.scripts ?? {};
  } catch {
    return {};
  }
}

/** package.json scripts that the checks run (directly or through each other) and that no longer read as in `sha`. */
async function scriptFindings(projectDir: string, sha: string, commands: string[]): Promise<Finding[]> {
  const before = await scriptsAt(() => git(projectDir, "show", `${sha}:./package.json`));
  const now = await scriptsAt(() => fs.readFile(path.join(projectDir, "package.json"), "utf8"));
  const staged = await scriptsAt(() => git(projectDir, "show", ":./package.json"));

  const used = new Set<string>();
  const follow = (command: string) => {
    for (const [, name] of command.matchAll(RUN_SCRIPT)) {
      if (used.has(name) || !Object.prototype.hasOwnProperty.call(before, name)) continue;
      used.add(name);
      follow(before[name]);
    }
  };
  commands.forEach(follow);

  return [...used]
    .filter((name) => before[name] !== now[name] || before[name] !== staged[name])
    .map((name) => ({ rule: "gate-changed", file: "package.json", text: `script "${name}" changed` }));
}

/** Weakening between `sha` and the current staged, unstaged and untracked state, limited to projectDir. */
export async function scanDiff(projectDir: string, sha: string, commands: string[] = []): Promise<Finding[]> {
  // Only what already ran at `sha` is protected: a new check may replace npm's placeholder script.
  const protectedCommands = (await baseChecks(projectDir, sha))?.map((c) => String(c?.command)) ?? commands;
  const all = [
    ...(await diffFindings(projectDir, sha, false)),
    ...(await diffFindings(projectDir, sha, true)),
    ...(await untrackedFindings(projectDir)),
    ...(await scriptFindings(projectDir, sha, protectedCommands)),
    ...(commands.length ? [] : await noCheckFindings(projectDir)),
  ];
  const unique = new Map(all.map((f) => [[f.rule, f.file, f.text].join("\0"), f]));
  return [...unique.values()];
}
