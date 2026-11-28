import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { inlineSharedGuards } from "./support/inlineSharedGuards";
import { generateMerged } from "../src/engine/pipeline";
import { dischargeBinderGuards, undone } from "../src/engine/binderDischarge";
import { planFor, type PlanContext } from "../src/engine/scheduler";
import type { EncodedMachine, GeneratedTree } from "../src/engine/types";
import type { PacketField } from "../src/engine/packetModel";

// Guards a creating event's binder already makes true (Phase 5). Every test that expects a guard
// to STAY matters as much as the ones that expect it to go: the pass must remove a guard only
// when the binder's own statements establish it, and keep everything else.

// ── the Event-B event, as the translator sees it (phase4/dump_events.mts) ──────────────────────
const GUARDS = [
  "x ∈ ND ∖ Dests ∧ pkt ∈ PKT ∧ data ∈ ℤ",
  "x = initialSrcAddr(pkt) ∧ des = ran({pkt} ◁ finalDestAddr)",
  "pkt ∉ dom(pktFwdr)",
  "pkt ∉ dom(pktData)",
  "x ↦ pkt ∉ ndBuff",
  "data = CTL_VAL",
  "type(pkt) ∈ CONTROL",
  "type(pkt) = ROUTE",
  "pkt ∉ dom(pktSeqNo) ∧ x ∈ dom(routeSeqNo) ∧ sno = routeSeqNo(x) + 1",
  "x ∈ dom(floodTbl) ∧ pkt ∉ floodTbl(x)",
  "pkt ∉ dom(pktNextHop)",
];
const PARAMS = [
  { name: "x", cppType: "Node" }, { name: "des", cppType: "int" }, { name: "pkt", cppType: "PktId" },
  { name: "data", cppType: "Data" }, { name: "sno", cppType: "int" },
];
const FIELDS: PacketField[] = [
  { name: "initialSrcAddr", ebName: "initialSrcAddr", cppType: "Node", source: "context", total: true },
  { name: "finalDestAddr", ebName: "finalDestAddr", cppType: "int", source: "context", total: true },
];
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  carriers: new Set(["ND", "PKT", "ℤ"]), enc: () => undefined, nestedVars: new Set(),
  pktField: new Map([["initialSrcAddr", "InitialSrcAddr"], ["finalDestAddr", "FinalDestAddr"]]),
  leaves: new Set(["DATA", "ROUTE"]), nodeFields: new Set(["initialSrcAddr"]),
  senderField: null, pairKeyed: new Set(), ...over,
});
const plan = (guards = GUARDS, params = PARAMS, over: Partial<PlanContext> = {}) =>
  planFor("create_routePkt", params, guards, ctx(over));
const kinds = (p: ReturnType<typeof plan>) => (p.discharges ?? []).map((d) => d.kind).sort();

const SEVEN = ["determined-constant", "determined-function", "determined-image", "enumerated", "function-domain",
  "source-stamp", "type-stamp"];

