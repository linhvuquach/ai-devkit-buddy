import { describe, expect, it } from "vitest";
import { evaluateSupport, parseCapabilityMap } from "./capabilities";
import type { CapabilityMap } from "./types";

function fixture(): CapabilityMap {
  const entry = (level: string) => ({ level, source: "inferred" });
  return {
    schemaVersion: 1,
    pstack: { version: "0.0.0", commit: "abc" },
    capabilities: { a: "A", b: "B", c: "C" },
    harnesses: {
      "claude-code": { a: entry("native"), b: entry("shim"), c: entry("none") },
      cursor: { a: entry("native"), b: entry("mapped"), c: entry("native") },
    },
    playbooks: {
      full: { requires: ["a"] },
      partialShim: { requires: ["a", "b"] },
      partialOptional: { requires: ["a"], optional: ["c"] },
      unsupported: { requires: ["a", "c"] },
    },
  } as unknown as CapabilityMap;
}

describe("evaluateSupport", () => {
  it("classifies playbooks by what the harness provides", () => {
    const result = Object.fromEntries(evaluateSupport(fixture(), "claude-code").map((row) => [row.playbook, row]));
    expect(result.full.level).toBe("full");
    expect(result.partialShim).toMatchObject({ level: "partial", shims: ["b"] });
    expect(result.partialOptional).toMatchObject({ level: "partial", optionalMissing: ["c"] });
    expect(result.unsupported).toMatchObject({ level: "unsupported", missing: ["c"] });
  });

  it("treats mapped as full support", () => {
    const rows = evaluateSupport(fixture(), "cursor");
    expect(rows.every((row) => row.level === "full")).toBe(true);
  });

  it("sorts playbooks by name", () => {
    const names = evaluateSupport(fixture(), "cursor").map((row) => row.playbook);
    expect(names).toEqual([...names].sort());
  });
});

describe("parseCapabilityMap", () => {
  it("accepts a valid map", () => {
    expect(parseCapabilityMap(fixture()).capabilities).toEqual({ a: "A", b: "B", c: "C" });
  });

  it("rejects a playbook that names an unknown capability", () => {
    const map = fixture();
    map.playbooks.bad = { requires: ["zzz"] };
    expect(() => parseCapabilityMap(map)).toThrow(/unknown capability "zzz"/);
  });

  it("rejects a harness missing an entry", () => {
    const map = fixture() as unknown as { harnesses: Record<string, Record<string, unknown>> };
    delete map.harnesses.cursor.c;
    expect(() => parseCapabilityMap(map)).toThrow(/no entry for "c"/);
  });

  it("rejects an invalid provision level", () => {
    const map = fixture() as unknown as { harnesses: Record<string, Record<string, { level: string }>> };
    map.harnesses.cursor.a.level = "maybe";
    expect(() => parseCapabilityMap(map)).toThrow(/level must be one of/);
  });

  it("rejects a capability that is both required and optional", () => {
    const map = fixture();
    map.playbooks.dup = { requires: ["a"], optional: ["a"] };
    expect(() => parseCapabilityMap(map)).toThrow(/required and optional/);
  });
});
