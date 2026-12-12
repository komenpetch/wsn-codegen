// Structure 4 can add the detected protocol's routing logic, stored in the generator.
// The expected modules (fixtures/protocolLogic) are the measured modules; they were
// checked code-for-code against them when the assets were built, the one difference
// being that the protocol switch now defaults to true.
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { generate, generateMerged } from "../src/engine/pipeline";
import { installProtocolLogic } from "../src/engine/protocolLogic";
import { loadProject, resolveInput } from "../scripts/projects";

const files = loadProject(resolveInput("AppLayer"));
const lf = (s: string) => s.replace(/\r\n/g, "\n");
const fixture = (routing: string, name: string) =>
  lf(readFileSync(new URL(`./fixtures/protocolLogic/${routing}/${name}`, import.meta.url), "utf8"));
const byName = (tree: { path: string; content: string }[]) =>
  Object.fromEntries(tree.map((f) => [f.path, lf(f.content)]));

const logic = (routing: "flooding" | "aodv" | "dsr" | undefined, name = "EbWsn") =>
  byName(generateMerged(files, name, 4, undefined, true, routing, true));

// The same model with one node named as the sink, MintRoute's shape (`Sink ∈ ND`).
const withSink = [...files, {
  name: "C2_sink.buc",
  xml: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<org.eventb.core.contextFile version="3" org.eventb.core.configuration="org.eventb.core.fwd">
<org.eventb.core.extendsContext name="e" org.eventb.core.target="C1"/>
<org.eventb.core.constant name="c" org.eventb.core.identifier="Sink"/>
<org.eventb.core.axiom name="a1" org.eventb.core.label="axm_sink1" org.eventb.core.predicate="Sink ∈ ND"/>
<org.eventb.core.axiom name="a2" org.eventb.core.label="axm_sink2" org.eventb.core.predicate="Sink = 0"/>
</org.eventb.core.contextFile>`,
}];

describe("protocol logic stored in the generator", () => {
  for (const routing of ["flooding", "aodv", "dsr"] as const) {
    it(`${routing}: produces the measured module`, () => {
      // chosen explicitly: this model names no destination, so nothing is detected
      const out = logic(routing);
      for (const name of ["EbWsn.h", "EbWsn.cc", "EbWsn.ned"])
        expect(out[name]).toBe(fixture(routing, name));
    });
  }

  it("adds nothing when the model names no destination", () => {
    expect(logic(undefined)).toEqual(byName(generateMerged(files, "EbWsn", 4)));
  });

  it("adds MintRoute's logic when the model names its sink", () => {
    const out = byName(generateMerged(withSink, "EbWsn", 4, undefined, true, undefined, true));
    expect(out["EbWsn.cc"]).toContain("[MintRoute logic]");
    expect(out["EbWsn.ned"]).toContain("bool mintRoute = default(true);");
  });

  it("is off unless asked for", () => {
    const plain = byName(generateMerged(files, "EbWsn", 4));
    expect(plain["EbWsn.cc"]).not.toContain("chooseParent() {");
    expect(plain["EbWsn.ned"]).not.toContain("mintRoute");
  });

  it("follows the module name the developer chose", () => {
    const out = logic("aodv", "MyNode");
    expect(out["MyNode.cc"]).toContain("MyNode::handleRREQ");
    expect(Object.values(out).join("")).not.toMatch(/EbWsn|ebwsn/);
  });

  it("is refused outside structure 4", () => {
    expect(() => generate(files, "pM3", "EbWsn", 2, undefined, true, undefined, true))
      .toThrow(/structure 4/);
  });

  it("refuses a module it does not fit instead of splicing it wrongly", () => {
    const tree = byName(generateMerged(files, "EbWsn", 4));
    // every anchor ambiguous (the file twice over), and every anchor missing (an empty file)
    for (const damage of [(c: string) => c + "\n" + c, () => ""]) {
      const broken = Object.entries(tree).map(([path, content]) =>
        ({ path, content: path.endsWith(".cc") ? damage(content) : content }));
      expect(() => installProtocolLogic(broken, "EbWsn", "flooding")).toThrow(/does not fit/);
    }
  });
});
