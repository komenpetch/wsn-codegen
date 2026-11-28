import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";

// mediumCore's recognition of a network pair is deliberately wide: a copy-only
// pair (send_down copies pktFwdr/pktData onto wire copies and puts the packet on
// the channel; send_up restores nothing) is still a medium. A narrower
// recognition would send such an upload down the application branch.

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(HERE, "fixtures/networkPair/pM3net.bum");

describe("a copy-only network pair is recognised as a medium", () => {
  it("takes the network-protocol branch at structure 2", () => {
    let xml = readFileSync(FIXTURE, "utf8");
    const edits: [string, RegExp, number][] = [
      ["serialising deletes", /\s*<org\.eventb\.core\.action name="b[45]"[^>]*assignment="pkt(Fwdr|Data) ≔ \{pkt\} ⩤ pkt(Fwdr|Data)"\/>/g, 2],
      ["not-yet-live guards", /\s*<org\.eventb\.core\.guard name="g1[01]"[^>]*predicate="pkt ∉ dom\(pkt(Fwdr|Data)\)"[^>]*\/>/g, 2],
      ["restore actions", /\s*<org\.eventb\.core\.action name="b1[01]"[^>]*assignment="pkt(Fwdr|Data) ≔ pkt(Fwdr|Data) ∪ \{pkt ↦ (fwdr|data)\}"\/>/g, 2],
    ];
    for (const [what, re, n] of edits) {
      const hits = xml.match(re) ?? [];
      expect(hits.length, what).toBe(n);
      xml = xml.replace(re, "");
    }
    const files = generateMerged(
      [...loadProject("AppLayer"), { name: "pM3net.bum", xml }], undefined, 2);
    const h = files.find((f) => f.path.endsWith("EbWsn.h"))!.content;
    expect(h).toContain("class EbWsn : public NetworkProtocolBase");
  });
});
