import { describe, it, expect } from "vitest";
import { shareGuardRuns, alignClauses, canonGuard, mergeAncestry, type SharedGuardInputs } from "../src/engine/sharedGuards";
import { inlineSharedGuards, withoutSharedDeclarations } from "./support/inlineSharedGuards";
import type { GeneratedTree } from "../src/engine/types";

// Phase 6 stage 2, A1: a run of guards that several event methods state in the same order is written once.
// Every condition on a shared run is tested both ways: what is shared, and what must NOT be.

const G = {
  a: "ND.count(x) > 0",
  b: "x == pktOf(pkt)->getInitialSrcAddr()",
  c: "live_pktFwdr.count(pkt) == 0",
  d: "live_pktData.count(pkt) == 0",
  e: "ndBuff.count({x, pkt}) == 0",
  f: "sentDown.count({x, pkt}) == 0",
  g: "floodTbl.count(x) > 0",
  h: "(floodTbl.at(x).count(pkt) == 0)",
  i: "sentUp.count({x, pkt}) == 0",
  j: "recvBuff.count({x, pkt}) == 0",
  k: "live_pktSeqNo.count(pkt) == 0",
  l: "live_pktNextHop.count(pkt) == 0",
};
const guard = (g: string) => `    if (!(${g}))\n        return false;`;
const method = (name: string, params: string, guards: string[], extra = "") =>
  `bool EbWsn::${name}(${params}) {\n${extra}${guards.map(guard).join("\n")}\n    return true;\n}\n`;
const header = (names: string[]) =>
  `class EbWsn {\n  protected:\n${names.map((n) => `    bool ${n}(Node x, PktId pkt);`).join("\n")}\n  public:\n};\n`;
const tree = (methods: string[], names: string[]): GeneratedTree => [
  { path: "EbWsn.h", content: header(names) }, { path: "EbWsn.cc", content: methods.join("\n") },
];
const cc = (t: GeneratedTree) => t.find((f) => f.path.endsWith(".cc"))!.content;
const hh = (t: GeneratedTree) => t.find((f) => f.path.endsWith(".h"))!.content;
const P = "Node x, PktId pkt";
const anc = (o: Record<string, string[]>): SharedGuardInputs["ancestry"] =>
  new Map(Object.entries(o).map(([k, v]) => [k, new Set(v)]));
const inputs = (ancestry: Record<string, string[]>, clauses: SharedGuardInputs["clauses"] = new Map()): SharedGuardInputs =>
  ({ ancestry: anc(ancestry), clauses });
const RELATED = { child1: ["root"], child2: ["root"] };

