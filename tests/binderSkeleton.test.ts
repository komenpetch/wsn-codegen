import { describe, it, expect } from "vitest";
import { convertBinder, uniformBinders, helperText, FIRED_MEMBER } from "../src/engine/binderSkeleton";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { structureProfile } from "../src/engine/structure";
import type { GeneratedTree } from "../src/engine/types";
import type { RoutingStyle } from "../src/engine/routing";
import { withFlagsOff } from "./support/inlineSharedGuards";

// Phase 6 stage 3, B3: the scheduler's binders written on one skeleton. The text of each binder shape is the
// scheduler's own (copied from the generated module); what the converted binder DOES is tested by running
// both on every small state in binderSkeletonRuns.test.ts.

const SEND_DOWN = `    for (auto& _pr_x_pkt : sentDown) {
    Node x = _pr_x_pkt.first;
    PktId pkt = _pr_x_pkt.second;
    if (pktStore.count(pkt) == 0) { continue; }
    int fwdr = pktOf(pkt)->getFwdrAddr();
    if (sendDown(x, pkt, fwdr, data)) { firedCount["send_down"]++; return true; }
    }
    return false;`;
const FINAL = `    for (auto& _e_pkt : pktStore) {
    PktId pkt = _e_pkt.first;
    if (final_tx_pkt(pkt)) { firedCount["final_tx_pkt"]++; return true; }
    }
    return false;`;
const RECEIVE = `    for (auto& _ms_pkt_nb : ctlNeighbours) {
    PktId pkt = _ms_pkt_nb.first;
    for (Node nb : _ms_pkt_nb.second) {
    if (pktStore.count(pkt) == 0) { continue; }
    Node f = deliveredBy.count(pkt) > 0 ? deliveredBy.at(pkt) : pktOf(pkt)->getFwdrAddr();
    if (receive_controlPkt(nb, pkt, f)) { firedCount["receive_controlPkt"]++; return true; }
    }
    }
    return false;`;
const UPDATE = `    for (auto& _pr_x_y : updateNbrs) {
    Node x = _pr_x_y.first;
    Node y = _pr_x_y.second;
    for (auto& _pf_pkt : pktStore) {
    if (_pf_pkt.second == nullptr || _pf_pkt.second->getFwdrAddr() != x) continue;
    int pkt = _pf_pkt.first;
    if (lastSeqno.count({y, x}) == 0) { continue; }
    if (updateNbrCounters(x, y, pkt)) { firedCount["update_nbr"]++; return true; }
    }
    }
    return false;`;
const CREATE = `    for (Node x : ND) {
    if (Dests.count(x) > 0) continue;
    PktId pkt = newPktId();
    if (routeSeqNo.count(x) == 0) { pktStore.erase(pkt); continue; }
    if (create_routePkt(x, pkt)) { firedCount["create_routePkt"]++; return true; }
    pktStore.erase(pkt);
    }
    return false;`;
const lines = (t: string) => t.split("\n");
const conv = (t: string, indent = "    ") => convertBinder(lines(t), indent);

