import { inlineSharedGuards, withoutSharedDeclarations } from "./support/inlineSharedGuards";
import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { patternExtensionFor } from "../src/engine/patternExtension";
import { AODV_EVENTS, AODV_LEAVES, DSR_LEAVES, installLeafNames, type BaselineNames } from "../src/engine/baselineShell";

// The v4 DSR plan (design/V4_DSR_Plan.md, Q4 and B1, user 2026-10-24):
// `--routing dsr` is structure 4 with the RREQ/RREP/RRER split in a context of
// its own (C2_dsr). Since the rebuild from DSR-UU (design/V4_DSR_UU_Plan.md
// section 5, user 2026-11-28) the generated RREQ path carries DSR-UU's names
// (dsr-uu/dsr-rreq.cc); until then only the transmit was named, after the Final
// Report. Nothing is named after INET's AODV. No other output moves.
const files = () => loadProject("AppLayer");
const byPath = (tree: { path: string; content: string }[]) =>
  Object.fromEntries(tree.map((f) => [f.path, f.content]));
const dsr = byPath(generateMerged(files(), undefined, 4, undefined, true, "dsr"));
const aodv = byPath(generateMerged(files(), undefined, 4, undefined, true, "aodv"));

describe("structure 4, DSR: its own context and DSR-UU's names", () => {
  const h = dsr["EbWsn.h"], cc = dsr["EbWsn.cc"];
  const cited = (line: number) => `// DSR-UU's name for it (dsr-rreq.cc:${line}).\n`;

  it("the context is C2_dsr, not C2_aodv", () => {
    expect(h).toContain("(derived from C0, C1, CActivate, C2_dsr)");
    expect(h + cc).not.toContain("C2_aodv");
  });

  it("the RREQ timer's target is dsr_rreq_route_discovery (dsr-rreq.cc:273)", () => {
    expect(h).toContain("    virtual void dsr_rreq_route_discovery();\n");
    expect(cc).toContain(cited(273) + "void EbWsn::dsr_rreq_route_discovery() {\n");
    expect(cc).toMatch(/if \(msg->getKind\(\) == SEND_RREQ_FLOOD_TIMER\) \{\n {8}dsr_rreq_route_discovery\(\);\n/);
    expect(cc).toContain("// put it on the air through dsr_rreq_send below.\n" + cited(273));
  });

  it("the RREQ transmit is dsr_rreq_send (dsr-rreq.cc:458)", () => {
    expect(h).toContain("    virtual void dsr_rreq_send(Node x, PktId pkt);\n");
    expect(cc).toContain(cited(458) + "void EbWsn::dsr_rreq_send(Node x, PktId pkt) {\n");
    expect(cc).toContain("        case PktType::RREQ: dsr_rreq_send(x, pkt); break;\n");
  });

  it("the RREQ reception is dsr_rreq_opt_recv (dsr-rreq.cc:524)", () => {
    expect(h).toContain("    virtual void dsr_rreq_opt_recv(Packet *packet, const Ptr<const PPkt>& header);\n");
    expect(cc).toContain(cited(524) + "void EbWsn::dsr_rreq_opt_recv(Packet *packet, const Ptr<const PPkt>& header) {\n");
    expect(cc).toContain("            dsr_rreq_opt_recv(packet, _wire);\n");
  });

  it("the creating event keeps its Event-B name: DSR-UU makes the request inside dsr_rreq_send", () => {
    expect(cc).toContain("bool EbWsn::create_rreqPkt(Node x, int des, PktId pkt, Data data, int sno) {");
    expect(cc).toContain("    if (create_rreqPkt(x, des, pkt, data, sno)) { firedCount[\"create_rreqPkt\"]++; return true; }");
  });

  it("neither the regular names nor the Final Report's sendRREQ is left", () => {
    for (const text of [h, cc]) {
      expect(text).not.toMatch(/\b(sendRreqBroadcast|onReceiveRreqPkt|sendRREQ)\b/);
      expect(text).not.toContain("The Final Report's name");
    }
  });

  it("nothing is named or cited after INET's AODV", () => {
    // Every structure-4 module, MintRoute's flooding one included, cites
    // Aodv.cc once in the route publication's design comment (D5/D15, "as
    // Aodv.cc:709 does"). That names no method; a DSR module adds none to it.
    const flood = byPath(generateMerged(files(), undefined, 4, undefined, true, "flooding"));
    const count = (t: string) => t.split("Aodv.cc").length - 1;
    expect(count(h) + count(cc)).toBe(count(flood["EbWsn.h"]) + count(flood["EbWsn.cc"]));
    for (const text of [h, cc]) {
      expect(text).not.toContain("INET AODV");
      for (const n of [AODV_LEAVES.RREQ.timer!.name, AODV_LEAVES.RREQ.receive!.name, AODV_EVENTS.create_rreqPkt.name])
        expect(text).not.toMatch(new RegExp(`\\b${n}\\b`));
    }
  });

  it("is the AODV module with AODV's names and citations undone, and the context renamed", () => {
    // What structure 4 with this split is, apart from names: the two must not
    // drift into different modules.
    const undoAodv = (text: string) => text
      .replace(/^\/\/ INET AODV's name for it \(Aodv\.cc:\d+\)\.\n/gm, "")
      .replace(/^\/\/ Event-B: create_rreqPkt — emitted under INET AODV's name for it \(Aodv\.cc:\d+\)\.\n/gm, "")
      .replace(/ {3}\/\/ Event-B: create_rreqPkt$/gm, "")
      .replace(/\bstartRouteDiscovery\b/g, "sendRreqBroadcast")
      .replace(/\bsendRREQ\b/g, "sendRreqBroadcast")
      .replace(/\bhandleRREQ\b/g, "onReceiveRreqPkt")
      .replace(/\bcreateRREQ\(/g, "create_rreqPkt(")
      .replace("C2_aodv", "C2_dsr");
    const undoDsr = (text: string) => text
      .replace(/^\/\/ DSR-UU's name for it \(dsr-rreq\.cc:\d+\)\.\n/gm, "")
      .replace(/\bdsr_rreq_route_discovery\b/g, "sendRreqBroadcast")
      .replace(/\bdsr_rreq_send\b/g, "sendRreqBroadcast")
      .replace(/\bdsr_rreq_opt_recv\b/g, "onReceiveRreqPkt");
    // The shared guard runs (Phase 6 stage 2) are named and commented by the events that use them, which
    // differ here only by name; they are put back where each event states them before the comparison.
    const plain = (f: string, m: Record<string, string>) =>
      f === "EbWsn.cc" ? inlineSharedGuards(m[f]) : f === "EbWsn.h" ? withoutSharedDeclarations(m[f]) : m[f];
    for (const f of ["EbWsn.h", "EbWsn.cc", "EbWsn.ned"])
      expect(undoAodv(undoDsr(plain(f, dsr)))).toBe(undoAodv(plain(f, aodv)));
  });

  it("the DSR table names the RREQ path after DSR-UU, and no event", () => {
    expect(Object.keys(DSR_LEAVES)).toEqual(["RREQ"]);
    expect(DSR_LEAVES.RREQ).toEqual({
      timer: { name: "dsr_rreq_route_discovery", line: 273 },
      send: { name: "dsr_rreq_send", line: 458 },
      receive: { name: "dsr_rreq_opt_recv", line: 524 },
    });
  });
});

describe("the survival check after a lone transmit rename", () => {
  // A crafted module and a crafted table: no routing renames only the transmit
  // any more, but installLeafNames still takes such a table, so its check stays.
  const SEND_ONLY: BaselineNames = {
    leaves: { RREQ: { send: { name: "sendRREQ", line: 48 } } },
    cite: (line: number) => `// name for it (line ${line}).\n`,
    events: [],
  };
  const h = "    virtual void sendRreqBroadcast();\n    virtual void sendRreqBroadcast(Node x, PktId pkt);\n";
  const cc = "// put it on the air through the overload below.\nvoid EbWsn::sendRreqBroadcast() {\n}\n"
    + "void EbWsn::sendRreqBroadcast(Node x, PktId pkt) {\n}\n"
    + "        case PktType::RREQ: sendRreqBroadcast(x, pkt); break;\n";

  it("passes when only the timer's target keeps the old name", () => {
    const out = installLeafNames({ h, cc, ned: "" }, "EbWsn", ["RREQ"], SEND_ONLY);
    expect(out.cc).toContain("void EbWsn::sendRREQ(Node x, PktId pkt) {");
    expect(out.cc).toContain("// put it on the air through sendRREQ below.\nvoid EbWsn::sendRreqBroadcast() {");
  });

  it("refuses when a call to the renamed overload survives", () => {
    expect(() => installLeafNames({ h, cc: cc + "    sendRreqBroadcast(x, pkt);\n", ned: "" }, "EbWsn", ["RREQ"], SEND_ONLY))
      .toThrow(/sendRreqBroadcast\(Node, PktId\) survives/);
  });

  it("refuses a surviving use under other argument names", () => {
    expect(() => installLeafNames({ h, cc: cc + "    sendRreqBroadcast(nb, pkt);\n", ned: "" }, "EbWsn", ["RREQ"], SEND_ONLY))
      .toThrow(/sendRreqBroadcast\(Node, PktId\) survives/);
  });
});

describe("--routing dsr: where it applies", () => {
  it("bundles C2_dsr alone, and uM4 sees it", () => {
    const src = patternExtensionFor(files(), "pM3", "dsr", true);
    const names = src.files.map((f) => f.name);
    expect(names.filter((n) => /^C2_(ctl|aodv|dsr)\.buc$/.test(n))).toEqual(["C2_dsr.buc"]);
    const uM4 = src.files.find((f) => f.name === "uM4.bum")!.xml;
    expect(uM4).toContain('org.eventb.core.target="C2_dsr"');
  });

  it("is refused on structure 3, which has no baseline shell", () => {
    expect(() => generateMerged(files(), undefined, 3, undefined, true, "dsr")).toThrow(/structure 4 only/);
  });

  it("is refused on structure 2, which carries no pattern", () => {
    // One check from the profile since routing.ts: DSR's own limit, which is
    // the narrower and so the more exact reason.
    expect(() => generateMerged(files(), undefined, 2, undefined, true, "dsr")).toThrow(/structure 4 only/);
  });
});
