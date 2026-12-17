import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { generate, leafMachine } from "../src/engine/pipeline";

// The published pattern project must keep generating the three protocol modules.
describe("the published pattern project", () => {
  const dir = join(__dirname, "fixtures", "C0_project");
  const files = readdirSync(dir)
    .filter((n) => /\.(bum|buc)$/.test(n))
    .map((name) => ({ name, xml: readFileSync(join(dir, name), "utf8") }));

  it.each([["flooding", "MintRoute"], ["aodv", "AODV"], ["dsr", "DSR"]] as const)(
    "generates structure 4 with the %s split",
    (routing, label) => {
      const tree = generate(files, leafMachine(files), "EbWsn", 4, undefined, true, routing, true);
      expect(tree.map((f) => f.path).sort()).toEqual(["EbWsn.cc", "EbWsn.h", "EbWsn.ned"]);
      expect(tree.find((f) => f.path === "EbWsn.cc")!.content).toContain(`[${label} logic]`);
    },
  );
});
