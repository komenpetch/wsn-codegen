import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { simplifyGuardText } from "../src/engine/guardChains";

// A generated event method is a chain of `if (!(G)) return false;` guards, one per
// Event-B clause, so each guard that passes establishes G for every guard after it.
// Two emitted spellings repeat what an earlier guard already established:
//  A. the domain check the rules add before `.at()` -- `(F.count(k) > 0 && ...)`
//     and `(F.count(k) == 0 || ...)` -- after a guard that already returned on
//     `F.count(k) > 0`;
//  B. the `pktOf(p) != nullptr &&` test after a guard that already dereferenced
//     `pktOf(p)` unconditionally (a null there would have crashed first) or already
//     held `pktOf(p) != nullptr` as a conjunct.
// Neither changes what the method accepts. Every test below that expects a check to
// stay is as important as the ones that expect it to go: a check that is not covered
// by what ran before it is a real guard.
const guard = (g: string) => `    if (!(${g}))\n        return false;\n`;
const method = (...body: string[]) => `bool EbWsn::e(Node x, PktId pkt) {\n${body.join("")}    return true;\n}\n`;
const simplify = (...gs: string[]) => simplifyGuardText(method(...gs.map(guard))).text;
const guards = (text: string) => [...text.matchAll(/if \(!\((.*)\)\)\n {8}return false;/g)].map((m) => m[1]);

describe("A: a domain check an earlier guard already returned on", () => {
  it("drops `F.count(k) > 0 &&` after a guard on F.count(k) > 0", () => {
    const out = guards(simplify("routeSeqNo.count(x) > 0", "(routeSeqNo.count(x) > 0 && sno == routeSeqNo.at(x) + 1)"));
    expect(out).toEqual(["routeSeqNo.count(x) > 0", "(sno == routeSeqNo.at(x) + 1)"]);
  });

  it("drops `(F.count(k) == 0 || R)` to `(R)` after the same guard", () => {
    const out = guards(simplify("floodTbl.count(x) > 0", "(floodTbl.count(x) == 0 || floodTbl.at(x).count(pkt) == 0)"));
    expect(out[1]).toBe("(floodTbl.at(x).count(pkt) == 0)");
  });

  it("keeps the check when the covering guard comes AFTER it", () => {
    const text = simplify("(routeSeqNo.count(x) > 0 && sno == routeSeqNo.at(x) + 1)", "routeSeqNo.count(x) > 0");
    expect(guards(text)[0]).toBe("(routeSeqNo.count(x) > 0 && sno == routeSeqNo.at(x) + 1)");
  });

  it("keeps the check when the earlier guard is on another container or another key", () => {
    expect(guards(simplify("a.count(x) > 0", "(b.count(x) > 0 && b.at(x) == 1)"))[1]).toBe("(b.count(x) > 0 && b.at(x) == 1)");
    expect(guards(simplify("a.count(x) > 0", "(a.count(y) > 0 && a.at(y) == 1)"))[1]).toBe("(a.count(y) > 0 && a.at(y) == 1)");
  });

  it("keeps the check when the earlier guard only holds under an ||", () => {
    const text = simplify("(a.count(x) > 0 || b)", "(a.count(x) > 0 && a.at(x) == 1)");
    expect(guards(text)[1]).toBe("(a.count(x) > 0 && a.at(x) == 1)");
  });

  it("keeps a negative guard from establishing anything", () => {
    const text = simplify("!(a.count(x) > 0)", "(a.count(x) > 0 && a.at(x) == 1)");
    expect(guards(text)[1]).toBe("(a.count(x) > 0 && a.at(x) == 1)");
  });

  it("reads the covering fact from one conjunct of a conjunction", () => {
    const text = simplify("(ND.count(x) > 0 && !(Dests.count(x) > 0))", "(ND.count(x) > 0 && ND.at(x) == 1)");
    expect(guards(text)[1]).toBe("(ND.at(x) == 1)");
  });

  it("drops `== 0 ||` only at the start of its group: after && it binds the other way", () => {
    const text = simplify("a.count(x) > 0", "(q && a.count(x) == 0 || r)");
    expect(guards(text)[1]).toBe("(q && a.count(x) == 0 || r)");
  });

  it("does not match a longer container name that merely ends the same way", () => {
    const text = simplify("Tbl.count(x) > 0", "(floodTbl.count(x) > 0 && floodTbl.at(x) == 1)");
    expect(guards(text)[1]).toBe("(floodTbl.count(x) > 0 && floodTbl.at(x) == 1)");
  });

  it("a statement between two guards ends the chain", () => {
    const text = simplifyGuardText(method(guard("a.count(x) > 0"), "    a.erase(x);\n", guard("(a.count(x) > 0 && a.at(x) == 1)"))).text;
    expect(guards(text)[1]).toBe("(a.count(x) > 0 && a.at(x) == 1)");
  });

  it("a comment between two guards does not", () => {
    const text = simplifyGuardText(method(guard("a.count(x) > 0"), "    // note\n", guard("(a.count(x) > 0 && a.at(x) == 1)"))).text;
    expect(guards(text)[1]).toBe("(a.at(x) == 1)");
  });

  it("the facts of one method do not carry into the next", () => {
    const two = method(guard("a.count(x) > 0")) + method(guard("(a.count(x) > 0 && a.at(x) == 1)"));
    expect(guards(simplifyGuardText(two).text)[1]).toBe("(a.count(x) > 0 && a.at(x) == 1)");
  });
});

