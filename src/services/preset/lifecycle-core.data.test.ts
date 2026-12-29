import { describe, expect, it } from "vitest";
import { loadPreset } from "./preset.service";

describe("shipped lifecycle-core preset", () => {
  it("has the curated skills with the right invocation mode", async () => {
    const preset = await loadPreset("lifecycle-core");
    const names = (registry: string, manualOnly: boolean) =>
      preset.skills
        .filter((group) => group.registry === registry && Boolean(group.manualOnly) === manualOnly)
        .flatMap((group) => group.names);

    expect(names("codeaholicguy/ai-devkit", false)).toEqual(
      expect.arrayContaining(["dev-lifecycle", "dev-worktree", "verify", "tdd", "memory"])
    );
    expect(names("codeaholicguy/ai-devkit", true)).toEqual([]);
    // grill-with-docs calls these two with the Skill tool, so they must stay model-invocable.
    expect(names("mattpocock/skills", false)).toEqual(["grilling", "domain-modeling"]);
    expect(names("mattpocock/skills", true)).toEqual(["grill-with-docs"]);
    expect(names("addyosmani/agent-skills", true)).toEqual([
      "security-and-hardening",
      "code-review-and-quality",
      "performance-optimization",
    ]);
  });
});