describe("what the binder discharges (scheduler plan)", () => {
  it("records the seven approved categories for a creating event, and only those", () => {
    const p = plan();
    expect(p.ok).toBe(true);
    expect(p.mints).toEqual(["pkt"]);
    expect(kinds(p)).toEqual(SEVEN);
  });
  it("derives each guard from the binder's own statement", () => {
    const g = Object.fromEntries((plan().discharges ?? []).map((d) => [d.kind, d.guard]));
    expect(g).toEqual({
      enumerated: "ND.count(x) > 0 && !(Dests.count(x) > 0)",
      "source-stamp": "x == pktOf(pkt)->getInitialSrcAddr()",
      "type-stamp": "pktOf(pkt)->getType() == PktType::ROUTE",
      "determined-image": "des == pktOf(pkt)->getFinalDestAddr()",
      "determined-constant": "data == CTL_VAL",
      "function-domain": "routeSeqNo.count(x) > 0",
      "determined-function": "sno == routeSeqNo.at(x) + 1",
    });
  });
  it("never records a freshness check, a floodTbl check or the membership spelling", () => {
    const clauses = (plan().discharges ?? []).map((d) => d.clause).join(" | ");
    for (const never of ["pktFwdr", "pktData", "ndBuff", "pktSeqNo)", "floodTbl", "pktNextHop", "∈ CONTROL"])
      expect(clauses, never).not.toContain(never);
  });
  it("records no enumeration when the binder does not enumerate the node", () => {
    const g = GUARDS.map((c) => c.replace("x ∈ ND ∖ Dests ∧ ", ""));
    expect(kinds(plan(g))).not.toContain("enumerated");
  });
  it("records no type stamp when the type is only a membership", () => {
    const g = GUARDS.filter((c) => c !== "type(pkt) = ROUTE");
    expect(kinds(plan(g))).not.toContain("type-stamp");
  });
  it("records no type stamp when the stamp is a different tag from the one the equality names", () => {
    // `type(pkt) ∈ CONTROL` comes first and CONTROL is a leaf, so the binder stamps CONTROL;
    // that does not make `type(pkt) = ROUTE` true.
    const g = ["type(pkt) ∈ CONTROL", ...GUARDS.filter((c) => c !== "type(pkt) ∈ CONTROL")];
    const p = plan(g, PARAMS, { leaves: new Set(["DATA", "CONTROL", "ROUTE"]) });
    expect(p.lines.join(" ")).toContain("setType(PktType::CONTROL)");
    expect(kinds(p)).not.toContain("type-stamp");
  });
  it("records no domain discharge when the model states no domain clause", () => {
    const g = GUARDS.map((c) => c.replace(" ∧ x ∈ dom(routeSeqNo)", ""));
    const k = kinds(plan(g));
    expect(k).not.toContain("function-domain");
    expect(k).toContain("determined-function");
  });
  it("records no source stamp when the field is not a chunk field", () => {
    expect(kinds(plan(GUARDS, PARAMS, { pktField: new Map([["finalDestAddr", "FinalDestAddr"]]) })))
      .not.toContain("source-stamp");
  });
  it("mints nothing for an event that takes a packet the node already holds", () => {
    const p = planFor("transmit", [{ name: "x", cppType: "Node" }, { name: "pkt", cppType: "PktId" }],
      ["x ∈ ND", "x ↦ pkt ∈ ndBuff"], ctx({ enc: (v) => (v === "ndBuff" ? "pair-set" : undefined) }));
    expect(p.ok).toBe(true);
    expect(p.mints).toEqual([]);
  });
});

describe("a later binder statement that could undo what the binder established", () => {
  const d = { kind: "source-stamp" as const, clause: "x = initialSrcAddr(pkt)", guard: "x == pktOf(pkt)->getInitialSrcAddr()", after: 2 };
  it("a later stamp of the field the guard reads undoes it", () => {
    expect(undone(["a", "b", "    ensurePkt(pkt)->setInitialSrcAddr(7);"], d)).toBe(true);
  });
  it("a later stamp of another field does not", () => {
    expect(undone(["a", "b", "    ensurePkt(pkt)->setType(PktType::ROUTE);"], d)).toBe(false);
  });
  it("a statement before the establishing one is not a later one", () => {
    expect(undone(["    ensurePkt(pkt)->setInitialSrcAddr(7);", "b", "c"], d)).toBe(false);
  });
  it("a container write undoes it", () => {
    expect(undone(["a", "b", "    routeSeqNo.insert({x, 1});"], d)).toBe(true);
    expect(undone(["a", "b", "    seq[x] = 4;"], d)).toBe(true);
  });
  it("the rollback inside an abandon-the-candidate line is not a write on the path to the call", () => {
    expect(undone(["a", "b", "    if (routeSeqNo.count(x) == 0) { pktStore.erase(pkt); continue; }"], d)).toBe(false);
  });
});

