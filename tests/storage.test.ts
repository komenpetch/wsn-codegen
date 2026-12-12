import { describe, it, expect } from "vitest";
import { translateClause } from "../src/engine/ruleEngine";
import type { EncodedMachine, EncodingForm } from "../src/engine/types";

const model = (enc: [string, EncodingForm][]) =>
  ({ encodings: new Map(enc), variables: enc.map(([n]) => n), variableTypes: new Map() }) as unknown as EncodedMachine;

describe("catalogue rules ask how a variable is stored", () => {
  it("keeps the application layer's text for a container", () => {
    const m = model([["f", "function"], ["R", "pair-set"]]);
    expect(translateClause("y = f(x)", m)).toBe("y == f.at(x)");
    expect(translateClause("x ∈ dom(R)", m)).toBe("inDom(R, x)");
    expect(translateClause("f ≔ f ∪ {a ↦ b}", m)).toBe("f[a] = b;");
    expect(translateClause("a ↦ b ∈ R", m)).toBe("R.count({a, b}) > 0");
  });

  const checked = (enc: [string, EncodingForm][]) =>
    Object.assign(model(enc), { storage: { checked: true, carriers: new Set<string>(), fields: [], pairKeyed: [], tags: [] } });

  it("tests the domain before reading in a network module", () => {
    const m = checked([["f", "function"], ["N", "map-of-sets"], ["D", "set"], ["ND", "set"]]);
    expect(translateClause("y = f(x)", m)).toBe("(f.count(x) > 0 && y == f.at(x))");
    expect(translateClause("f(x) = v", m)).toBe("(f.count(x) > 0 && f.at(x) == v)");
    expect(translateClause("f(x) ∈ S", m)).toBe("(f.count(x) > 0 && S.count(f.at(x)) > 0)");
    expect(translateClause("x ∈ ND ∖ D", m)).toBe("(ND.count(x) > 0 && !(D.count(x) > 0))");
    expect(translateClause("x ∉ dom(f)", m)).toBe("!(f.count(x) > 0)");
    expect(translateClause("a ↦ b ∈ N", m)).toBe("(N.count(a) > 0 && N.at(a).count(b) > 0)");
    expect(translateClause("f ≔ ND × {0}", m)).toBeFalsy();
  });

  const paired = () => Object.assign(model([["lastSeqno", "function"], ["R", "pair-set"]]), { storage: {
    checked: true, carriers: new Set<string>(), fields: [], tags: [],
    pairKeyed: [{ name: "lastSeqno", domain: "R", keyA: "Node", keyB: "Node", value: "int" }] } });

  it("reads and writes a two-part key with the catalogue rules", () => {
    const m = paired();
    expect(translateClause("r = lastSeqno(y ↦ x)", m)).toBe("(lastSeqno.count({y, x}) > 0 && r == lastSeqno.at({y, x}))");
    expect(translateClause("y ↦ x ↦ 0 ∉ lastSeqno", m)).toBe("!(lastSeqno.count({y, x}) > 0 && lastSeqno.at({y, x}) == 0)");
    expect(translateClause("y ↦ x ∈ dom(lastSeqno)", m)).toBe("lastSeqno.count({y, x}) > 0");
    expect(translateClause("lastSeqno ≔ lastSeqno ∪ {y ↦ x ↦ −1}", m)).toBe("lastSeqno[{y, x}] = -1;");
    expect(translateClause("d = q − lastSeqno(y ↦ x) − 1", m))
      .toBe("(lastSeqno.count({y, x}) > 0 && d == q - lastSeqno.at({y, x}) - 1)");
    expect(translateClause("lastSeqno ≔ lastSeqno ⊕ {y ↦ x ↦ (lastSeqno(y ↦ x) + 1)}", m))
      .toBe("lastSeqno[{y, x}] = lastSeqno.at({y, x}) + 1;");
  });

  it("leaves a pair-set membership alone", () => {
    expect(translateClause("y ↦ x ∈ R", paired())).toBe("R.count({y, x}) > 0");
  });
});
