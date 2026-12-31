import { describe, expect, it } from "vitest";
import { ValidationError } from "../../../util/errors";
import { patchManualOnly } from "./manual-only";

describe("patchManualOnly", () => {
  it("inserts the key as the last frontmatter line", () => {
    const input = "---\nname: a\ndescription: d\n---\n\n# a\n";
    expect(patchManualOnly(input)).toBe("---\nname: a\ndescription: d\ndisable-model-invocation: true\n---\n\n# a\n");
  });

  it("replaces a false value and leaves other lines alone", () => {
    const input = "---\nname: a\ndisable-model-invocation: false\n# note\ndescription: 'd'\n---\nbody\n";
    expect(patchManualOnly(input)).toBe(
      "---\nname: a\ndisable-model-invocation: true\n# note\ndescription: 'd'\n---\nbody\n"
    );
  });

  it("leaves a file that is already true byte-identical", () => {
    const input = "---\nname: a\ndisable-model-invocation: true\n---\nbody\n";
    expect(patchManualOnly(input)).toBe(input);
  });

  it("keeps CRLF line endings", () => {
    const input = "---\r\nname: a\r\n---\r\nbody\r\n";
    expect(patchManualOnly(input)).toBe("---\r\nname: a\r\ndisable-model-invocation: true\r\n---\r\nbody\r\n");
    expect(patchManualOnly("---\r\ndisable-model-invocation: false\r\n---\r\n")).toBe(
      "---\r\ndisable-model-invocation: true\r\n---\r\n"
    );
  });

  it("ignores a same-named key in the body", () => {
    const input = "---\nname: a\n---\ndisable-model-invocation: false\n";
    expect(patchManualOnly(input)).toBe("---\nname: a\ndisable-model-invocation: true\n---\ndisable-model-invocation: false\n");
  });

  it("throws without frontmatter", () => {
    expect(() => patchManualOnly("# just a heading\n")).toThrow(ValidationError);
    expect(() => patchManualOnly("")).toThrow(ValidationError);
    expect(() => patchManualOnly("---\nname: a\n")).toThrow(ValidationError);
  });
});
