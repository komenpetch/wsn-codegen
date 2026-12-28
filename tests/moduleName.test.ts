// The module name becomes a C++ class, a namespace and three file names.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { generate, generateMerged, leafMachine, MODULE_NAME } from "../src/engine/pipeline";

const files = ["cM2.buc", "pM1.bum", "uM2.bum", "pM3.bum"].map((name) =>
  ({ name, xml: readFileSync(`tests/fixtures/example/${name}`, "utf8") }));

describe("module name validation", () => {
  it.each(["my module", "class", "../x", "1abc", "a-b", ""])("rejects %j", (name) => {
    expect(() => generateMerged(files, name)).toThrow(/Module name/);
    expect(() => generate(files, leafMachine(files), name)).toThrow(/Module name/);
  });

  it.each([MODULE_NAME, "_Node2"])("accepts %j", (name) => {
    expect(generateMerged(files, name).map((f) => f.path)).toContain(`${name}.h`);
  });
});
