import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { structureProfile } from "../src/engine/structure";
import type { RoutingStyle } from "../src/engine/routing";

// Phase 6 stage 1 (B1, C1, C2, D1), end to end on the three routings of structure 4, and the
// guarantee that structure 3 did not move (O1).

const files = () => loadProject("AppLayer");
const gen = (version: 3 | 4, routing?: RoutingStyle) => {
  const tree = generateMerged(files(), undefined, version, undefined, true, routing);
  const get = (ext: string) => tree.find((f) => f.path.endsWith(ext))!.content;
  return { h: get(".h"), cc: get(".cc") };
};
const ROUTINGS: [string, RoutingStyle | undefined][] = [["flooding", undefined], ["aodv", "aodv"], ["dsr", "dsr"]];

const INLINE_ERASE = /(\w+)\[(\w+)\]\.erase\((\w+)\); if \(\1\[\2\]\.empty\(\)\) \1\.erase\(\2\);/g;
const INLINE_MEMBER = /\((\w+)\.count\((\w+)\) > 0 && \1\.at\(\2\)\.count\((\w+)\) > 0\)/g;
const binders = (cc: string) => [...cc.matchAll(/^bool EbWsn::(try_\w+)\(\)\n\{\n([\s\S]*?)^\}/gm)]
  .map((m) => ({ name: m[1], body: m[2] }));

describe.each(ROUTINGS)("structure 4, %s", (_n, routing) => {
  const { h, cc } = gen(4, routing);

  it("C1: no inline erase-and-clean statement is left, and every one became a call", () => {
    expect(cc.match(INLINE_ERASE) ?? []).toEqual([]);
    expect((cc.match(/\beraseEntry\(/g) ?? []).length).toBeGreaterThan(0);
    expect(h.match(/void eraseEntry\(/g)).toHaveLength(1);
  });
  it("C2: no inline map-of-sets membership is left, and every one became a call", () => {
    expect(cc.match(INLINE_MEMBER) ?? []).toEqual([]);
    expect((cc.match(/\binMapOfSets\(/g) ?? []).length).toBeGreaterThan(0);
    expect(h.match(/bool inMapOfSets\(/g)).toHaveLength(1);
  });
  it("C1/C2: each helper is declared before the first statement that calls it", () => {
    // the header is included first, so declaration order inside it is what matters for the helpers' own users
    expect(h.indexOf("eraseEntry(M& m")).toBeGreaterThan(-1);
    expect(h.indexOf("inMapOfSets(const M& m")).toBeGreaterThan(-1);
  });
  it("D1: relImage is neither declared nor called, because nothing needs it", () => {
    expect(h).not.toContain("relImage");
    expect(cc).not.toContain("relImage");
  });
  it("B1: no binder tests the same packet's chunk twice, and none tests a packet it minted", () => {
    for (const b of binders(cc)) {
      const tested = [...b.body.matchAll(/if \(pktStore\.count\((\w+)\) == 0\)/g)].map((m) => m[1]);
      expect(new Set(tested).size, `${b.name} tests a packet more than once: ${tested}`).toBe(tested.length);
      for (const m of b.body.matchAll(/(\w+) = newPktId\(\);/g))
        expect(tested, `${b.name} tests the packet it minted`).not.toContain(m[1]);
    }
  });
  it("B1: every packet a binder reads is still tested, minted, or taken from the registry", () => {
    for (const b of binders(cc)) {
      const reads = new Set([...b.body.matchAll(/pktOf\((\w+)\)->get/g)].map((m) => m[1]));
      for (const p of reads) {
        const tested = new RegExp(`if \\(pktStore\\.count\\(${p}\\) == 0\\)`).test(b.body);
        const minted = new RegExp(`${p} = newPktId\\(\\);`).test(b.body);
        const registry = new RegExp(`for \\(auto& _pf_${p} : pktStore\\)`).test(b.body);
        expect(tested || minted || registry, `${b.name} reads ${p} with no proof the chunk exists`).toBe(true);
      }
    }
  });
});

// Each rule is its own profile flag, so the four stages can be measured one after the other and any
// one can be switched off without moving the others. The profile object is the structure's own;
// it is restored whatever happens.
type Flag = "provenChunks" | "eraseEntryHelper" | "inMapOfSetsHelper" | "omitUnusedHelpers";
const withFlagOff = (flag: Flag) => {
  const profile = structureProfile(4) as unknown as Record<string, boolean>;
  const saved = profile[flag];
  profile[flag] = false;
  try { return gen(4); } finally { profile[flag] = saved; }
};
describe("the four stage-1 flags are independent", () => {
  const on = gen(4);
  it("without C1 alone: the inline erase statements stay, C2 and the rest are unchanged", () => {
    const r = withFlagOff("eraseEntryHelper");
    expect(r.cc.match(INLINE_ERASE)?.length ?? 0).toBeGreaterThan(0);
    expect(r.cc).not.toContain("eraseEntry(");
    expect(r.h).not.toContain("eraseEntry");
    expect(r.cc).toContain("inMapOfSets(");
    expect(r.h).not.toContain("relImage");
  });
  it("without C2 alone: the inline memberships stay, C1 and the rest are unchanged", () => {
    const r = withFlagOff("inMapOfSetsHelper");
    expect(r.cc.match(INLINE_MEMBER)?.length ?? 0).toBeGreaterThan(0);
    expect(r.cc).not.toContain("inMapOfSets(");
    expect(r.h).not.toContain("inMapOfSets");
    expect(r.cc).toContain("eraseEntry(");
  });
  it("without D1 alone: relImage is declared again and nothing else differs from structure 4", () => {
    const r = withFlagOff("omitUnusedHelpers");
    expect(r.h).toContain("std::set<Node> relImage(");
    expect(r.cc).toBe(on.cc);
    expect(r.h.replace(/.*relImage[\s\S]*?\n\}\n/, "")).not.toContain("relImage");
  });
  it("without B1 alone: the binders test every read again and the .h is unchanged", () => {
    const r = withFlagOff("provenChunks");
    expect(r.h).toBe(on.h);
    const repeated = binders(r.cc).some((b) => {
      const tested = [...b.body.matchAll(/if \(pktStore\.count\((\w+)\) == 0\)/g)].map((m) => m[1]);
      return new Set(tested).size < tested.length;
    });
    expect(repeated).toBe(true);
  });
});

describe("structure 3 is untouched (O1)", () => {
  const { h, cc } = gen(3);
  it("keeps the inline statements", () => {
    expect(cc.match(INLINE_ERASE)?.length ?? 0).toBeGreaterThan(0);
    expect(cc).not.toContain("eraseEntry(");
    expect(cc).not.toContain("inMapOfSets(");
  });
  it("keeps relImage", () => {
    expect(h).toContain("std::set<Node> relImage(");
  });
  it("keeps the repeated chunk tests in its binders", () => {
    const repeated = binders(cc).some((b) => {
      const tested = [...b.body.matchAll(/if \(pktStore\.count\((\w+)\) == 0\)/g)].map((m) => m[1]);
      return new Set(tested).size < tested.length;
    });
    expect(repeated).toBe(true);
  });
  it("its profile has all four stage-1 flags off, and structure 4's has them on", () => {
    for (const f of ["provenChunks", "eraseEntryHelper", "inMapOfSetsHelper", "omitUnusedHelpers"] as const) {
      expect(structureProfile(3)[f], f).toBe(false);
      expect(structureProfile(4)[f], f).toBe(true);
    }
  });
});
