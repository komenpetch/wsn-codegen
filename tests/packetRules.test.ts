import { describe, it, expect } from "vitest";
import { translateClause } from "../src/engine/ruleEngine";
import type { EncodedMachine } from "../src/engine/types";
import type { PacketField } from "../src/engine/packetModel";

// Both real fields here are PARTIAL (`PKT ⇸ ...`) -- pktSeqNo/pktNbHops's
// actual shape in both MintRoute and RTMCS (verified against the raw .bum
// invariants; neither model ever declares them `PKT → ...`). A separate
// TOTAL fixture field (initialSrcAddr's real shape, `PKT → ND`) is added
// below to exercise the other half of PKT-DOM.
const fields: PacketField[] = [
  { name: "seqNum", ebName: "pktSeqNo", cppType: "int", source: "variable", total: false },
  { name: "nbHops", ebName: "pktNbHops", cppType: "int", source: "variable", total: false },
];
const totalFields: PacketField[] = [
  { name: "initialSrcAddr", ebName: "initialSrcAddr", cppType: "Node", source: "context", total: true },
];
// A network model whose packet carries these fields and nothing else is declared.
const network = (carried: PacketField[]) => ({
  encodings: new Map(), variables: [], variableTypes: new Map(),
  storage: { checked: true, carriers: new Set<string>(), fields: carried, tags: [], pairKeyed: [] },
}) as unknown as EncodedMachine;
const apply = (expr: string) => translateClause(expr, network(fields));
const applyTotal = (expr: string) => translateClause(expr, network(totalFields));

// task-7 finding (task-7-report.md): every guarded-bool-method event mirror
// declares its Event-B PKT-domain parameters as scalar `PktId`/int
// (wsn-codegen codeEmitter.ts's `ALIAS.PKT = "PktId"`, applied uniformly --
// off-limits to this project). `pkt->getSeqNum()`/`pkt->setSeqNum(...)`
// therefore does not compile at any of GET/SET's evidenced call sites: `pkt`
// is never actually a pointer there, and there is no PktId -> PPkt* registry
// anywhere in the generated module to make it one. GET/SET now REFUSE these
// clauses (match but emit "") the same way PKT-DOM-NOT refuses `∉ dom(F)`
// below -- intercepting ahead of the generic app-layer FN1/FN3-override
// rules, which would otherwise emit a compiling-but-wrong map lookup against
// a member ENC7 no longer maintains. `apply()` does not replicate the real
// engine's untranslated-clause fallback (see the DOM_NOT comment below), so
// `toBeFalsy()` accepts either "no rule matched" (null) or "matched but
// refused" ("") -- both are the safe, honest outcome this test guards.
describe("packet-access rules", () => {
  // These rules USED to refuse every clause, because the generated code held a
  // bare `PktId` and had no way to reach the chunk carrying the field. The
  // identity binding (a per-module `pktStore` mapping PktId to its PPkt, and the
  // `pktOf`/`ensurePkt` accessors emitted beside it) removed that obstacle, so
  // they now translate. What must NOT come back is the thing the refusals were
  // protecting against: a clause that compiles but means something else.

  it("reads a field through the identity binding, not off a bare id", () => {
    expect(apply("sno = pktSeqNo(pkt)")).toBe("sno == pktOf(pkt)->getSeqNum()");
  });

  it("writes a field through the identity binding (override spelling)", () => {
    expect(apply("pktSeqNo ≔ pktSeqNo {pkt↦sno}"))
      .toBe("ensurePkt(pkt)->setSeqNum(sno); live_pktSeqNo.insert(pkt);");
  });

  it("writes a field through the identity binding (union spelling)", () => {
    expect(apply("pktNbHops ≔ pktNbHops ∪ {pkt ↦nbh}"))
      .toBe("ensurePkt(pkt)->setNbHops(nbh); live_pktNbHops.insert(pkt);");
  });

  // The precondition this guards is the one PKT-DOM used to drop by emitting
  // `true`: for a PARTIAL field (`PKT ⇸ ℕ`, initialised to ∅) membership is a
  // real "has this packet been created yet" test, not a tautology. It is
  // answerable again because pktStore IS that domain -- so the assertion is
  // that a real test is emitted, and specifically NOT the constant `true`.
  it("tests ∈-domain membership on a PARTIAL field for real, never as a constant", () => {
    const out = apply("pkt ∈ dom(pktSeqNo)");
    expect(out).toBe("live_pktSeqNo.count(pkt) > 0");
    expect(out).not.toBe("true");
  });

  it("answers ∈-domain membership for a TOTAL field from the same store", () => {
    expect(applyTotal("pkt ∈ dom(initialSrcAddr)")).toBe("true");
  });

  // Regression for the Critical ∈/∉ conflation (task-6-report.md): PKT-DOM once
  // used a non-capturing `(?:∈|∉)` group, could not tell the operators apart,
  // and emitted the same thing for both -- silently inverting the creating
  // events' "this packet does not exist yet" precondition. The two spellings
  // must still produce OPPOSITE tests, which is what this asserts.
  it("does not conflate pkt ∉ dom(f) with pkt ∈ dom(f)", () => {
    const notIn = apply("pkt ∉ dom(pktSeqNo)");
    const isIn  = apply("pkt ∈ dom(pktSeqNo)");
    expect(notIn).toBe("live_pktSeqNo.count(pkt) == 0");
    expect(notIn).not.toBe(isIn);
  });

  // ⚠ THE INVARIANT EVERY ASSERTION ABOVE WOULD STILL PASS WITHOUT: two
  // DIFFERENT fields must use DIFFERENT sets. A shared `pktLive` satisfies
  // "emits a real test", "is not the constant true" and "the two operators are
  // opposite" perfectly well -- and it made RTMCS's send_down unsatisfiable,
  // because that event asks `pkt ∉ dom(vPktData) ∧ pkt ∈ dom(pktData)`: the
  // serialisation step, one field's domain against another's. Shared, that is
  // `s.count(p) == 0 && s.count(p) > 0`, which no packet can satisfy, so the
  // module compiled, ran for sixty seconds and put nothing on the air.
  it("gives each field its own domain, so one event can test two of them", () => {
    const a = apply("pkt ∉ dom(pktSeqNo)");
    const b = apply("pkt ∈ dom(pktNbHops)");
    expect(a).toBe("live_pktSeqNo.count(pkt) == 0");
    expect(b).toBe("live_pktNbHops.count(pkt) > 0");
    // The container named on each side differs -- the whole point.
    const nameOf = (s: string | null) => /^(\w+)\./.exec(s ?? "")?.[1];
    expect(nameOf(a)).not.toBe(nameOf(b));
  });

  // A write marks THAT field's domain and no other. Under the shared set,
  // writing any field marked every field's domain live.
  it("a write puts the packet in the written field's domain only", () => {
    const w = apply("pktSeqNo ≔ pktSeqNo ∪ {pkt ↦ sno}");
    expect(w).toContain("live_pktSeqNo.insert(pkt);");
    expect(w).not.toContain("live_pktNbHops");
  });

  // A TOTAL field's domain is the whole carrier, so it has no set at all --
  // PKT-DOM answers `true`. Emitting `live_initialSrcAddr` would declare a set
  // nothing ever reads, and inserting into one would assert a domain the model
  // does not track.
  // ⚠ `initialSrcAddr` has no SET rule at all -- the evidence table records no
  // clause writing it in either corpus, and this catalog does not carry rules
  // on fabricated evidence. So the write side is asserted as "produces nothing
  // naming a liveness set", which covers both "no rule matched" and "matched
  // and emitted no insert", rather than pretending a write rule exists.
  it("a total field gets no liveness set", () => {
    expect(applyTotal("pkt ∈ dom(initialSrcAddr)")).toBe("true");
    expect(applyTotal("initialSrcAddr ≔ initialSrcAddr ∪ {pkt ↦ s}") ?? "")
      .not.toContain("live_");
  });
  it("leaves non-packet variables alone", () => {
    const m = network(fields);
    m.encodings.set("floodTbl", "map-of-sets");
    expect(translateClause("s ∈ dom(floodTbl)", m)).toBe("floodTbl.count(s) > 0");
  });

  // vPktData is a wire copy kept in a map, beside the packet field pktData: the
  // storage follows what the model declares, never the look of the name.
  it("keeps a wire copy on its map beside the packet field", () => {
    const m = network([{ name: "data", ebName: "pktData", cppType: "int", source: "variable", total: false }]);
    m.encodings.set("vPktData", "function");
    expect(translateClause("vPktData ≔ {pkt} ⩤ vPktData", m)).toBe("vPktData.erase(pkt);");
    expect(translateClause("pktData ≔ {pkt} ⩤ pktData", m)).toBe("live_pktData.erase(pkt);");
  });
});

