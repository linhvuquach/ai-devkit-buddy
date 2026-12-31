import { describe, expect, it } from "vitest";
import { parsePreset } from "./preset.schema";

const valid = { name: "p", description: "d", skills: [{ registry: "me/reg", names: ["alpha"] }] };
const parse = (raw: unknown) => parsePreset(raw, "p", "p.json");

describe("parsePreset", () => {
  it("accepts a valid preset", () => {
    expect(parse(valid)).toEqual(valid);
  });

  it.each([
    ["not an object", [], /JSON object/],
    ["unknown top field", { ...valid, extra: 1 }, /unknown field/],
    ["name differs from file", { ...valid, name: "q" }, /match the file name/],
    ["blank description", { ...valid, description: " " }, /description/],
    ["no groups", { ...valid, skills: [] }, /non-empty list/],
    ["misspelled group field", { ...valid, skills: [{ registry: "me/reg", names: ["a"], manualonly: true }] }, /unknown field/],
    ["bad registry id", { ...valid, skills: [{ registry: "nope", names: ["a"] }] }, /Invalid registry id/],
    ["no names", { ...valid, skills: [{ registry: "me/reg", names: [] }] }, /non-empty list/],
    ["path-like name", { ...valid, skills: [{ registry: "me/reg", names: ["../a"] }] }, /Invalid skill name/],
    ["string manualOnly", { ...valid, skills: [{ registry: "me/reg", names: ["a"], manualOnly: "yes" }] }, /true or false/],
    [
      "same name from two registries",
      { ...valid, skills: [{ registry: "me/reg", names: ["a"] }, { registry: "me/two", names: ["a"] }] },
      /more than once/,
    ],
  ])("rejects: %s", (_label, raw, message) => {
    expect(() => parse(raw)).toThrow(message);
  });
});