describe("convertBinder: the shapes it converts", () => {
  it("a pair-set loop with a filter and a read", () => {
    const r = conv(SEND_DOWN)!;
    expect(r.lines).toEqual([
      "    return forEachPair(sentDown, [&](Node x, PktId pkt) {",
      "        if (pktStore.count(pkt) == 0) { return false; }",
      "        int fwdr = pktOf(pkt)->getFwdrAddr();",
      '        return fired("send_down", sendDown(x, pkt, fwdr, data));',
      "    });",
    ]);
    expect([...r.helpers]).toEqual(["forEachPair"]);
  });
  it("a registry loop", () => {
    expect(conv(FINAL)!.lines).toEqual([
      "    return forEachKey(pktStore, [&](PktId pkt) {",
      '        return fired("final_tx_pkt", final_tx_pkt(pkt));',
      "    });",
    ]);
  });
  it("a map-of-sets loop: its two loops are one helper", () => {
    const r = conv(RECEIVE)!;
    expect(r.lines[0]).toBe("    return forEachMember(ctlNeighbours, [&](PktId pkt, Node nb) {");
    expect(r.lines).toContain("        Node f = deliveredBy.count(pkt) > 0 ? deliveredBy.at(pkt) : pktOf(pkt)->getFwdrAddr();");
    expect(r.lines).toContain('        return fired("receive_controlPkt", receive_controlPkt(nb, pkt, f));');
    expect(r.lines.at(-1)).toBe("    });");
  });
  it("a converted loop around a loop of another kind: the inner loop stays as emitted, with its own continue and its own fire", () => {
    const r = conv(UPDATE)!;
    expect(r.lines).toEqual([
      "    return forEachPair(updateNbrs, [&](Node x, Node y) {",
      "        for (auto& _pf_pkt : pktStore) {",
      "        if (_pf_pkt.second == nullptr || _pf_pkt.second->getFwdrAddr() != x) continue;",
      "        int pkt = _pf_pkt.first;",
      "        if (lastSeqno.count({y, x}) == 0) { continue; }",
      '        if (updateNbrCounters(x, y, pkt)) { firedCount["update_nbr"]++; return true; }',
      "        }",
      "        return false;",
      "    });",
    ]);
  });
  it("the label given to fired is the Event-B label even where the method has another name", () => {
    const t = FINAL.replace("final_tx_pkt(pkt)", "finalTx(pkt)");
    expect(conv(t)!.lines).toContain('        return fired("final_tx_pkt", finalTx(pkt));');
  });
  it("a bare `continue` filter is converted too", () => {
    const t = SEND_DOWN.replace("if (pktStore.count(pkt) == 0) { continue; }", "if (pktStore.count(pkt) == 0) continue;");
    expect(conv(t)!.lines).toContain("        if (pktStore.count(pkt) == 0) { return false; }");
  });
  it("the indentation follows the place the binder is written at", () => {
    expect(conv(FINAL, "            ")!.lines[0]).toBe("            return forEachKey(pktStore, [&](PktId pkt) {");
  });
});

describe("convertBinder: what it leaves alone", () => {
  it("a binder that mints a packet (the rollback must run on the candidate it rejects)", () => {
    expect(conv(CREATE)).toBeNull();
  });
  it("a binder that mints a packet inside a loop it does know (the rejected candidate's packet must be erased)", () => {
    const minting = `    for (auto& _pr_x_pkt : ndBuff) {
    Node x = _pr_x_pkt.first;
    PktId pkt = _pr_x_pkt.second;
    PktId fresh = newPktId();
    if (seq.count(x) == 0) { pktStore.erase(fresh); continue; }
    if (ev(x, pkt, fresh)) { firedCount["ev"]++; return true; }
    pktStore.erase(fresh);
    }
    return false;`;
    expect(conv(minting)).toBeNull();
  });
  it("a loop it does not know", () => {
    expect(conv(`    for (Node x : ND) {\n    if (ev(x)) { firedCount["ev"]++; return true; }\n    }\n    return false;`)).toBeNull();
  });
  it("a statement that is neither a declaration nor a filter", () => {
    expect(conv(SEND_DOWN.replace("    int fwdr", "    counter++;\n    int fwdr"))).toBeNull();
    expect(conv(SEND_DOWN.replace("    int fwdr", "    if (x > 3) { return false; }\n    int fwdr"))).toBeNull();
    expect(conv(SEND_DOWN.replace("    int fwdr", "    break;\n    int fwdr"))).toBeNull();
  });
  it("a statement before the first loop", () => {
    expect(conv(`    int n = 3;\n${SEND_DOWN}`)).toBeNull();
  });
  it("a fire line that is not last, or is not the counted form", () => {
    expect(conv(SEND_DOWN.replace('{ firedCount["send_down"]++; return true; }', '{ return true; }'))).toBeNull();
    expect(conv(SEND_DOWN.replace("    }\n    return false;", "    int tail = 1;\n    }\n    return false;"))).toBeNull();
  });
  it("closers that do not match the loops", () => {
    expect(conv(SEND_DOWN.replace("    }\n    return false;", "    return false;"))).toBeNull();
    expect(conv(SEND_DOWN.replace("    }\n    return false;", "    }\n    }\n    return false;"))).toBeNull();
  });
  it("a binder with no final return false", () => {
    expect(conv(SEND_DOWN.replace("    return false;", "    return true;"))).toBeNull();
  });
  it("a pair loop whose bindings do not match its names", () => {
    expect(conv(SEND_DOWN.replace("Node x = _pr_x_pkt.first;", "Node z = _pr_x_pkt.first;"))).toBeNull();
  });
});