// The rules are about the SHAPE of a clause, not about what a model calls its
// field. A field no case study has (`pktTag`) must translate every shape.
describe("packet-access rules on a field name they have never seen", () => {
  const unseen: PacketField[] = [
    { name: "pktTag", ebName: "pktTag", cppType: "int", source: "variable", total: false },
  ];
  const on = (expr: string) => translateClause(expr, network(unseen));
  it.each([
    ["v = pktTag(p)", "v == pktOf(p)->getPktTag()"],
    ["v ≠ pktTag(p)", "v != pktOf(p)->getPktTag()"],
    ["v = ran({p} ◁ pktTag)", "(pktOf(p) != nullptr && v == pktOf(p)->getPktTag())"],
    ["v = pktTag(p) + 1", "(pktOf(p) != nullptr && v == pktOf(p)->getPktTag() + 1)"],
    ["pktTag ≔ pktTag ∪ {p ↦ v}", "ensurePkt(p)->setPktTag(v); live_pktTag.insert(p);"],
    ["pktTag(p) ≔ v", "ensurePkt(p)->setPktTag(v); live_pktTag.insert(p);"],
    ["p ∈ dom(pktTag)", "live_pktTag.count(p) > 0"],
    ["p ∉ dom(pktTag)", "live_pktTag.count(p) == 0"],
    ["pktTag ≔ {p} ⩤ pktTag", "live_pktTag.erase(p);"],
    ["pktTag ≔ pktTag ∖ {p ↦ v}",
      "if (live_pktTag.count(p) > 0 && pktOf(p) != nullptr && pktOf(p)->getPktTag() == v) live_pktTag.erase(p);"],
    ["p ↦ v ∈ pktTag", "(live_pktTag.count(p) > 0 && pktOf(p) != nullptr && pktOf(p)->getPktTag() == v)"],
    ["p ↦ v ∉ pktTag", "!(live_pktTag.count(p) > 0 && pktOf(p) != nullptr && pktOf(p)->getPktTag() == v)"],
  ])("translates %s", (clause, cpp) => {
    expect(on(clause)).toBe(cpp);
  });
});