describe("what is shared", () => {
  const run = [G.c, G.d, G.e, G.f];
  const t = tree([method("child1", P, [G.a, ...run, G.g]), method("child2", P, [...run, G.b])], ["child1", "child2"]);
  const r = shareGuardRuns(t, "EbWsn", inputs(RELATED));
  it("a contiguous run in two related events becomes one helper called in place", () => {
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0]).toMatchObject({ helper: "sharedGuards_child1", users: ["child1", "child2"], guards: 4 });
    const text = cc(r.tree);
    expect(text).toContain("bool EbWsn::sharedGuards_child1(Node x, PktId pkt) {");
    expect(text.match(/if \(!sharedGuards_child1\(x, pkt\)\)/g)).toHaveLength(2);
  });
  it("the call stands exactly where the run stood: the guards before and after it are untouched and in order", () => {
    const body = (name: string) => new RegExp(`bool EbWsn::${name}\\([^)]*\\) \\{\\n([\\s\\S]*?)\\n\\}\\n`).exec(cc(r.tree))![1]
      .split("\n").filter((l) => !l.trim().startsWith("//"));
    expect(body("child1")).toEqual([...guard(G.a).split("\n"), "    if (!sharedGuards_child1(x, pkt))", "        return false;",
      ...guard(G.g).split("\n"), "    return true;"]);
    expect(body("child2")).toEqual(["    if (!sharedGuards_child1(x, pkt))", "        return false;", ...guard(G.b).split("\n"), "    return true;"]);
  });
  it("inlining the helpers gives back exactly what the methods stated before (a move, nothing else)", () => {
    expect(inlineSharedGuards(cc(r.tree))).toBe(cc(t));
    expect(withoutSharedDeclarations(hh(r.tree))).toBe(hh(t));
  });
  it("the helper keeps the run's guards in their order, each under a comment, and returns true at the end", () => {
    const helper = /bool EbWsn::sharedGuards_child1\([^)]*\) \{\n([\s\S]*?)\n {4}return true;\n\}/.exec(cc(r.tree))![1];
    expect(helper.split("\n").filter((l) => l.startsWith("    if")).map((l) => l.slice("    if (!(".length, -2))).toEqual(run);
  });
  it("the helper is defined above the first user and declared above the first user's declaration, in its section", () => {
    const text = cc(r.tree);
    expect(text.indexOf("bool EbWsn::sharedGuards_child1")).toBeLessThan(text.indexOf("bool EbWsn::child1("));
    const h = hh(r.tree);
    expect(h.indexOf("bool sharedGuards_child1(Node x, PktId pkt);")).toBeLessThan(h.indexOf("bool child1(Node x, PktId pkt);"));
    expect(h.indexOf("protected:")).toBeLessThan(h.indexOf("bool sharedGuards_child1"));
    expect(h.indexOf("bool sharedGuards_child1")).toBeLessThan(h.indexOf("public:"));
  });
  it("only the parameters the run reads are passed", () => {
    const only = tree([method("child1", "Node x, PktId pkt, int des", [G.c, G.d, G.e, G.i]), method("child2", "Node x, PktId pkt, int des", [G.c, G.d, G.e, G.i, G.f])], ["child1", "child2"]);
    expect(cc(shareGuardRuns(only, "EbWsn", inputs(RELATED)).tree)).toContain("bool EbWsn::sharedGuards_child1(Node x, PktId pkt) {");
  });
  it("is idempotent: the call is not a guard line, so a second run finds nothing", () => {
    expect(shareGuardRuns(r.tree, "EbWsn", inputs(RELATED)).shared).toEqual([]);
  });
});

describe("what is NOT shared", () => {
  const share = (methods: string[], ancestry: Record<string, string[]> = RELATED) =>
    shareGuardRuns(tree(methods, ["child1", "child2"]), "EbWsn", inputs(ancestry));
  const run = [G.c, G.d, G.e, G.f];
  it("events that are not related by refinement", () => {
    expect(share([method("child1", P, run), method("child2", P, run)], {}).shared).toEqual([]);
    expect(share([method("child1", P, run), method("child2", P, run)], { child1: ["rootA"], child2: ["rootB"] }).shared).toEqual([]);
  });
  it("events related only through a common ancestor ARE shared, and so is an event and its own ancestor", () => {
    expect(share([method("child1", P, run), method("child2", P, run)], { child1: ["root"], child2: ["root"] }).shared).toHaveLength(1);
    expect(share([method("child1", P, run), method("child2", P, run)], { child2: ["child1"] }).shared).toHaveLength(1);
  });
  it("a run of fewer than three guards", () => {
    expect(share([method("child1", P, [G.c, G.d]), method("child2", P, [G.c, G.d])]).shared).toEqual([]);
  });
  it("a run that is not contiguous (another guard between)", () => {
    expect(share([method("child1", P, [G.c, G.a, G.d, G.e]), method("child2", P, [G.c, G.d, G.e, G.a])]).shared).toEqual([]);
  });
  it("the same guards in another order: moving a test before the one that makes it safe is not done", () => {
    expect(share([method("child1", P, [G.c, G.d, G.e]), method("child2", P, [G.e, G.d, G.c])]).shared).toEqual([]);
  });
  it("a guard with one different character", () => {
    expect(share([method("child1", P, [G.c, G.d, G.e]), method("child2", P, [G.c, G.d, G.e.replace("== 0", "> 0")])]).shared).toEqual([]);
  });
  it("only one event", () => {
    expect(shareGuardRuns(tree([method("child1", P, run)], ["child1"]), "EbWsn", inputs(RELATED)).shared).toEqual([]);
  });
  it("a parameter typed differently in two events", () => {
    const r = shareGuardRuns(tree([method("child1", "Node x, PktId pkt", run), method("child2", "int x, PktId pkt", run)], ["child1", "child2"]), "EbWsn", inputs(RELATED));
    expect(r.shared).toEqual([]);
  });
  it("a run whose at() depends on a domain test OUTSIDE the run (the helper would throw without it)", () => {
    // g (the domain test) sits before the run in one event only; h reads floodTbl.at(x)
    const r = share([method("child1", P, [G.g, G.c, G.h, G.d, G.e]), method("child2", P, [G.a, G.c, G.h, G.d, G.e])]);
    expect(r.shared).toEqual([]);
  });
  it("...but the same run with its domain test INSIDE it is shared", () => {
    const r = share([method("child1", P, [G.c, G.g, G.h, G.d, G.e]), method("child2", P, [G.c, G.g, G.h, G.d, G.e])]);
    expect(r.shared).toHaveLength(1);
  });
  it("an at() whose own guard tests the domain first is self-contained", () => {
    const own = "(floodTbl.count(x) > 0 && floodTbl.at(x).count(pkt) == 0)";
    expect(share([method("child1", P, [G.c, own, G.d]), method("child2", P, [G.c, own, G.d])]).shared).toHaveLength(1);
  });
  it("a method that has no guard block is left alone", () => {
    const t = tree([method("child1", P, run), method("child2", P, run), "bool EbWsn::try_x() {\n    return false;\n}\n"], ["child1", "child2"]);
    expect(cc(shareGuardRuns(t, "EbWsn", inputs(RELATED)).tree)).toContain("bool EbWsn::try_x() {\n    return false;\n}");
  });
});

