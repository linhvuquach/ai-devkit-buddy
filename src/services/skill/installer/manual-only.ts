import { ValidationError } from "../../../util/errors";

const KEY = "disable-model-invocation";
const LINE = `${KEY}: true`;

/**
 * Sets `disable-model-invocation: true` in a SKILL.md frontmatter by editing raw lines,
 * so the rest of the file (comments, quoting, line endings) is left untouched.
 */
export function patchManualOnly(text: string): string {
  const lines = text.split(/(?<=\n)/);
  const bom = lines[0]?.startsWith("\uFEFF") ? 1 : 0;
  const stripEol = (line: string) => line.replace(/\r?\n$/, "");
  if (!lines.length || stripEol(lines[0].slice(bom)).trimEnd() !== "---") {
    throw new ValidationError("SKILL.md has no frontmatter; cannot mark it manual-only.");
  }
  const close = lines.findIndex((line, i) => i > 0 && stripEol(line).trimEnd() === "---");
  if (close === -1) throw new ValidationError("SKILL.md frontmatter is not closed; cannot mark it manual-only.");

  const eol = lines[0].endsWith("\r\n") ? "\r\n" : "\n";
  const keyAt = lines.findIndex((line, i) => i > 0 && i < close && new RegExp(`^${KEY}\\s*:`).test(line));
  if (keyAt !== -1) {
    if (/^[^:]*:\s*true\s*(#.*)?$/.test(stripEol(lines[keyAt]))) return text;
    lines[keyAt] = `${LINE}${lines[keyAt].endsWith("\r\n") ? "\r\n" : lines[keyAt].endsWith("\n") ? "\n" : ""}`;
    return lines.join("");
  }
  // The line before the closing fence may lack a newline only if the file is malformed; guard anyway.
  if (!/\n$/.test(lines[close - 1])) lines[close - 1] += eol;
  lines.splice(close, 0, `${LINE}${eol}`);
  return lines.join("");
}
