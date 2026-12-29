import { describe, expect, it } from "vitest";
import { evaluateSupport, loadCapabilityMap } from "./capabilities";
import { HARNESS_IDS } from "./types";

const EXPECTED_PLAYBOOKS = [
  "authoring-a-skill",
  "autonomous-run",
  "autopilot-full",
  "autopilot-stack",
  "babysit",
  "bug-fix",
  "eval",
  "feature",
  "hillclimb",
  "investigation",
  "multi-phase-plan",
  "opening-a-pr",
  "pause-safely",
  "perf-issue",
  "prototype",
  "refactoring",
  "runtime-forensics",
  "session-pickup",
  "shipping",
  "trace-forensics",
  "visual-parity",
  "worktree-cleanup",
];

describe("shipped capabilities.json", () => {
  it("parses and is pinned to a pstack release", async () => {
    const map = await loadCapabilityMap();
    expect(map.pstack.version).toBe("0.15.51");
    expect(map.pstack.commit).toMatch(/^[0-9a-f]{40}$/);
    const ids = Object.keys(map.capabilities);
    expect(ids.length).toBeGreaterThanOrEqual(10);
    expect(ids.length).toBeLessThanOrEqual(16);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("covers exactly the 22 pstack playbooks", async () => {
    const map = await loadCapabilityMap();
    expect(Object.keys(map.playbooks).sort()).toEqual([...EXPECTED_PLAYBOOKS].sort());
  });

  // Update this list only with a recorded run: the note must say when, on what, and what was seen.
  const TESTED: Record<string, string[]> = {
    "claude-code": ["cli-proof", "deslop", "pr-watcher", "skill-authoring"],
    cursor: [],
  };

  it("marks exactly the recorded runs as tested, each with a dated note", async () => {
    const map = await loadCapabilityMap();
    for (const harness of HARNESS_IDS) {
      const tested = Object.entries(map.harnesses[harness])
        .filter(([, entry]) => entry.source === "tested")
        .map(([id]) => id)
        .sort();
      expect(tested, harness).toEqual([...TESTED[harness]].sort());
      for (const id of tested) {
        expect(map.harnesses[harness][id].note, `${harness}.${id}`).toMatch(/^Tested \d{4}-\d{2}-\d{2} on /);
      }
    }
  });

  it("explains every non-native entry with a note", async () => {
    const map = await loadCapabilityMap();
    for (const harness of HARNESS_IDS) {
      for (const [id, entry] of Object.entries(map.harnesses[harness])) {
        if (entry.level !== "native") {
          expect(entry.note?.trim(), `${harness}.${id} needs a note`).toBeTruthy();
        }
      }
    }
  });

  it("references every capability id from at least one playbook", async () => {
    const map = await loadCapabilityMap();
    const used = new Set<string>();
    for (const needs of Object.values(map.playbooks)) {
      for (const id of [...needs.requires, ...(needs.optional ?? [])]) used.add(id);
    }
    const dead = Object.keys(map.capabilities).filter((id) => !used.has(id));
    expect(dead).toEqual([]);
  });

  it("supports every playbook on cursor, pstack's home harness", async () => {
    const map = await loadCapabilityMap();
    for (const row of evaluateSupport(map, "cursor")) {
      expect(row.level, row.playbook).toBe("full");
    }
  });
});
