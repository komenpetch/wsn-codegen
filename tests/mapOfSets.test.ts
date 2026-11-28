import { describe, it, expect } from "vitest";
import { mapOfSetsHelpers, ERASE_ENTRY_HELPER, IN_MAP_OF_SETS_HELPER } from "../src/engine/mapOfSets";
import type { GeneratedTree } from "../src/engine/types";

// Phase 6 stage 1, C1 (erase an element of a map of sets, cleaning an empty entry) and C2
// (membership in a map of sets) written as one helper call each. The statements are matched by
// their exact text with the three identifiers required to agree; anything else is left alone.

const ANCHOR = "template<class R> bool inRan(const R& r, PktId y) {";
const HEADER = `// header\n${ANCHOR}\n  return true;\n}\nclass EbWsn {};\n`;
const mk = (cc: string, header = HEADER): GeneratedTree => [
  { path: "EbWsn.h", content: header }, { path: "EbWsn.cc", content: cc },
];
const cc = (t: GeneratedTree) => t.find((f) => f.path.endsWith(".cc"))!.content;
const hh = (t: GeneratedTree) => t.find((f) => f.path.endsWith(".h"))!.content;

const ERASE = "    ctlNeighbours[pkt].erase(nb); if (ctlNeighbours[pkt].empty()) ctlNeighbours.erase(pkt);";
const MEMBER = "    if (!((ctlNeighbours.count(pkt) > 0 && ctlNeighbours.at(pkt).count(nb) > 0)))";

