import fs from "fs-extra";
import path from "path";
import { describe, expect, it } from "vitest";
import { MAX_DESCRIPTION_CHARS, MAX_TOTAL_DESCRIPTION_CHARS } from "../services/doctor/known-skills";
import { createSandbox, writeSkill } from "../test-helpers";
import {
  contentWords,
  evaluateSkills,
  INTENTIONAL_OVERLAPS,
  jaccard,
  loadBundledSkills,
  rankPairs,
  readSkill,
  type SkillMetadata,
} from "./eval-skills";

const skill = (name: string, description: string): SkillMetadata => ({ name, description });
const kata = skill("kata", "Practice TypeScript coding katas with test driven development.");
const reworded = skill("kata-copy", "Practise TypeScript coding katas using test driven development.");
const onboard = skill("onboard", "Write an onboarding document covering repository architecture.");

describe("evaluateSkills", () => {
  it("passes distinct, short descriptions", () => {
    expect(evaluateSkills([kata, onboard], [])).toEqual([]);
  });

  it("fails when there is nothing to evaluate", () => {
    expect(evaluateSkills([], [])).toEqual(["no skills found"]);
  });

  it("fails on a duplicate name", () => {
    expect(evaluateSkills([kata, { ...onboard, name: "kata" }], [])).toEqual(['duplicate skill name "kata"']);
  });

  it("fails on an empty description", () => {
    expect(evaluateSkills([skill("blank", " ")], [])).toEqual(["blank: description is empty"]);
  });

  it("fails on a description one char over the limit, not at it", () => {
    expect(evaluateSkills([skill("long", "x".repeat(MAX_DESCRIPTION_CHARS))], [])).toEqual([]);
    expect(evaluateSkills([skill("long", "x".repeat(MAX_DESCRIPTION_CHARS + 1))], [])).toEqual([
      `long: description is ${MAX_DESCRIPTION_CHARS + 1} chars (max ${MAX_DESCRIPTION_CHARS})`,
    ]);
  });

  it("fails on total description chars even when each skill is within its limit", () => {
    const count = Math.floor(MAX_TOTAL_DESCRIPTION_CHARS / MAX_DESCRIPTION_CHARS) + 1;
    // One distinct word per skill, so no pair is similar.
    const skills = Array.from({ length: count }, (_, i) =>
      skill(`s${i}`, `word${i}`.padEnd(MAX_DESCRIPTION_CHARS, "."))
    );
    expect(evaluateSkills(skills, [])).toEqual([
      `descriptions total ${count * MAX_DESCRIPTION_CHARS} chars (max ${MAX_TOTAL_DESCRIPTION_CHARS})`,
    ]);
  });

  it("fails on two descriptions too similar to route between", () => {
    const problems = evaluateSkills([kata, reworded, onboard], []);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^kata and kata-copy: descriptions are too similar/);
  });

  it("exempts a listed pair in either order", () => {
    expect(evaluateSkills([kata, reworded], [["kata", "kata-copy"]])).toEqual([]);
    expect(evaluateSkills([kata, reworded], [["kata-copy", "kata"]])).toEqual([]);
  });

  it("fails on an exemption that names a missing skill", () => {
    expect(evaluateSkills([kata], [["kata", "gone"]])).toEqual(['similarity exemption names unknown skill "gone"']);
  });
});

describe("similarity", () => {
  it("ignores boilerplate, case and plurals", () => {
    expect([...contentWords("Use when the user asks for Katas, a kata.")]).toEqual(["kata"]);
  });

  it("scores from disjoint to identical", () => {
    expect(jaccard(new Set(["a"]), new Set(["b"]))).toBe(0);
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(jaccard(new Set(["a"]), new Set(["a"]))).toBe(1);
    expect(jaccard(new Set(), new Set())).toBe(0);
  });
});

describe("bundled skills", () => {
  it("reads frontmatter, falling back to the folder name", async () => {
    const { root } = await createSandbox();
    expect(await readSkill(await writeSkill(root, "one", "Does one thing."))).toEqual(skill("one", "Does one thing."));
    const bare = path.join(root, "bare");
    await fs.outputFile(path.join(bare, "SKILL.md"), "# no frontmatter\n");
    expect(await readSkill(bare)).toEqual(skill("bare", ""));
  });

  it("covers both registries and stack-policy, and passes", async () => {
    const skills = await loadBundledSkills();
    expect(skills.map((s) => s.name)).toEqual(
      expect.arrayContaining(["pstack-ai-devkit", "ts-code-kata", "stack-policy"])
    );
    expect(evaluateSkills(skills)).toEqual([]);
  });

  it("needs the intentional-overlap exemption", async () => {
    const skills = await loadBundledSkills();
    expect(evaluateSkills(skills, [])).toEqual([expect.stringContaining("descriptions are too similar")]);
    const [first] = rankPairs(skills);
    expect([first.a, first.b].sort()).toEqual([...INTENTIONAL_OVERLAPS[0]].sort());
  });
});
