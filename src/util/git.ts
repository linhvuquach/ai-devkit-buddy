import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

async function git(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout.trim();
}

export async function sparseClone(url: string, dir: string, sparsePath: string): Promise<void> {
  await git(["clone", "--depth", "1", "--filter=blob:none", "--sparse", url, dir]);
  await git(["-C", dir, "sparse-checkout", "set", sparsePath]);
}

export async function pullShallow(dir: string): Promise<void> {
  await git(["-C", dir, "fetch", "--depth", "1", "origin", "HEAD"]);
  await git(["-C", dir, "reset", "--hard", "FETCH_HEAD"]);
}

export function isCommitHash(value: string): boolean {
  return /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
}

/** The commit the remote's HEAD points at, without touching any checkout. */
export async function remoteHead(url: string): Promise<string> {
  const [commit = ""] = (await git(["ls-remote", "--", url, "HEAD"])).split(/\s/);
  if (!isCommitHash(commit)) throw new Error(`Cannot resolve HEAD of ${url}.`);
  return commit;
}

/** Sparse checkout of exactly `commit` into the new directory `dir`. */
export async function cloneAtCommit(url: string, dir: string, commit: string, sparsePath: string): Promise<void> {
  if (!isCommitHash(commit)) throw new Error(`Invalid commit hash: ${commit}`);
  await git(["init", "-q", ...(commit.length === 64 ? ["--object-format=sha256"] : []), dir]);
  // Keep checked-out bytes identical on every platform, so content hashes agree.
  await git(["-C", dir, "config", "core.autocrlf", "false"]);
  await git(["-C", dir, "config", "core.eol", "lf"]);
  await git(["-C", dir, "remote", "add", "--", "origin", url]);
  await git(["-C", dir, "sparse-checkout", "set", sparsePath]);
  try {
    await git(["-C", dir, "fetch", "-q", "--depth", "1", "origin", commit]);
  } catch {
    // Some servers refuse fetching by hash; take the whole history instead.
    await git(["-C", dir, "fetch", "-q", "--tags", "origin"]);
  }
  await git(["-C", dir, "checkout", "-q", "--detach", commit]);
}

export function headOf(dir: string): Promise<string> {
  return git(["-C", dir, "rev-parse", "HEAD"]);
}
