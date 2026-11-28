import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { XMLValidator } from "fast-xml-parser";

// The bundled pattern extension ships as real Rodin sources, so it can be
// opened and proved in Rodin. The engine's parser is lenient: a lost space
// between two attributes (uM6.bum, 2026-11-19) generated and passed every test
// while Rodin, or any strict parser, rejects the file. This checks every
// bundled file is well-formed XML.
const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/assets/pattern-extension");
const files = readdirSync(DIR).filter((f) => /\.(bum|buc)$/.test(f)).sort();

describe("the bundled pattern extension is well-formed XML", () => {
  it("bundles Rodin files", () => {
    expect(files).toContain("uM6.bum");
  });
  for (const f of files)
    it(f, () => {
      expect(XMLValidator.validate(readFileSync(resolve(DIR, f), "utf8"))).toBe(true);
    });
});