describe("C1: the erase-and-clean statement", () => {
  it("becomes eraseEntry(F, k, v) and the helper is declared", () => {
    const r = mapOfSetsHelpers(mk(`void f() {\n${ERASE}\n}\n`));
    expect(r.erases).toBe(1);
    expect(cc(r.tree)).toContain("    eraseEntry(ctlNeighbours, pkt, nb);");
    expect(cc(r.tree)).not.toContain(".empty())");
    expect(hh(r.tree)).toContain(ERASE_ENTRY_HELPER);
    expect(hh(r.tree).indexOf(ERASE_ENTRY_HELPER)).toBeLessThan(hh(r.tree).indexOf(ANCHOR));
  });
  it("rewrites every site and declares the helper once", () => {
    const r = mapOfSetsHelpers(mk(`${ERASE}\n${ERASE.replace(/ctlNeighbours/g, "other").replace(/pkt/g, "k")}\n`));
    expect(r.erases).toBe(2);
    expect(hh(r.tree).match(/void eraseEntry\(/g)).toHaveLength(1);
  });
  it("leaves a statement whose three identifiers do not agree", () => {
    const odd = [
      "    A[k].erase(v); if (B[k].empty()) A.erase(k);",    // the emptiness test is on another map
      "    A[k].erase(v); if (A[j].empty()) A.erase(k);",    // another key
      "    A[k].erase(v); if (A[k].empty()) A.erase(j);",    // erases another key
      "    A[k].erase(v);",                                   // no clean-up: a different statement
      "    obj.A[k].erase(v); if (obj.A[k].empty()) obj.A.erase(k);",   // a member of another object
      "    A[k].erase(v); if (A[k].empty()) B.erase(k);",    // the entry erased is in another map
      "    obj.A[k].erase(v); if (A[k].empty()) A.erase(k);",   // erases from another object's map, tests this one
    ].join("\n");
    const r = mapOfSetsHelpers(mk(`${odd}\n`));
    expect(r.erases).toBe(0);
    expect(cc(r.tree)).toBe(`${odd}\n`);
    expect(hh(r.tree)).toBe(HEADER);
  });
});

describe("C2: the membership test", () => {
  it("becomes inMapOfSets(F, k, v) with the surrounding guard intact", () => {
    const r = mapOfSetsHelpers(mk(`${MEMBER}\n        return false;\n`));
    expect(r.members).toBe(1);
    expect(cc(r.tree)).toBe("    if (!(inMapOfSets(ctlNeighbours, pkt, nb)))\n        return false;\n");
    expect(hh(r.tree)).toContain(IN_MAP_OF_SETS_HELPER);
  });
  it("rewrites a membership that is a conjunct of a longer guard", () => {
    const r = mapOfSetsHelpers(mk("x = (a > 0 && (M.count(k) > 0 && M.at(k).count(v) > 0));\n"));
    expect(cc(r.tree)).toBe("x = (a > 0 && inMapOfSets(M, k, v));\n");
  });
  it("leaves forms that are not the same test", () => {
    const odd = [
      "(M.count(k) > 0 && N.at(k).count(v) > 0)",     // two different maps
      "(M.count(k) > 0 && M.at(j).count(v) > 0)",     // two different keys
      "(M.count(k) > 0 && M.at(k).count(v) == 0)",    // asks absence, not membership
      "(M.count(k) > 0 && M.at(k) == v)",             // a function, not a map of sets
      "(M.count(k) == 0 || M.at(k).count(v) == 0)",   // the negated form (no site in any module today)
      "M.count(k) > 0 && M.at(k).count(v) > 0",       // not parenthesised as the catalog writes it
    ].join("\n");
    const r = mapOfSetsHelpers(mk(`${odd}\n`));
    expect(r.members).toBe(0);
    expect(cc(r.tree)).toBe(`${odd}\n`);
  });
});

describe("helpers are declared only for the calls that were written", () => {
  it("none for a module with no site", () => {
    const t = mk("void f() {}\n");
    const r = mapOfSetsHelpers(t);
    expect(r.tree).toBe(t);
    expect(hh(r.tree)).toBe(HEADER);
  });
  it("only the erase helper when only an erase site exists", () => {
    const h = hh(mapOfSetsHelpers(mk(`${ERASE}\n`)).tree);
    expect(h).toContain("eraseEntry");
    expect(h).not.toContain("inMapOfSets");
  });
  it("only the membership helper when only a membership site exists", () => {
    const h = hh(mapOfSetsHelpers(mk(`${MEMBER}\n`)).tree);
    expect(h).toContain("inMapOfSets");
    expect(h).not.toContain("eraseEntry");
  });
  it("each can be switched off on its own", () => {
    const both = mk(`${ERASE}\n${MEMBER}\n`);
    const noErase = mapOfSetsHelpers(both, { erase: false });
    expect(noErase.erases).toBe(0);
    expect(cc(noErase.tree)).toContain(".erase(nb); if (");
    expect(hh(noErase.tree)).not.toContain("eraseEntry");
    const noMember = mapOfSetsHelpers(both, { member: false });
    expect(noMember.members).toBe(0);
    expect(cc(noMember.tree)).toContain("ctlNeighbours.count(pkt) > 0 && ");
    expect(hh(noMember.tree)).not.toContain("inMapOfSets");
  });
  it("is idempotent: a second run finds nothing to rewrite", () => {
    const once = mapOfSetsHelpers(mk(`${ERASE}\n${MEMBER}\n`));
    const twice = mapOfSetsHelpers(once.tree);
    expect(twice.erases + twice.members).toBe(0);
    expect(twice.tree).toBe(once.tree);
  });
  it("refuses rather than leave a call with no helper behind", () => {
    expect(() => mapOfSetsHelpers(mk(`${ERASE}\n`, "// a header without the anchor\n"))).toThrow(/mapOfSetsHelpers/);
  });
});

// The helpers' behaviour is the equivalence claim, so it is stated here as the code the module
// will contain and checked by the C++ driver in scratch/ccn_reduction_2026-11-23/phase6/stage1
// (an exhaustive comparison with the inline statements over small maps: empty map, absent key,
// present key, empty set, repeated operations).
describe("the helper text", () => {
  it("looks the key up once, never inserts and never throws", () => {
    expect(ERASE_ENTRY_HELPER).toContain("m.find(k)");
    expect(ERASE_ENTRY_HELPER).toContain("if (it == m.end()) return;");
    expect(ERASE_ENTRY_HELPER).not.toContain("m[k]");
    expect(IN_MAP_OF_SETS_HELPER).toContain("m.find(k)");
    expect(IN_MAP_OF_SETS_HELPER).not.toContain(".at(");
    expect(IN_MAP_OF_SETS_HELPER).not.toContain("m[k]");
  });
});