describe("several runs", () => {
  it("each run gets its own helper, named in file order; two runs of one method are both replaced", () => {
    const r1 = [G.a, G.b, G.c, G.d], r2 = [G.e, G.f, G.i, G.j];
    const t = tree([method("child1", P, [...r1, ...r2]), method("child2", P, [...r1, G.g, ...r2])], ["child1", "child2"]);
    const r = shareGuardRuns(t, "EbWsn", inputs(RELATED));
    expect(r.shared.map((s) => s.helper)).toEqual(["sharedGuards_child1", "sharedGuards_child1_2"]);
    expect(inlineSharedGuards(cc(r.tree))).toBe(cc(t));
    const text = cc(r.tree);
    expect(text.indexOf("sharedGuards_child1(Node")).toBeLessThan(text.indexOf("sharedGuards_child1_2(Node"));
  });
  it("a guard is in at most one run", () => {
    const run = [G.a, G.b, G.c, G.d];
    const t = tree([method("child1", P, run), method("child2", P, run)], ["child1", "child2"]);
    const r = shareGuardRuns(t, "EbWsn", inputs(RELATED));
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0].guards).toBe(4);
  });
});

describe("traceability", () => {
  const run = [G.c, G.d, G.e, G.f];
  const mk = (clauses: SharedGuardInputs["clauses"]) =>
    shareGuardRuns(tree([method("child1", P, run), method("child2", P, run)], ["child1", "child2"]), "EbWsn",
      inputs({ child1: ["rootA", "root"], child2: ["root"] }, clauses));
  it("names the events, what each refines, and the Event-B clause above each guard", () => {
    const text = cc(mk(new Map([
      ["child1", [{ clause: "pkt ∉ dom(pktFwdr)", cpp: G.c }, { clause: "pkt ∉ dom(pktData)", cpp: G.d }, { clause: "x ↦ pkt ∉ ndBuff", cpp: G.e }, { clause: "x ↦ pkt ∉ sentDown", cpp: G.f }]],
    ])).tree);
    expect(text).toContain("// Guards shared by child1, child2: the same 4 Event-B guards, in the same order, in each of them.");
    expect(text).toContain("// Event-B refinement: child1 refines rootA, root; child2 refines root.");
    expect(text).toContain("    // Event-B: pkt ∉ dom(pktFwdr)\n    if (!(live_pktFwdr.count(pkt) == 0))");
    expect(text).toContain("    // Event-B: x ↦ pkt ∉ ndBuff\n    if (!(ndBuff.count({x, pkt}) == 0))");
  });
  it("the call names the helper and the other events", () => {
    expect(cc(mk(new Map()).tree)).toContain("    // The next 4 guards are shared with child2: see sharedGuards_child1.\n    if (!sharedGuards_child1(x, pkt))");
  });
  it("a guard whose clause cannot be recovered gets no comment rather than a guess", () => {
    const r = mk(new Map([["child1", [{ clause: "pkt ∉ dom(pktFwdr)", cpp: G.c }]]]));
    expect(r.shared[0].withClause).toBe(1);
    const helper = /bool EbWsn::sharedGuards_child1\([^)]*\) \{\n([\s\S]*?)\n {4}return true;/.exec(cc(r.tree))![1];
    expect(helper.match(/\/\/ Event-B:/g)).toHaveLength(1);
    expect(helper).toContain("    if (!(live_pktData.count(pkt) == 0))");
  });
  it("when two events give a guard different clauses, both are listed", () => {
    const r = mk(new Map([
      ["child1", [{ clause: "pkt ∉ dom(pktFwdr)", cpp: G.c }]],
      ["child2", [{ clause: "pkt ∉ dom(pktFwdr) ∧ ⊤", cpp: G.c }]],
    ]));
    expect(cc(r.tree)).toContain("// Event-B: pkt ∉ dom(pktFwdr)   |   pkt ∉ dom(pktFwdr) ∧ ⊤");
  });
});

