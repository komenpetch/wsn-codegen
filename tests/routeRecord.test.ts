import { describe, it, expect } from "vitest";
import { routeRecordNames, withoutRouteRecords } from "../src/engine/routeRecord";
import type { RawModel } from "../src/engine/types";

// The route record is what marks a model as DSR. Built in memory, so this runs
// without the case-study models.

const clause = (text: string) => ({ label: "l", text });
const model = (axiom: string, invariant: string, guard: string): RawModel => ({
  contexts: [{ name: "C", extends: [], sets: [], constants: ["recorded"], axioms: [clause(axiom)] }],
  machines: [{
    name: "M", refines: null, sees: ["C"], variables: ["path"],
    invariants: [clause(invariant)],
    events: [{
      label: "send", extended: false, refinesTarget: null, params: [],
      guards: [clause(guard)], actions: [],
    }],
  }],
}) as unknown as RawModel;

const xml = (name: string) => ({
  name: `${name}.buc`,
  xml: '<org.eventb.core.constant name="c" org.eventb.core.identifier="recorded"/>'
    + '<org.eventb.core.axiom name="a" org.eventb.core.predicate="recorded ∈ PKT → (ℕ ⇸ ND)"/>'
    + '<org.eventb.core.constant name="d" org.eventb.core.identifier="other"/>',
});

describe("a per-packet route record", () => {
  it("is read from an axiom and from an invariant", () => {
    const raw = model("recorded ∈ PKT → (ℕ ⇸ ND)", "path ∈ PKT ↔ (ℕ1 × ND)", "x ∈ ND");
    expect(routeRecordNames(raw)).toEqual(["recorded", "path"]);
  });

  it("is not an ordinary packet field", () => {
    const raw = model("recorded ∈ PKT → ND", "path ∈ ND → (ℕ ⇸ ND)", "x ∈ ND");
    expect(routeRecordNames(raw)).toEqual([]);
  });

  it("is removed from the files when no event uses it", () => {
    const raw = model("recorded ∈ PKT → (ℕ ⇸ ND)", "x ∈ ND", "x ∈ ND");
    const [out] = withoutRouteRecords([xml("C")], raw);
    expect(out.xml).not.toContain("recorded");
    expect(out.xml).toContain("other");
  });

  it("is left alone when an event uses it", () => {
    const raw = model("recorded ∈ PKT → (ℕ ⇸ ND)", "x ∈ ND", "pkt ∈ dom(recorded)");
    const files = [xml("C")];
    expect(withoutRouteRecords(files, raw)).toEqual(files);
  });
});