// ── the pass, on a hand-built module ─────────────────────────────────────────────────────────
const G = {
  enumerated: "    if (!((ND.count(x) > 0 && !(Dests.count(x) > 0))))",
  source: "    if (!(x == pktOf(pkt)->getInitialSrcAddr()))",
  des: "    if (!((des == pktOf(pkt)->getFinalDestAddr())))",
  fwdr: "    if (!(live_pktFwdr.count(pkt) == 0))",
  data: "    if (!(live_pktData.count(pkt) == 0))",
  ndBuff: "    if (!(ndBuff.count({x, pkt}) == 0))",
  ctl: "    if (!(data == CTL_VAL))",
  type: "    if (!((pktOf(pkt)->getType() == PktType::ROUTE)))",
  seqLive: "    if (!(live_pktSeqNo.count(pkt) == 0))",
  domain: "    if (!(routeSeqNo.count(x) > 0))",
  sno: "    if (!((sno == routeSeqNo.at(x) + 1)))",
  flood: "    if (!(floodTbl.count(x) > 0))",
  floodAt: "    if (!((floodTbl.at(x).count(pkt) == 0)))",
  nextHop: "    if (!(live_pktNextHop.count(pkt) == 0))",
};
const ALL = Object.values(G);
const APPROVED = [G.enumerated, G.source, G.des, G.ctl, G.type, G.domain, G.sno];
const KEPT = [G.fwdr, G.data, G.ndBuff, G.seqLive, G.flood, G.floodAt, G.nextHop];
const ret = "        return false;";
const model = (guards = GUARDS, label = "create_routePkt"): EncodedMachine => ({
  name: "m", chain: ["m"], variables: [], variableTypes: new Map(), encodings: new Map(),
  events: [{ label, parameters: PARAMS.map((p) => p.name), guards, actions: [] }],
});
const METHOD = (guardLines: string[]) =>
  `bool EbWsn::create_routePkt(Node x, int des, PktId pkt, Data data, int sno) {\n${guardLines.map((g) => `${g}\n${ret}`).join("\n")}\n    createdPkts.insert(pkt);\n    return true;\n}`;
const BINDER = "bool EbWsn::try_create_routePkt()\n{\n    if (create_routePkt(x, des, pkt, data, sno)) { return true; }\n    return false;\n}";
const HEADER = (access = "protected") =>
  `enum class PktType {\n    DATA = 0,\n    ROUTE = 1,\n};\nclass EbWsn {\n  ${access}:\n    bool create_routePkt(Node x, int des, PktId pkt, Data data, int sno);\n    bool try_create_routePkt();\n};\n`;
const mk = (o: { guardLines?: string[]; extra?: string; binder?: string; access?: string } = {}): GeneratedTree => [
  { path: "EbWsn.h", content: HEADER(o.access) },
  { path: "EbWsn.cc", content: [METHOD(o.guardLines ?? ALL), o.binder ?? BINDER, o.extra ?? ""].join("\n\n") },
];
const run = (t: GeneratedTree, m = model()) => dischargeBinderGuards(t, m, "EbWsn", FIELDS, {});
const guardsOf = (t: GeneratedTree) => [...(t.find((f) => f.path.endsWith(".cc"))!.content
  .match(/^ {4}if \(!\(.*\)\)$/gm) ?? [])];

describe("dischargeBinderGuards: the guarantee is established", () => {
  it("removes exactly the seven approved guards and keeps every other", () => {
    const r = run(mk());
    expect(guardsOf(r.tree)).toEqual(KEPT);
    expect(r.removed.map((x) => x.kind).sort()).toEqual(SEVEN);
  });
  it("leaves the `return false;` of a kept guard in place and notes what the binder establishes", () => {
    const cc = run(mk()).tree.find((f) => f.path.endsWith(".cc"))!.content;
    expect(cc).toContain("// Established by the binder try_create_routePkt() and so not checked again here:");
    const body = cc.slice(0, cc.indexOf("bool EbWsn::try_create_routePkt"));
    expect(body.match(/return false;/g)).toHaveLength(KEPT.length);
  });
  it("is idempotent", () => {
    const once = run(mk());
    expect(run(once.tree).removed).toEqual([]);
  });
});

