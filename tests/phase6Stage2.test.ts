import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { structureProfile } from "../src/engine/structure";
import type { RoutingStyle } from "../src/engine/routing";
import { inlineSharedGuards, withoutSharedDeclarations, withFlagsOff } from "./support/inlineSharedGuards";

// Phase 6 stage 2 (A1), end to end on the three routings of structure 4: shared guard runs are a MOVE, and
// structure 3 did not change (O1).

const files = () => loadProject("AppLayer");
const gen = (version: 3 | 4, routing?: RoutingStyle) => {
  const tree = generateMerged(files(), undefined, version, undefined, true, routing);
  const get = (ext: string) => tree.find((f) => f.path.endsWith(ext))!.content;
  return { h: get(".h"), cc: get(".cc") };
};
const ROUTINGS: [string, RoutingStyle | undefined][] = [["flooding", undefined], ["aodv", "aodv"], ["dsr", "dsr"]];
const helpers = (cc: string) => [...cc.matchAll(/^bool EbWsn::(sharedGuards_\w+)\(/gm)].map((m) => m[1]);

describe.each(ROUTINGS)("structure 4, %s", (_n, routing) => {
  const on = gen(4, routing);
  const off = withFlagsOff(["sharedGuardRuns"], () => gen(4, routing));

  it("shares guard runs, each with a definition, a declaration and at least two callers", () => {
    const hs = helpers(on.cc);
    expect(hs.length).toBeGreaterThanOrEqual(4);
    for (const h of hs) {
      expect(on.h, `${h} declared`).toContain(`bool ${h}(`);
      expect((on.cc.match(new RegExp(`if \\(!${h}\\(`, "g")) ?? []).length, `${h} callers`).toBeGreaterThanOrEqual(2);
    }
  });
  it("is exactly a move: putting every helper's guards back gives the module built without A1, byte for byte", () => {
    expect(inlineSharedGuards(on.cc)).toBe(off.cc);
    expect(withoutSharedDeclarations(on.h)).toBe(off.h);
  });
  it("every guard in a helper carries the Event-B clause it translates", () => {
    for (const m of on.cc.matchAll(/^bool EbWsn::sharedGuards_\w+\([^)]*\) \{\n([\s\S]*?)\n {4}return true;\n\}/gm)) {
      const lines = m[1].split("\n");
      lines.forEach((l, i) => {
        if (l.startsWith("    if (!("))
          expect(lines[i - 1], `the guard ${l.trim()}`).toMatch(/^ {4}\/\/ Event-B: \S/);
      });
    }
  });
  it("each helper names its events and what each refines, and each call names the helper and the other events", () => {
    for (const h of helpers(on.cc)) {
      const at = on.cc.indexOf(`bool EbWsn::${h}(`);
      const head = on.cc.slice(on.cc.lastIndexOf("\n\n", at), at);
      expect(head, h).toMatch(/\/\/ Guards shared by .+: the same \d+ Event-B guards, in the same order, in each of them\./);
      expect(head, h).toMatch(/\/\/ Event-B refinement: .+ refines /);
    }
    for (const m of on.cc.matchAll(/^ {4}\/\/ The next (\d+) guards are shared with ([^\n]+): see (sharedGuards_\w+)\.\n {4}if \(!\3\(/gm))
      expect(helpers(on.cc)).toContain(m[3]);
  });
  it("a helper is declared in the same access section as the event declared right after it", () => {
    const accessAt = (at: number) => [...on.h.slice(0, at).matchAll(/^ {2}(public|protected|private):/gm)].pop()![1];
    for (const name of helpers(on.cc)) {
      const declAt = on.h.indexOf(`bool ${name}(`);
      const after = on.h.slice(declAt + 1).search(/^ *bool \w+\(/m);
      expect(after, name).toBeGreaterThanOrEqual(0);
      expect(accessAt(declAt), name).toBe(accessAt(declAt + 1 + after));
    }
  });
  it("the helpers add functions but no event: every event method is still there with the guards it stated", () => {
    const names = (cc: string) => [...cc.matchAll(/^bool EbWsn::(\w+)\(/gm)].map((m) => m[1]).filter((n) => !n.startsWith("sharedGuards_"));
    expect(names(on.cc)).toEqual(names(off.cc));
  });
});

describe("structure 4 with A1, flooding: the shared runs", () => {
  const { cc } = gen(4);
  it("are the ones the Event-B refinement gives", () => {
    expect(helpers(cc)).toEqual(["sharedGuards_creatingDataPacket", "sharedGuards_start_tx", "sharedGuards_create_routePkt", "sharedGuards_receive_controlPkt"]);
    expect(cc).toContain("// Guards shared by creatingDataPacket, creatingControlPacket, create_dataPkt: the same 6 Event-B guards");
    expect(cc).toContain("// Event-B refinement: creatingDataPacket refines creatingPkt; creatingControlPacket refines creatingPkt; create_dataPkt refines creatingPkt, creatingDataPacket.");
    expect(cc).toContain("// Guards shared by start_tx, start_tx_controlPkt, start_tx_dataPkt_bct, start_tx_dataPkt_fwd: the same 4 Event-B guards");
    expect(cc).toContain("// Guards shared by create_routePkt, create_beaconPkt: the same 7 Event-B guards");
    // the Event-B clause above each guard is the model's own text, not the C++ restated
    expect(cc).toContain("    // Event-B: x ↦ pkt ∉ ndBuff\n    if (!(ndBuff.count({x, pkt}) == 0))");
    expect(cc).toContain("    // Event-B: pkt ∉ floodTbl(x)\n    if (!((floodTbl.at(x).count(pkt) == 0)))");
    expect(cc).toContain("    // Event-B: pkt ↦ nb ∈ ctlNeighbours\n    if (!(inMapOfSets(ctlNeighbours, pkt, nb)))");
    expect(cc).toContain("// Guards shared by receive_controlPkt, receive_dataPkt: the same 10 Event-B guards");
  });
  it("do not join events that merely start alike: finish_tx_pkt and final_tx_pkt are not related by refinement", () => {
    expect(cc).not.toContain("sharedGuards_finish_tx_pkt");
  });
});

describe("structure 3 is untouched (O1)", () => {
  it("has no shared guard runs, and its profile has the flag off where structure 4's is on", () => {
    expect(gen(3).cc).not.toContain("sharedGuards_");
    expect(gen(3).h).not.toContain("sharedGuards_");
    expect(structureProfile(3).sharedGuardRuns).toBe(false);
    expect(structureProfile(4).sharedGuardRuns).toBe(true);
  });
});