describe("recovering the clause of a finished guard", () => {
  const raw = [
    { clause: "x ∈ dom(floodTbl)", cpp: "floodTbl.count(x) > 0" },
    { clause: "pkt ∉ floodTbl(x)", cpp: "(floodTbl.count(x) == 0 || floodTbl.at(x).count(pkt) == 0)" },
    { clause: "pkt ↦ nb ∈ ctlNeighbours", cpp: "(ctlNeighbours.count(pkt) > 0 && ctlNeighbours.at(pkt).count(nb) > 0)" },
    { clause: "s = initialSrcAddr(pkt)", cpp: "(pktOf(pkt) != nullptr && s == pktOf(pkt)->getInitialSrcAddr())" },
  ];
  it("ignores a domain test an earlier guard made unnecessary, the membership spelling and a null test", () => {
    expect(alignClauses([
      "floodTbl.count(x) > 0", "(floodTbl.at(x).count(pkt) == 0)", "inMapOfSets(ctlNeighbours, pkt, nb)", "s == pktOf(pkt)->getInitialSrcAddr()",
    ], raw)).toEqual(["x ∈ dom(floodTbl)", "pkt ∉ floodTbl(x)", "pkt ↦ nb ∈ ctlNeighbours", "s = initialSrcAddr(pkt)"]);
  });
  it("is in order: a guard takes the next equal clause, and a guard the binder removed leaves a gap", () => {
    expect(alignClauses(["inMapOfSets(ctlNeighbours, pkt, nb)"], raw)).toEqual(["pkt ↦ nb ∈ ctlNeighbours"]);
    expect(alignClauses(["inMapOfSets(ctlNeighbours, pkt, nb)", "floodTbl.count(x) > 0"], raw)).toEqual(["pkt ↦ nb ∈ ctlNeighbours", undefined]);
  });
  it("a guard no clause translates to is left without one", () => {
    expect(alignClauses(["live_pktFwdr.count(pkt) == 0"], raw)).toEqual([undefined]);
  });
  it("canonGuard strips exactly the three rewrites and the outer parentheses", () => {
    expect(canonGuard("((floodTbl.count(x) == 0 || floodTbl.at(x).count(pkt) == 0))")).toBe("floodTbl.at(x).count(pkt) == 0");
    expect(canonGuard("live_pktFwdr.count(pkt) == 0")).toBe("live_pktFwdr.count(pkt) == 0");
    expect(canonGuard("floodTbl.count(x) > 0")).toBe("floodTbl.count(x) > 0");
  });
});