describe("uniformBinders", () => {
  const cc = (binders: string[]) => binders.join("\n");
  const method = (name: string, body: string) => `bool EbWsn::${name}()\n{\n${body}\n}\n`;
  const HEADER = "template<class R> bool inRan(const R& r, PktId y) {\n  return true;\n}\nclass EbWsn {\n    std::map<std::string, long> firedCount;\n    bool try_x();\n};\n";
  const tree = (...binders: string[]): GeneratedTree => [
    { path: "EbWsn.h", content: HEADER }, { path: "EbWsn.cc", content: cc(binders) },
  ];
  const text = (t: GeneratedTree, ext: string) => t.find((f) => f.path.endsWith(ext))!.content;

  it("converts the try_ methods and declares only the helpers they use, and `fired` once beside firedCount", () => {
    const r = uniformBinders(tree(method("try_send_down", SEND_DOWN), method("try_final_tx_pkt", FINAL)));
    expect(r.converted).toEqual(["try_send_down", "try_final_tx_pkt"]);
    const h = text(r.tree, ".h");
    expect(h).toContain(helperText("forEachPair"));
    expect(h).toContain(helperText("forEachKey"));
    expect(h).not.toContain("forEachMember");
    expect(h.match(/bool fired\(/g)).toHaveLength(1);
    expect(h.indexOf(FIRED_MEMBER)).toBeGreaterThan(h.indexOf("firedCount;"));
    expect(h.indexOf("forEachPair")).toBeLessThan(h.indexOf("template<class R> bool inRan"));
  });
  it("converts the binder the arrival runs inline, keeping its `_any |=` ends", () => {
    const inline = `        _any |= [&]() -> bool {\n${UPDATE.split("\n").map((l) => `        ${l}`).join("\n")}\n        }();\n`;
    const r = uniformBinders(tree(`void EbWsn::f() {\n${inline}}\n`));
    expect(r.converted).toEqual(["inline"]);
    const t = text(r.tree, ".cc");
    expect(t).toContain("        _any |= [&]() -> bool {\n            return forEachPair(updateNbrs, [&](Node x, Node y) {");
    expect(t).toContain("        }();");
  });
  it("leaves a creating binder byte for byte, and converts the rest around it", () => {
    const create = method("try_create_routePkt", CREATE);
    const r = uniformBinders(tree(create, method("try_final_tx_pkt", FINAL)));
    expect(r.converted).toEqual(["try_final_tx_pkt"]);
    expect(text(r.tree, ".cc")).toContain(create);
  });
  it("a module with nothing to convert is returned as it is", () => {
    const t = tree(method("try_create_routePkt", CREATE));
    expect(uniformBinders(t).tree).toBe(t);
  });
  it("is idempotent", () => {
    const once = uniformBinders(tree(method("try_send_down", SEND_DOWN)));
    expect(uniformBinders(once.tree).converted).toEqual([]);
  });
  it("refuses rather than leave helpers undeclared when the header has no anchor", () => {
    const t: GeneratedTree = [{ path: "EbWsn.h", content: "class EbWsn {};\n" }, { path: "EbWsn.cc", content: method("try_send_down", SEND_DOWN) }];
    expect(() => uniformBinders(t)).toThrow(/uniformBinders/);
  });
});

describe("the helper text", () => {
  it("stops at the first true and returns false when none is, and walks each container front to back", () => {
    for (const name of ["forEachPair", "forEachKey", "forEachMember"] as const) {
      const h = helperText(name);
      expect(h, name).toContain("return true;");
      expect(h, name).toMatch(/return false;\n\}$/);
      expect(h, name).toContain("const auto& e");
    }
    expect(helperText("forEachMember")).toContain("for (const auto& v : e.second)");
    expect(FIRED_MEMBER).toContain("if (ok) firedCount[label]++; return ok;");
  });
});

