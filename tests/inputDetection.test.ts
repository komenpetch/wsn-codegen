// What the web page generates for an input: the model decides, nothing is asked.
// No sink named: the application module. A sink: the network module for
// MintRoute; a sink inside a destination set: AODV; a sink and a route record
// carried by packets: DSR.
import { describe, it, expect } from "vitest";
import { generateForInput, generateMerged } from "../src/engine/pipeline";
import { loadProject, resolveInput, hasProject } from "../scripts/projects";

const context = (name: string, body: string) => ({
  name: `${name}.buc`,
  xml: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<org.eventb.core.contextFile version="3" org.eventb.core.configuration="org.eventb.core.fwd">
<org.eventb.core.extendsContext name="e" org.eventb.core.target="C1"/>
${body}
</org.eventb.core.contextFile>`,
});
const constant = (id: string) =>
  `<org.eventb.core.constant name="c${id}" org.eventb.core.identifier="${id}"/>`;
const axiom = (label: string, predicate: string) =>
  `<org.eventb.core.axiom name="${label}" org.eventb.core.label="${label}" org.eventb.core.predicate="${predicate}"/>`;

const SINK = constant("Sink") + axiom("axm_s1", "Sink ∈ ND") + axiom("axm_s2", "Sink = 0");
const IN_SET = constant("Hubs") + axiom("axm_h", "Hubs ⊆ ND")
  + constant("Sink") + axiom("axm_s1", "Sink ∈ Hubs") + axiom("axm_s2", "Sink = 0");
const route = (predicate: string) => constant("recorded") + axiom("axm_r", predicate);

const routeVariable = (predicate: string) => ({
  name: "pM4.bum",
  xml: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<org.eventb.core.machineFile version="5" org.eventb.core.configuration="org.eventb.core.fwd">
<org.eventb.core.refinesMachine name="r" org.eventb.core.target="pM3"/>
<org.eventb.core.seesContext name="s" org.eventb.core.target="C2_in"/>
<org.eventb.core.variable name="v" org.eventb.core.identifier="dsrPath"/>
<org.eventb.core.invariant name="i" org.eventb.core.label="inv_path" org.eventb.core.predicate="${predicate}"/>
<org.eventb.core.event name="init" org.eventb.core.convergence="0" org.eventb.core.extended="true" org.eventb.core.label="INITIALISATION">
<org.eventb.core.action name="a" org.eventb.core.label="act_path" org.eventb.core.assignment="dsrPath ≔ PKT × {∅}"/>
</org.eventb.core.event>
</org.eventb.core.machineFile>`,
});

const text = (tree: { path: string; content: string }[]) => tree.map((f) => f.content).join("\n");

describe.skipIf(!hasProject("AppLayer"))("the module follows the input's shape", () => {
  const files = hasProject("AppLayer") ? loadProject(resolveInput("AppLayer")) : [];
  const from = (...extra: { name: string; xml: string }[]) => generateForInput([...files, ...extra], "EbWsn");

  it("gives the application module when no sink is named", () => {
    const out = from();
    expect(out.kind).toBe("application");
    expect(out.tree).toEqual(generateMerged(files, "EbWsn", 2));
    expect(text(out.tree)).toContain("public ApplicationBase");
  });

  const network = (extra: { name: string; xml: string }, routing: "flooding" | "aodv" | "dsr") =>
    generateMerged([...files, extra], "EbWsn", 4, undefined, true, routing, true);

  it("gives MintRoute's network module for a named sink", () => {
    const sink = context("C2_in", SINK);
    const out = from(sink);
    expect(out.kind).toBe("MintRoute");
    expect(out.tree).toEqual(network(sink, "flooding"));
    expect(text(out.tree)).toContain("public NetworkProtocolBase");
    expect(text(out.tree)).toContain("RoutePkt");
  });

  it("gives AODV's network module for a sink inside a destination set", () => {
    const inSet = context("C2_in", IN_SET);
    const out = from(inSet);
    expect(out.kind).toBe("AODV");
    expect(out.tree).toEqual(network(inSet, "aodv"));
    expect(text(out.tree)).toContain("RreqPkt");
  });

  for (const shape of ["recorded ∈ PKT → (ℕ ⇸ ND)", "recorded ∈ PKT ⇸ (ℕ1 → ND)", "recorded ∈ PKT ↔ (ℕ × ND)"]) {
    it(`gives DSR's module for a sink and the route record ${shape}`, () => {
      const out = from(context("C2_in", SINK + route(shape)));
      expect(out.kind).toBe("DSR");
      // the declaration only says which protocol it is: the module is the one
      // generated without it, with DSR asked for
      expect(out.tree).toEqual(network(context("C2_in", SINK), "dsr"));
    });
  }

  it("reads a route record declared as a machine variable too", () => {
    const out = from(context("C2_in", SINK), routeVariable("dsrPath ∈ PKT → (ℕ ⇸ ND)"));
    expect(out.kind).toBe("DSR");
    expect(text(out.tree)).not.toContain("dsrPath");
  });

  it("does not take an ordinary packet field for a route record", () => {
    for (const other of ["recorded ∈ PKT → ND", "recorded ∈ PKT ↔ ND", "recorded ∈ PKT → (ℕ ⇸ ℤ)",
      "recorded ∈ ND → (ℕ ⇸ ND)"])
      expect(from(context("C2_in", SINK + route(other))).kind).toBe("MintRoute");
  });

  it("stays the application module when there is a route record but no sink", () => {
    expect(from(context("C2_in", route("recorded ∈ PKT → (ℕ ⇸ ND)"))).kind).toBe("application");
  });
});