describe("dischargeBinderGuards: the guarantee cannot be established, so every guard stays", () => {
  const untouched = (t: GeneratedTree, expected: string[] = ALL) => {
    const r = run(t);
    expect(r.removed).toEqual([]);
    expect(guardsOf(r.tree)).toEqual(expected);
  };
  it("a second caller of the event method", () => {
    untouched(mk({ extra: "void EbWsn::other() {\n    create_routePkt(1, 2, 3, 4, 5);\n}" }));
  });
  it("the only caller is not the binder", () => {
    untouched(mk({ binder: "bool EbWsn::try_create_routePkt()\n{\n    return false;\n}",
      extra: "void EbWsn::other() {\n    create_routePkt(1, 2, 3, 4, 5);\n}" }));
  });
  it("no caller at all", () => {
    untouched(mk({ binder: "bool EbWsn::try_create_routePkt()\n{\n    return false;\n}" }));
  });
  it("the method is public", () => { untouched(mk({ access: "public" })); });
  it("there is no binder method", () => {
    const t = mk(); const cc = t[1];
    untouched([t[0], { ...cc, content: METHOD(ALL) + "\n\nvoid EbWsn::x() {\n    create_routePkt(1, 2, 3, 4, 5);\n}" }]);
  });
  it("a guard that is not exactly what the binder establishes (here: off by one)", () => {
    const off = "    if (!((sno == routeSeqNo.at(x) + 2)))";
    const lines = ALL.map((g) => (g === G.sno ? off : g));
    const r = run(mk({ guardLines: lines }));
    expect(guardsOf(r.tree)).toEqual([...KEPT.slice(0, 0), off, ...KEPT].sort((a, b) => lines.indexOf(a) - lines.indexOf(b)));
    expect(r.removed.map((x) => x.kind)).not.toContain("determined-function");
  });
  it("the event reads a packet its binder does not mint", () => {
    const withOther = [...ALL, "    if (!(pktOf(other)->getData() == 0))"];
    untouched(mk({ guardLines: withOther }), withOther);
  });
  it("an event whose binder mints nothing", () => {
    const t = mk();
    const m = model(["x ∈ ND ∖ Dests", "x ↦ pkt ∈ ndBuff", "data = CTL_VAL"]);
    const r = dischargeBinderGuards(t, m, "EbWsn", FIELDS, {});
    expect(r.removed).toEqual([]);
  });
});

describe("dischargeBinderGuards: cases that need their own module", () => {
  const modelOf = (params: string[], guards: string[]): EncodedMachine => ({
    name: "m", chain: ["m"], variables: [], variableTypes: new Map(), encodings: new Map(),
    events: [{ label: "create_routePkt", parameters: params, guards, actions: [] }],
  });
  const treeOf = (sig: string, args: string, guardLines: string[]): GeneratedTree => [
    { path: "EbWsn.h", content: `enum class PktType {\n    DATA = 0,\n};\nclass EbWsn {\n  protected:\n    bool create_routePkt(${sig});\n};\n` },
    { path: "EbWsn.cc", content: `bool EbWsn::create_routePkt(${sig}) {\n${guardLines.map((g) => `${g}\n${ret}`).join("\n")}\n    return true;\n}\n\n`
      + `bool EbWsn::try_create_routePkt()\n{\n    if (create_routePkt(${args})) { return true; }\n    return false;\n}\n` },
  ];
  it("an event whose binder mints no packet keeps guards that match what its binder establishes", () => {
    const lines = [G.enumerated, G.ctl];
    const t = treeOf("Node x, Data data", "x, data", lines);
    const m = modelOf(["x", "data"], ["x ∈ ND ∖ Dests", "data = CTL_VAL"]);
    const r = dischargeBinderGuards(t, m, "EbWsn", FIELDS, {});
    expect(r.removed).toEqual([]);
    expect(guardsOf(r.tree)).toEqual(lines);
  });
  it("a guard the binder established first and a later stamp overwrote is kept", () => {
    const first = "    if (!(x == pktOf(pkt)->getInitialSrcAddr()))";
    const second = "    if (!(y == pktOf(pkt)->getInitialSrcAddr()))";
    const t = treeOf("Node x, Node y, PktId pkt", "x, y, pkt", [first, second]);
    const m = modelOf(["x", "y", "pkt"],
      ["x ∈ ND", "y ∈ ND", "pkt ∉ dom(pktFwdr)", "x = initialSrcAddr(pkt)", "y = initialSrcAddr(pkt)"]);
    const r = dischargeBinderGuards(t, m, "EbWsn", FIELDS, {});
    expect(guardsOf(r.tree)).toEqual([first]);
    expect(r.removed.map((x) => x.clause)).toEqual(["y = initialSrcAddr(pkt)"]);
  });
});

