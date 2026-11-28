import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { splitArrival } from "../src/engine/arrivalSplit";

// Structure 4's arrival (`handleLowerPacket(Packet *)`) did six jobs in one body:
// tell model frames from others, drop the node's own echoes, learn the sender's
// address, copy the wire fields into the local packet, stage the medium and run
// send_up (rolling back if it declines), and dispatch by type. Its CCN was 23 to
// 28. The split moves four of those jobs, statement for statement and in the same
// order, into one helper each; the arrival keeps the frame test, the calls and the
// dispatch. Structure 3 keeps its arrival as measured (O1).
const files = () => loadProject("AppLayer");
const cc = (version: 3 | 4, routing?: "flooding" | "aodv" | "dsr") =>
  generateMerged(files(), undefined, version, undefined, true, routing).find((f) => f.path.endsWith(".cc"))!.content;
const h = (version: 3 | 4, routing?: "flooding" | "aodv" | "dsr") =>
  generateMerged(files(), undefined, version, undefined, true, routing).find((f) => f.path.endsWith(".h"))!.content;

// The body of `void EbWsn::<name>(...)`, up to the first `}` in column 0.
const bodyOf = (text: string, signature: string): string => {
  const at = text.indexOf(signature);
  if (at < 0) return "";
  return text.slice(at, text.indexOf("\n}\n", at) + 3);
};
const ARRIVAL = "void EbWsn::handleLowerPacket(Packet *packet) {";
const HELPERS = [
  "bool EbWsn::isOwnEcho(Packet *packet) {",
  "void EbWsn::learnSenderAddress(Packet *packet, Node _f) {",
  "void EbWsn::copyWireToLocal(PktId _pkt, const PPkt *_wire) {",
  "void EbWsn::deliverToModel(Node _f, PktId _pkt, const PPkt *_wire) {",
];

describe("structure 4's arrival is split into one helper per job", () => {
  for (const routing of ["flooding", "aodv", "dsr"] as const) {
    it(`${routing}: the arrival calls the four helpers, in order`, () => {
      const arrival = bodyOf(cc(4, routing), ARRIVAL);
      expect(arrival).not.toBe("");
      const calls = ["isOwnEcho(packet)", "learnSenderAddress(packet, _f)",
        "copyWireToLocal(_pkt, _wire.get())", "deliverToModel(_f, _pkt, _wire.get())"]
        .map((c) => arrival.indexOf(c));
      expect(calls.every((i) => i > 0)).toBe(true);
      expect([...calls].sort((a, b) => a - b)).toEqual(calls);
    });

    it(`${routing}: the moved jobs are no longer in the arrival`, () => {
      const arrival = bodyOf(cc(4, routing), ARRIVAL);
      for (const moved of ["isOwnAddress(", "isOwnMacAddress(", "nodeAddress[_f]", "ensurePkt(_pkt)",
        "sentDown.insert", "_was_", 'firedCount["send_up"]'])
        expect(arrival).not.toContain(moved);
    });

    it(`${routing}: each helper is defined once and declared in the header`, () => {
      const text = cc(4, routing);
      for (const sig of HELPERS) expect(text.split(sig).length - 1).toBe(1);
      const header = h(4, routing);
      for (const decl of ["bool isOwnEcho(Packet *packet);", "void learnSenderAddress(Packet *packet, Node _f);",
        "void copyWireToLocal(PktId _pkt, const PPkt *_wire);", "void deliverToModel(Node _f, PktId _pkt, const PPkt *_wire);"])
        expect(header).toContain(decl);
    });

    it(`${routing}: the helpers hold what the arrival held`, () => {
      const text = cc(4, routing);
      expect(bodyOf(text, HELPERS[0])).toContain("isOwnMacAddress(");
      expect(bodyOf(text, HELPERS[1])).toContain("nodeAddress[_f]");
      expect(bodyOf(text, HELPERS[2])).toContain("ensurePkt(_pkt)");
      const deliver = bodyOf(text, HELPERS[3]);
      expect(deliver).toContain("sentDown.insert");
      expect(deliver).toContain('firedCount["send_up"]++;');
    });
  }

  it("structure 3 keeps its arrival whole", () => {
    const text = cc(3);
    expect(text).not.toContain("isOwnEcho(");
    expect(bodyOf(text, ARRIVAL)).toContain("isOwnAddress(");
  });
});

describe("splitArrival refuses rather than guessing", () => {
  it("refuses an arrival it cannot find", () => {
    expect(() => splitArrival([{ path: "EbWsn.cc", content: "int x;\n" }, { path: "EbWsn.h", content: "" }], "EbWsn"))
      .toThrow(/arrival/);
  });
});
