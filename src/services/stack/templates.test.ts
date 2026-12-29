import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "templates", "stack");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const nonEmpty = (text: string) => text.split("\n").filter((line) => line.trim() !== "").length;
const adapters = ["adapters/claude-code.md", "adapters/cursor.md"];

describe("stack templates", () => {
  it("keeps rule.md short and without frontmatter", () => {
    const rule = read("rule.md");
    expect(nonEmpty(rule)).toBeLessThanOrEqual(25);
    expect(rule.startsWith("---")).toBe(false);
    expect(rule).toContain("figure-it-out");
    expect(rule).toContain("stack-policy");
  });

  it("defines the stack-policy skill", () => {
    const text = read("policy/SKILL.md");
    const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
    expect(match).not.toBeNull();
    const front = match![1];
    expect(front).toMatch(/^name:\s*stack-policy\s*$/m);
    const description = /^description:\s*(.+)$/m.exec(front);
    expect(description?.[1]).toContain("Use when");
    expect(text.split("\n").length).toBeLessThan(120);
  });

  it.each(adapters)("keeps %s short and mentions figure-it-out", (rel) => {
    const text = read(rel);
    expect(text.split("\n").length).toBeLessThanOrEqual(40);
    expect(text).toContain("figure-it-out");
  });

  it("mentions every capability id in both adapters", () => {
    const file = join(root, "capabilities.json");
    if (!existsSync(file)) return;
    const ids = Object.keys(JSON.parse(readFileSync(file, "utf8")).capabilities);
    for (const rel of adapters) {
      const text = read(rel);
      for (const id of ids) expect(text, `${rel} lacks ${id}`).toContain(id);
    }
  });
});

describe("claude-code adapter capability lists", () => {
  it("match the levels in capabilities.json", () => {
    const map = JSON.parse(read("capabilities.json")) as {
      harnesses: Record<string, Record<string, { level: string }>>;
    };
    const adapter = read("adapters/claude-code.md");
    for (const [label, level] of [["Mapped", "mapped"], ["Shim", "shim"], ["None", "none"]] as const) {
      const line = adapter.split("\n").find((text) => text.startsWith(`- ${label}:`)) ?? "";
      const listed = [...line.matchAll(/`([a-z-]+)`/g)].map((match) => match[1]).sort();
      const actual = Object.entries(map.harnesses["claude-code"])
        .filter(([, entry]) => entry.level === level)
        .map(([id]) => id)
        .sort();
      expect(listed, `${label} list`).toEqual(actual);
    }
  });

  it("marks an adapter line (unverified) exactly when its source is inferred", () => {
    const map = JSON.parse(read("capabilities.json")) as {
      harnesses: Record<string, Record<string, { source: string }>>;
    };
    const lines = read("adapters/claude-code.md").split("\n");
    for (const [id, entry] of Object.entries(map.harnesses["claude-code"])) {
      // Only the "Additions" bullets, which start with the capability id in backticks.
      const bullet = lines.find((text) => text.startsWith(`- \`${id}\``) || text.startsWith(`- \`${id}\`,`));
      if (!bullet) continue;
      expect(bullet.includes("(unverified)"), `${id} (${entry.source})`).toBe(entry.source === "inferred");
    }
  });
});
