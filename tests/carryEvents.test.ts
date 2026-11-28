import { describe, it, expect } from "vitest";
import type { EncodedMachine, EncodingForm, FlatEvent } from "../src/engine/types";
import { carryEvents } from "../src/engine/packetOps";

// carryEvents' `replace` option (structure 4's network pair, pipeline.ts): an
// event the base already has is REPLACED by the source's, in the base's own
// position, with the state it uses and that state's initialisation carried as
// for any carried event. Without the option the base keeps its own (the rule
// structure 3's MintRoute packet source relies on).

const ev = (label: string, guards: string[], actions: string[], parameters: string[] = []): FlatEvent =>
  ({ label, parameters, guards, actions });
const machine = (events: FlatEvent[], vars: [string, string, EncodingForm][]): EncodedMachine => ({
  name: "m", chain: ["m"], events,
  variables: vars.map(([v]) => v),
  variableTypes: new Map(vars.map(([v, t]) => [v, t])),
  encodings: new Map(vars.map(([v, , e]) => [v, e])),
});

const base = machine([
  ev("INITIALISATION", [], ["sentDown ≔ ∅"]),
  ev("send_down", ["x ↦ pkt ∈ sentDown"], []),
  ev("other", ["x ∈ ND"], []),
], [["sentDown", "sentDown ∈ ND ↔ PKT", "pair-set"]]);

const source = machine([
  ev("INITIALISATION", [], ["sentDown ≔ ∅", "channel ≔ ∅", "unused ≔ ∅"]),
  ev("send_down", ["x ↦ pkt ∈ sentDown", "x ↦ pkt ∉ channel"], ["channel ≔ channel ∪ {x ↦ pkt}"], ["fwdr"]),
  ev("other", ["x ∈ ND", "x ∈ dom(unused)"], []),
], [["sentDown", "sentDown ∈ ND ↔ PKT", "pair-set"], ["channel", "channel ∈ ND ↔ PKT", "pair-set"],
  ["unused", "unused ∈ ND ↔ PKT", "pair-set"]]);

describe("carryEvents", () => {
  it("without replace, the base's event of the same label wins", () => {
    const out = carryEvents(base, source, ["send_down"]);
    expect(out).toBe(base);
  });

  it("with replace, the base's event is replaced in place, and its state and initialisation come too", () => {
    const out = carryEvents(base, source, ["send_down"], { replace: true });
    expect(out.events.map((e) => e.label)).toEqual(["INITIALISATION", "send_down", "other"]);
    expect(out.events[1]).toBe(source.events[1]);
    // The other base event is untouched: only the listed labels are replaced.
    expect(out.events[2]).toBe(base.events[2]);
    expect(out.variables).toEqual(["sentDown", "channel"]);
    expect(out.encodings.get("channel")).toBe("pair-set");
    expect(out.variableTypes.get("channel")).toBe("channel ∈ ND ↔ PKT");
    // Only the carried variable's initialisation, appended to the base's own.
    expect(out.events[0].actions).toEqual(["sentDown ≔ ∅", "channel ≔ ∅"]);
    // The base model is not mutated.
    expect(base.events[1].guards).toEqual(["x ↦ pkt ∈ sentDown"]);
    expect(base.variables).toEqual(["sentDown"]);
  });

  it("with replace, a label the base lacks is still carried by appending", () => {
    const extra = machine([...source.events, ev("find_neighbours", ["f ↦ p ∈ channel"], [])], [
      ["sentDown", "sentDown ∈ ND ↔ PKT", "pair-set"], ["channel", "channel ∈ ND ↔ PKT", "pair-set"]]);
    const out = carryEvents(base, extra, ["send_down", "find_neighbours"], { replace: true });
    expect(out.events.map((e) => e.label)).toEqual(["INITIALISATION", "send_down", "other", "find_neighbours"]);
  });
});