describe("B: a null test after the pointer was already used", () => {
  it("drops it after a guard that dereferences pktOf(p) first thing", () => {
    const out = guards(simplify("x == pktOf(pkt)->getInitialSrcAddr()", "(pktOf(pkt) != nullptr && des == pktOf(pkt)->getFinalDestAddr())"));
    expect(out[1]).toBe("(des == pktOf(pkt)->getFinalDestAddr())");
  });

  it("drops it after a guard that holds pktOf(p) != nullptr as a conjunct", () => {
    const out = guards(simplify("(live.count(pkt) > 0 && pktOf(pkt) != nullptr && pktOf(pkt)->getFwdrAddr() == x)",
      "(pktOf(pkt) != nullptr && CONTROL.count(static_cast<int>(pktOf(pkt)->getType())) > 0)"));
    expect(out[1]).toBe("(CONTROL.count(static_cast<int>(pktOf(pkt)->getType())) > 0)");
  });

  it("keeps it when the guard itself is the first use", () => {
    const g = "(pktOf(pkt) != nullptr && des == pktOf(pkt)->getFinalDestAddr())";
    expect(guards(simplify(g))[0]).toBe(g);
  });

  it("keeps it when the earlier dereference sits behind an && or an ||", () => {
    const later = "(pktOf(pkt) != nullptr && pktOf(pkt)->getType() == 1)";
    expect(guards(simplify("(live.count(pkt) > 0 && pktOf(pkt)->getX() == 1)", later))[1]).toBe(later);
    expect(guards(simplify("(a || pktOf(pkt)->getX() == 1)", later))[1]).toBe(later);
  });

  it("keeps it when the earlier guard used another packet, in either direction", () => {
    const q = "(pktOf(q) != nullptr && pktOf(q)->getType() == 1)";
    expect(guards(simplify("x == pktOf(pkt)->getInitialSrcAddr()", q))[1]).toBe(q);
    const pkt = "(pktOf(pkt) != nullptr && pktOf(pkt)->getType() == 1)";
    expect(guards(simplify("x == pktOf(q)->getInitialSrcAddr()", pkt))[1]).toBe(pkt);
  });

  it("keeps it when the earlier use is a LATER guard", () => {
    const first = "(pktOf(pkt) != nullptr && pktOf(pkt)->getType() == 1)";
    expect(guards(simplify(first, "x == pktOf(pkt)->getInitialSrcAddr()"))[0]).toBe(first);
  });
});

describe("the pass is exact about what it did", () => {
  it("reports each removed check, and a second run finds nothing", () => {
    const once = simplifyGuardText(method(
      guard("x == pktOf(pkt)->getInitialSrcAddr()"),
      guard("(pktOf(pkt) != nullptr && des == pktOf(pkt)->getFinalDestAddr())"),
      guard("a.count(x) > 0"),
      guard("(a.count(x) > 0 && a.at(x) == 1)"),
    ));
    expect(once.removed.map((r) => r.kind)).toEqual(["null", "domain"]);
    expect(simplifyGuardText(once.text).removed).toEqual([]);
  });

  it("leaves text with no guard chain alone", () => {
    const text = "void EbWsn::f() {\n    int a = 1;\n}\n";
    expect(simplifyGuardText(text)).toEqual({ text, removed: [] });
  });
});

describe("in the generated modules", () => {
  const files = loadProject("AppLayer");
  const cc = (version: 3 | 4, routing?: "flooding" | "aodv" | "dsr") =>
    generateMerged(files, undefined, version, undefined, true, routing).find((f) => f.path.endsWith(".cc"))!.content;

  for (const routing of ["flooding", "aodv", "dsr"] as const) {
    it(`structure 4 (${routing}) has no repeated check left, and the pass finds nothing more`, () => {
      expect(simplifyGuardText(cc(4, routing)).removed).toEqual([]);
    });

    const bodyOf = (text: string, name: string) => {
      const at = text.indexOf(`bool EbWsn::${name}(`);
      return text.slice(at, text.indexOf("\n}\n", at));
    };

    it(`structure 4 (${routing}): the first use of a packet pointer keeps its null test`, () => {
      // These guard chains reach pktOf(pkt) for the first time in the null-tested term.
      // (The flooding split has start_tx_controlPkt and receive_dup_controlPkt; every
      // routing has them, they are control events.)
      for (const name of ["receive_dup_controlPkt", "start_tx_controlPkt", "updateNbrCounters"])
        expect(bodyOf(cc(4, routing), name)).toContain("pktOf(pkt) != nullptr &&");
    });

    it(`structure 4 (${routing}): a creating event dereferences the packet in its second guard, so no null test is left`, () => {
      expect(bodyOf(cc(4, routing), "creatingDataPacket")).not.toContain("!= nullptr");
    });
  }

  it("structure 3 is left as it was measured (O1): the repeats are still there", () => {
    expect(simplifyGuardText(cc(3, "flooding")).removed.length).toBeGreaterThan(0);
  });
});
