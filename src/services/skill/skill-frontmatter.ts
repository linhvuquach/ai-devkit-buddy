import matter from "gray-matter";

const refuseCode = {
  parse(): never {
    throw new Error("JavaScript frontmatter is not allowed");
  },
};

/**
 * The only way to parse a SKILL.md. gray-matter evaluates `---js` blocks unless that engine is replaced,
 * and passing options also disables its cache, which would hide a repeated parse error.
 */
export function parseFrontmatter(content: string) {
  return matter(content, { engines: { javascript: refuseCode } });
}

const FRONTMATTER = /^(\uFEFF?---[ \t]*(\r?\n))([\s\S]*?\r?\n)?(?=---[ \t]*(?:\r?\n|$))/;
const KEY_LINE = /^(["']?)disable-model-invocation\1[ \t]*:[^\r\n]*/m;
const MANUAL_ONLY = "disable-model-invocation: true";

/** Marks a SKILL.md as user-invoked only, editing no other byte. */
export function markManualOnly(content: string): string {
  const match = FRONTMATTER.exec(content);
  if (!match) return `---\n${MANUAL_ONLY}\n---\n\n${content}`;
  const [head, opening, eol, body = ""] = match;
  const patched = KEY_LINE.test(body) ? body.replace(KEY_LINE, MANUAL_ONLY) : `${body}${MANUAL_ONLY}${eol}`;
  return `${opening}${patched}${content.slice(head.length)}`;
}