// ── the real output, all three routings ─────────────────────────────────────────────────────────────
const files = () => loadProject("AppLayer");
const gen = (version: 3 | 4, routing?: RoutingStyle) => {
  const tree = generateMerged(files(), undefined, version, undefined, true, routing);
  return { h: tree.find((f) => f.path.endsWith(".h"))!.content, cc: tree.find((f) => f.path.endsWith(".cc"))!.content };
};
const binders = (cc: string) => [...cc.matchAll(/^bool EbWsn::(try_\w+)\(\)\n\{\n([\s\S]*?)^\}/gm)].map((m) => ({ name: m[1], body: m[2] }));
// what a binder calls and counts, whichever way it is written
const callsOf = (body: string) => [...body.matchAll(/(?:if \(|return fired\("\w+", )(\w+)\(([^;{}]*?)\)\)?(?: \{ firedCount|;)/g)].map((m) => `${m[1]}(${m[2]})`);
const labelsOf = (body: string) => [...body.matchAll(/firedCount\["(\w+)"\]\+\+|fired\("(\w+)"/g)].map((m) => m[1] ?? m[2]);

describe.each([["flooding", undefined], ["aodv", "aodv"], ["dsr", "dsr"]] as [string, RoutingStyle | undefined][])("structure 4, %s", (_n, routing) => {
  const on = gen(4, routing);
  const off = withFlagsOff(["binderSkeleton"], () => gen(4, routing));
  it("every binder that does not mint a packet is on the skeleton, and the creating binders are as they were", () => {
    for (const b of binders(on.cc)) {
      const before = binders(off.cc).find((x) => x.name === b.name)!;
      if (before.body.includes("pktStore.erase")) expect(b.body, b.name).toBe(before.body);
      else {
        expect(b.body, b.name).toMatch(/return forEach(Pair|Key|Member)\(/);
        expect(b.body, b.name).not.toMatch(/firedCount\[/);
        expect(b.body, b.name).not.toMatch(/^\s*for \(auto& _(pr|e|ms)_/m);
      }
    }
  });
  it("the same binders exist, each calls the same event method with the same arguments and counts under the same Event-B label", () => {
    const names = (cc: string) => binders(cc).map((b) => b.name);
    expect(names(on.cc)).toEqual(names(off.cc));
    for (const b of binders(off.cc)) {
      const after = binders(on.cc).find((x) => x.name === b.name)!;
      expect(callsOf(b.body).length, `${b.name}: the check must find the call`).toBe(1);
      expect(callsOf(after.body), b.name).toEqual(callsOf(b.body));
      expect(labelsOf(after.body), b.name).toEqual(labelsOf(b.body));
      expect(labelsOf(b.body).length, b.name).toBe(1);
    }
  });
  it("the inline binder in the delivery fixpoint is converted and keeps its position in the round", () => {
    const round = (cc: string) => [...cc.matchAll(/^ {8}_any \|= (try_\w+)\(\);|^ {8}_any \|= (\[&\]\(\) -> bool \{)/gm)].map((m) => m[1] ?? "inline");
    expect(round(on.cc)).toEqual(round(off.cc));
    expect(on.cc).toContain("return forEachPair(updateNbrs, [&](Node x, Node y) {");
    expect(off.cc).not.toContain("forEachPair");
  });
  it("only the helpers in use are declared, once each", () => {
    for (const h of ["forEachPair", "forEachKey", "forEachMember"])
      expect(on.h.match(new RegExp(`bool ${h}\\(`, "g")), h).toHaveLength(1);
    expect(on.h.match(/bool fired\(/g)).toHaveLength(1);
    expect(off.h).not.toContain("forEachPair");
  });
  it("nothing but the binders and the header's helpers changed", () => {
    const strip = (cc: string) => binders(cc).reduce((t, b) => t.replace(b.body, ""), cc)
      .replace(/^ {8}_any \|= \[&\]\(\) -> bool \{\n[\s\S]*?\n {8}\}\(\);$/gm, "");
    expect(strip(on.cc)).toBe(strip(off.cc));
  });
});

describe("structure 3 is untouched (O1)", () => {
  it("keeps its raw binders and has the flag off where structure 4's is on", () => {
    const s3 = gen(3);
    expect(s3.cc).not.toContain("forEachPair");
    expect(s3.h).not.toContain("forEachPair");
    expect(s3.cc).toMatch(/for \(auto& _pr_x_pkt : sentDown\)/);
    expect(structureProfile(3).binderSkeleton).toBe(false);
    expect(structureProfile(4).binderSkeleton).toBe(true);
  });
});