describe("real output, all three routings", () => {
  const inner = (g: string) => g.trim().replace(/^if \(!\(/, "").replace(/\)\)$/, "");
  const methodBody = (cc: string, name: string) =>
    new RegExp(`^bool EbWsn::${name}\\(.*\\) \\{\\n([\\s\\S]*?)\\n\\}\\n`, "m").exec(cc)?.[1];
  it("removes the seven approved guards from every binder-backed creating event and nothing else", () => {
    expect([...APPROVED, ...KEPT].sort()).toEqual([...ALL].sort());
    const files = loadProject("AppLayer");
    for (const routing of [undefined, "aodv", "dsr"] as const) {
      // The guards each event STATES: Phase 6 stage 2 moves a shared run into a helper, and the helper is inlined back.
      const cc = inlineSharedGuards(generateMerged(files, "EbWsn", 4, undefined, true, routing)
        .find((f) => f.path.endsWith(".cc"))!.content);
      const events = [...cc.matchAll(/^bool EbWsn::(create_\w+Pkt|createRREQ)\(.*\) \{\n([\s\S]*?)\n\}\n/gm)];
      const withBinder = events.filter((m) => m[2].includes("Established by the binder"));
      // MintRoute 2 (route, beacon); AODV and DSR 3 (the RREQ, RREP and RRER leaves)
      expect(withBinder.length, String(routing)).toBe(routing === undefined ? 2 : 3);
      for (const [, name, body] of withBinder) {
        const at = `${routing} ${name}`;
        // the seven approved are gone
        expect(body, at).not.toContain("ND.count(x) > 0 && !(Dests.count(x) > 0)");
        expect(body, at).not.toContain("x == pktOf(pkt)->getInitialSrcAddr()");
        expect(body, at).not.toContain("des == pktOf(pkt)->getFinalDestAddr()");
        expect(body, at).not.toContain("data == CTL_VAL");
        expect(body, at).not.toMatch(/getType\(\) == PktType::/);
        expect(body, at).not.toMatch(/\w+SeqNo\.count\(x\) > 0/);
        expect(body, at).not.toMatch(/sno == \w+SeqNo\.at\(x\) \+ 1/);
        // every conditional and every other guard is still there
        for (const kept of KEPT) expect(body, `${at}: ${kept}`).toContain(inner(kept));
      }
      // events that have NO binder keep every guard: they are not on this pass's list
      for (const name of ["creatingDataPacket", "creatingControlPacket", "create_dataPkt"]) {
        const body = methodBody(cc, name);
        expect(body, `${routing} ${name} still emitted`).toBeDefined();
        expect(body, `${routing} ${name}`).not.toContain("Established by the binder");
        expect(body, `${routing} ${name}`).toContain("x == pktOf(pkt)->getInitialSrcAddr()");
        expect(body, `${routing} ${name}`).toContain("ND.count(x) > 0 && !(Dests.count(x) > 0)");
      }
    }
  });
});