describe("choosing and placing", () => {
  const share = (methods: string[], decls: string[] = ["child1", "child2", "child3"]) =>
    shareGuardRuns(tree(methods, decls), "EbWsn", inputs({ child1: ["root"], child2: ["root"], child3: ["root"] }));
  it("a run that would not make the code smaller is not shared (three guards in two events)", () => {
    expect(share([method("child1", P, [G.c, G.d, G.e]), method("child2", P, [G.c, G.d, G.e])]).shared).toEqual([]);
  });
  it("of two overlapping runs the one that removes more repeated guards is chosen", () => {
    // [c d e] is in three events (2 x 3 = 6 guards no longer repeated); [c d e f i] in two (1 x 5 = 5)
    const r = share([
      method("child1", P, [G.c, G.d, G.e, G.f, G.i]), method("child2", P, [G.c, G.d, G.e, G.f, G.i]),
      method("child3", P, [G.c, G.d, G.e, G.k, G.l]),
    ]);
    expect(r.shared).toHaveLength(1);
    expect(r.shared[0]).toMatchObject({ guards: 3, users: ["child1", "child2", "child3"] });
  });
  it("the helper goes above the provenance comment of its first user, and the declaration above that event's comment", () => {
    const run = [G.c, G.d, G.e, G.f];
    const t: GeneratedTree = [
      { path: "EbWsn.h", content: "class EbWsn {\n  protected:\n    // Event-B events, one method each.\n    // child1 is the first.\n    bool child1(Node x, PktId pkt);\n    bool child2(Node x, PktId pkt);\n};\n" },
      { path: "EbWsn.cc", content: `// Event-B: child1 -- emitted under its own name.\n${method("child1", P, run)}\n${method("child2", P, run)}` },
    ];
    const r = shareGuardRuns(t, "EbWsn", inputs(RELATED));
    const text = cc(r.tree);
    expect(text.indexOf("bool EbWsn::sharedGuards_child1")).toBeLessThan(text.indexOf("// Event-B: child1 -- emitted"));
    expect(text.indexOf("// Event-B: child1 -- emitted")).toBeLessThan(text.indexOf("bool EbWsn::child1("));
    const h = hh(r.tree);
    expect(h.indexOf("bool sharedGuards_child1(")).toBeLessThan(h.indexOf("// Event-B events, one method each."));
  });
  it("a method that is declared nowhere is refused, not skipped", () => {
    const t: GeneratedTree = [{ path: "EbWsn.h", content: "class EbWsn {\n};\n" },
      { path: "EbWsn.cc", content: `${method("child1", P, [G.c, G.d, G.e, G.f])}\n${method("child2", P, [G.c, G.d, G.e, G.f])}` }];
    expect(() => shareGuardRuns(t, "EbWsn", inputs(RELATED))).toThrow(/shareGuardRuns/);
  });
});

describe("more choosing", () => {
  const run2 = [G.c, G.d];
  it("a run of two guards is not shared even by many events (a helper never stands for two tests)", () => {
    const names = ["child1", "child2", "child3", "child4"];
    const third = [G.a, G.b, G.e, G.f];
    const t = tree(names.map((n, i) => method(n, P, [...run2, third[i]])), names);
    const r = shareGuardRuns(t, "EbWsn", inputs({ child1: ["root"], child2: ["root"], child3: ["root"], child4: ["root"] }));
    expect(r.shared).toEqual([]);
  });
  it("helpers are named in the order they stand in the file, not the order they were chosen in", () => {
    // B (in three events) is chosen before A (in two), and A stands first in the file
    const A = [G.a, G.b, G.c, G.d], B = [G.e, G.f, G.i, G.j, G.g];
    const t = tree([method("child1", P, [...A, ...B]), method("child2", P, [...A, ...B]), method("child3", P, [G.k, G.l, ...B])],
      ["child1", "child2", "child3"]);
    const r = shareGuardRuns(t, "EbWsn", inputs({ child1: ["root"], child2: ["root"], child3: ["root"] }));
    expect(r.shared.map((s) => [s.helper, s.users.length])).toEqual([["sharedGuards_child1", 2], ["sharedGuards_child1_2", 3]]);
  });
});

describe("mergeAncestry", () => {
  it("unites what each project says an event refines", () => {
    const m = mergeAncestry(anc({ receive: ["a"], x: ["p"] }), anc({ receive: ["b"], y: ["q"] }));
    expect([...m.get("receive")!].sort()).toEqual(["a", "b"]);
    expect([...m.get("x")!]).toEqual(["p"]);
    expect([...m.get("y")!]).toEqual(["q"]);
  });
});
