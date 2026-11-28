import { describe, it, expect } from "vitest";
import { planFor, type PlanContext } from "../src/engine/scheduler";

// Phase 6 stage 1, B1: a binder does not repeat a packet's chunk-exists test once it has
// established it. A packet it has NOT proven is tested exactly as before, and with the option
// off nothing is skipped (structure 3 keeps its binders as measured).

const CHECK = (p: string) => `if (pktStore.count(${p}) == 0)`;
const checks = (lines: string[], p: string) => lines.filter((l) => l.includes(CHECK(p))).length;

const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  carriers: new Set(["ND", "PKT", "ℤ"]),
  enc: (v) => (["ndBuff", "sentDown"].includes(v) ? "pair-set" : undefined),
  nestedVars: new Set(),
  pktField: new Map([["initialSrcAddr", "InitialSrcAddr"], ["finalDestAddr", "FinalDestAddr"],
    ["pktFwdr", "FwdrAddr"], ["netSeqNo", "NetSeqNo"]]),
  leaves: new Set(["DATA", "ROUTE"]), nodeFields: new Set(["initialSrcAddr"]),
  senderField: null, pairKeyed: new Set(), ...over,
});
const P = (name: string, cppType = "int") => ({ name, cppType });

describe("a packet the binder MINTED", () => {
  // the creating event: x enumerated, pkt minted, des read off the new chunk
  const guards = ["x ∈ ND ∖ Dests", "x = initialSrcAddr(pkt)", "des = ran({pkt} ◁ finalDestAddr)", "pkt ∉ dom(pktFwdr)"];
  const params = [P("x", "Node"), P("des"), P("pkt", "PktId")];
  it("is not tested for a chunk, because newPktId() is ensurePkt(id)", () => {
    const p = planFor("create_x", params, guards, ctx({ provenChunks: true }));
    expect(p.ok).toBe(true);
    expect(p.mints).toEqual(["pkt"]);
    expect(checks(p.lines, "pkt")).toBe(0);
    expect(p.lines.join("\n")).toContain("int des = pktOf(pkt)->getFinalDestAddr();");
  });
  it("is tested once when the option is off, as structure 3's binder always has", () => {
    const p = planFor("create_x", params, guards, ctx({ provenChunks: false }));
    expect(checks(p.lines, "pkt")).toBe(1);
    expect(planFor("create_x", params, guards, ctx()).lines).toEqual(p.lines);   // the default is off
  });
});

describe("a packet the binder takes from a registry entry it is enumerating", () => {
  const guards = ["x ∈ ND", "pkt ↦ x ∈ pktFwdr", "sNo = netSeqNo(pkt)"];
  const params = [P("x", "Node"), P("pkt", "PktId"), P("sNo")];
  it("is not tested after the iteration step that produced its key", () => {
    const p = planFor("update_x", params, guards, ctx({ provenChunks: true }));
    expect(p.ok).toBe(true);
    expect(p.lines.join("\n")).toContain("for (auto& _pf_pkt : pktStore) {");
    expect(checks(p.lines, "pkt")).toBe(0);
    expect(p.lines.join("\n")).toContain("int sNo = pktOf(pkt)->getNetSeqNo();");
  });
  it("is tested when the option is off", () => {
    expect(checks(planFor("update_x", params, guards, ctx()).lines, "pkt")).toBe(1);
  });
});

describe("a packet the binder was handed (a pair from a buffer)", () => {
  const params = [P("x", "Node"), P("pkt", "PktId"), P("fwdr"), P("d")];
  const guards = ["x ↦ pkt ∈ ndBuff", "fwdr = pktFwdr(pkt)", "d = finalDestAddr(pkt)"];
  it("is tested at its first read and not again at the second", () => {
    const p = planFor("send_x", params, guards, ctx({ provenChunks: true }));
    expect(p.ok).toBe(true);
    expect(checks(p.lines, "pkt")).toBe(1);
    const text = p.lines.join("\n");
    expect(text.indexOf(CHECK("pkt"))).toBeLessThan(text.indexOf("pktOf(pkt)->get"));
    // both reads still happen, and the second still follows the first
    expect(text).toContain("getFwdrAddr()");
    expect(text).toContain("getFinalDestAddr()");
  });
  it("is tested at EVERY read when the option is off", () => {
    expect(checks(planFor("send_x", params, guards, ctx()).lines, "pkt")).toBe(2);
  });
  it("keeps its test inside the same bail-out form, so a candidate is still skipped", () => {
    const p = planFor("send_x", params, guards, ctx({ provenChunks: true }));
    expect(p.lines.find((l) => l.includes(CHECK("pkt")))).toContain("continue;");
  });
});

describe("a DIFFERENT packet is not covered by the proof of another", () => {
  // two registry pairs: both packets are read, each needs its own test
  const params = [P("x", "Node"), P("a", "PktId"), P("b", "PktId"), P("d1"), P("d2")];
  const guards = ["x ↦ a ∈ ndBuff", "x ↦ b ∈ sentDown", "d1 = finalDestAddr(a)", "d2 = finalDestAddr(b)"];
  it("tests each packet once", () => {
    const p = planFor("two", params, guards, ctx({ provenChunks: true }));
    expect(p.ok).toBe(true);
    expect(checks(p.lines, "a")).toBe(1);
    expect(checks(p.lines, "b")).toBe(1);
  });
});

describe("proofs belong to one binder", () => {
  it("a second plan starts with nothing proven", () => {
    const params = [P("x", "Node"), P("pkt", "PktId"), P("d")];
    const guards = ["x ↦ pkt ∈ ndBuff", "d = finalDestAddr(pkt)"];
    const c = ctx({ provenChunks: true });
    const one = planFor("one", params, guards, c);
    const two = planFor("two", params, guards, c);
    expect(checks(one.lines, "pkt")).toBe(1);
    expect(checks(two.lines, "pkt")).toBe(1);
  });
});
