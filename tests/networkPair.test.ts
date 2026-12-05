import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadProject } from "../scripts/projects";
import { generateMerged } from "../src/engine/pipeline";
import { patternExtensionFor, NEXT_HOP_LEAF } from "../src/engine/patternExtension";
import { parseModel } from "../src/engine/parser";

// Structure 4 binds the NETWORK layer's own send_down / send_up when the merged
// model carries them (design/V4_Network_Pair_Design.md §2, §5.2): a medium
// (`channel`), wire copies (`vPktFwdr`, `vPktData`), and delivery to whoever
// the propagation variable names (`envNeighbours`). The application pair keeps
// SensorApp's names in structure 2; structure 3 does not move (O1).
//
// The fixture is the case studies' full pair (variant (ii) of
// scripts/_probe-netpair.ts): a machine refining the upload's pM3, with
// send_down serialising pktFwdr/pktData and send_up restoring them.

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(HERE, "fixtures/networkPair");
const fixtureXml = () => readFileSync(resolve(FIXTURES, "pM3net.bum"), "utf8");
const fixture = (xml = fixtureXml()) => ({ name: "pM3net.bum", xml });

type Files = Record<string, string>;
const byName = (tree: { path: string; content: string }[]): Files =>
  Object.fromEntries(tree.map((f) => [f.path.split("/").pop()!, f.content]));
const lf = (s: string) => s.replace(/\r\n/g, "\n");

const generate = (structure: 3 | 4, xml?: string): Files =>
  byName(generateMerged([...loadProject("AppLayer"), fixture(xml)], undefined, structure));

// A method's whole text, from its signature line to the first `}` in column 0
// (the emitter's own layout).
const methodText = (cc: string, signatureStart: string): string => {
  const at = cc.indexOf(signatureStart);
  if (at < 0) return "";
  const end = cc.indexOf("\n}\n", at);
  return cc.slice(at, end < 0 ? undefined : end + 3);
};

// The code the arrival runs: its own body, then (structure 4) the helpers it
// calls, in call order (arrivalSplit.ts moves four of its jobs into helpers,
// statement for statement). Structure 3 has no helpers, so this is its body.
const arrivalCode = (cc: string): string => [
  methodText(cc, "void EbWsn::handleLowerPacket(Packet *packet) {"),
  methodText(cc, "bool EbWsn::isOwnEcho(Packet *packet) {"),
  methodText(cc, "void EbWsn::learnSenderAddress(Packet *packet, Node _f) {"),
  methodText(cc, "void EbWsn::copyWireToLocal(PktId _pkt, const PPkt *_wire) {"),
  methodText(cc, "void EbWsn::deliverToModel(Node _f, PktId _pkt, const PPkt *_wire) {"),
].join("");

// The method that carries the Event-B provenance of `label`: the comment line
// is emitted directly above the definition.
const methodForProvenance = (cc: string, label: string): string => {
  const marker = new RegExp(`^// Event-B: ${label}\\b[^\\n]*\\n`, "m");
  const m = marker.exec(cc);
  if (!m) return "";
  const at = m.index + m[0].length;
  const end = cc.indexOf("\n}\n", at);
  return cc.slice(at, end < 0 ? undefined : end + 3);
};

/**
 * The assertions on structure 4's network pair, taken over a generated file
 * map (EbWsn.h / EbWsn.cc / EbWsn.ned, keyed by file name). One function per
 * named check, so a later test can run the same checks on another output (the
 * default `--v4` once the bundled model carries the pair) instead of copying
 * them.
 */
const networkPairChecks = (files: Files) => {
  const cc = files["EbWsn.cc"] ?? "";
  const h = files["EbWsn.h"] ?? "";
  const arrival = arrivalCode(cc);
  const deliveryCall = "handleLowerPacket(_f, _pkt, _nbrs, vPktFwdr.at(_pkt), vPktData.at(_pkt))";
  // The declined branch: from the `} else {` after the delivery call to its own
  // closing brace. Empty when either end is missing, so a check on it cannot
  // pass by reading the rest of the method.
  const declined = (() => {
    const at = arrival.indexOf(deliveryCall);
    if (at < 0) return "";
    const elseAt = arrival.indexOf("} else {", at);
    if (elseAt < 0) return "";
    const end = arrival.indexOf("\n    }\n", elseAt);
    if (end < 0) return "";
    return arrival.slice(elseAt, end);
  })();
  const declinedLines = declined.split("\n");
  return {
    arrivalStagesWireAndCallsSendUp() {
      expect(arrival).not.toBe("");
      expect(arrival).toContain("vPktFwdr[_pkt] = _wire->getFwdrAddr();");
      expect(arrival).toContain("vPktData[_pkt] = _wire->getData();");
      expect(arrival).toContain("channel.insert({_f, _pkt})");
      expect(arrival).toContain("envNeighbours[_pkt].insert(myNodeId)");
      expect(arrival).toContain(deliveryCall);
    },
    declinedDeliveryRollsBack() {
      // Each staged wire copy carries an inserted-flag, as `_st_sentDown` does.
      expect(arrival).toMatch(/bool _st_vPktFwdr = !vPktFwdr\.count\(_pkt\);/);
      expect(arrival).toMatch(/bool _st_vPktData = !vPktData\.count\(_pkt\);/);
      expect(declined).not.toBe("");
      // Whole lines, so an undo that erases but never puts an overwritten
      // value back (or restores the propagation entry wrongly) fails.
      for (const line of [
        "        if (_st_vPktFwdr) vPktFwdr.erase(_pkt); else vPktFwdr[_pkt] = _was_vPktFwdr;",
        "        if (_st_vPktData) vPktData.erase(_pkt); else vPktData[_pkt] = _was_vPktData;",
        "        if (_st_channel) channel.erase({_f, _pkt});",
        "        if (_had_envNeighbours) envNeighbours[_pkt] = _was_envNeighbours; else envNeighbours.erase(_pkt);",
      ]) expect(declinedLines, line).toContain(line);
    },
    arrivalLeavesRestoreToSendUp() {
      expect(arrival).not.toBe("");
      expect(arrival).not.toContain("setFwdrAddr(");
      expect(arrival).not.toContain("setData(");
      expect(arrival).not.toContain("live_pktFwdr.insert");
      expect(arrival).not.toContain("live_pktData.insert");
      // What send_up does NOT restore is still copied off the wire.
      for (const s of ["setSeqNum(", "setNetSeqNo(", "setPktNextHop(", "setInitialSrcAddr("])
        expect(arrival).toContain(s);
    },
    // The copy-only pair (option (i), the bundled uM6): send_up restores no
    // field, so the arrival restores every one on the receiver's chunk,
    // pktFwdr and pktData included, with their liveness.
    arrivalRestoresEveryField() {
      expect(arrival).not.toBe("");
      for (const s of ["    _local->setFwdrAddr(_wire->getFwdrAddr());", "    _local->setData(_wire->getData());",
        "    live_pktFwdr.insert(_pkt);", "    live_pktData.insert(_pkt);",
        "    _local->setPktNextHop(_wire->getPktNextHop());"])
        expect(arrival.split("\n"), s).toContain(s);
      for (const s of ["setSeqNum(", "setNetSeqNo(", "setInitialSrcAddr("])
        expect(arrival).toContain(s);
    },
    transmitLimitedByChannel() {
      const sendDown = methodText(cc, "bool EbWsn::sendDown(Node x, PktId pkt");
      expect(sendDown).not.toBe("");
      expect(sendDown).toContain("channel.insert({x, pkt})");
      expect(sendDown).not.toContain("txRealised");
    },
    transmitSerialisesItsOwnStamp() {
      // send_down guards `fwdr = pktFwdr(pkt)`: the forwarder this node's own
      // start_tx just stamped. Bound from `deliveredBy` (the previous hop, the
      // receive side's rule) it never equals the stamp on a forwarded packet,
      // so a node would transmit only what it created and never rebroadcast.
      const trySend = methodText(cc, "bool EbWsn::try_send_down()\n");
      expect(trySend).not.toBe("");
      expect(trySend).toContain("int fwdr = pktOf(pkt)->getFwdrAddr();");
      expect(trySend).not.toContain("deliveredBy");
    },
    findNeighboursRealisedByRadio() {
      expect(h).toMatch(/\/\/ not scheduled: find_neighbours\b/);
      expect(cc).not.toContain("try_find_neighbours");
    },
    noSensorAppRemnantInSendUp() {
      const sendUp = methodForProvenance(cc, "send_up");
      expect(sendUp).not.toBe("");
      expect(sendUp).not.toContain("receivedCount++");
      expect(sendUp).not.toContain("SensorApp");
    },
  };
};

describe("structure 4 binds the network pair when the model carries one", () => {
  it("structure 4 generates when the model carries a network pair", () => {
    expect(() => generate(4)).not.toThrow();
  });

  it("the arrival stages the wire copies and calls send_up with them", () => {
    networkPairChecks(generate(4)).arrivalStagesWireAndCallsSendUp();
  });

  it("a declined delivery rolls back its staged wire copies", () => {
    networkPairChecks(generate(4)).declinedDeliveryRollsBack();
  });

  it("the arrival does not pre-restore what send_up restores", () => {
    networkPairChecks(generate(4)).arrivalLeavesRestoreToSendUp();
  });

  it("the transmit is limited by channel, not txRealised", () => {
    networkPairChecks(generate(4)).transmitLimitedByChannel();
  });

  it("the transmit serialises the forwarder its own start_tx stamped", () => {
    networkPairChecks(generate(4)).transmitSerialisesItsOwnStamp();
  });

  it("find_neighbours is realised by the radio", () => {
    networkPairChecks(generate(4)).findNeighboursRealisedByRadio();
  });

  it("no SensorApp remnant in the network send_up", () => {
    networkPairChecks(generate(4)).noSensorAppRemnantInSendUp();
  });

  it("structure 3 is untouched", () => {
    // Snapshot taken with the generator as it was BEFORE this change, so any
    // byte structure 3 moves fails here (O1).
    // Re-recorded once since: the flattener now counts one override written with
    // two glyphs as one clause, which removed two repeated sender stamps.
    const snapDir = resolve(FIXTURES, "structure3");
    const now = byName(generateMerged(loadProject("AppLayer"), undefined, 3));
    const names = readdirSync(snapDir).sort();
    expect(Object.keys(now).sort()).toEqual(names);
    for (const n of names)
      expect(lf(now[n]), n).toBe(lf(readFileSync(resolve(snapDir, n), "utf8")));
  });

  it("the refusal names the structure asked for", () => {
    // send_up keeps its wire parameters but loses the propagation guard, so
    // the model has no medium the binding can read, and the arrival cannot
    // call a delivery event that takes more than (node, packet, neighbours).
    const guard = /\s*<org\.eventb\.core\.guard name="g7"[^>]*\/>/;
    const xml = fixtureXml();
    expect(guard.test(xml)).toBe(true);
    const noMedium = xml.replace(guard, "");
    // ⚠ Structure 4's default packet source is the bundle, and uM6 carries the
    // network pair (with its propagation guard), which now replaces the
    // upload's pair -- so with the bundle as it ships, this model GENERATES.
    // To reach the refusal the packet source must lack the medium too: the
    // same bundle, with uM6's propagation guard taken out in memory.
    const upload = [...loadProject("AppLayer"), fixture(noMedium)];
    const ext = patternExtensionFor(upload, "pM3net", undefined, true);
    const um6Guard = /\s*<org\.eventb\.core\.guard name="grd610"[^>]*\/>/;
    const um6 = ext.files.find((f) => f.name === "uM6.bum")!;
    expect(um6Guard.test(um6.xml)).toBe(true);
    const source = { machine: ext.machine, files: ext.files.map((f) =>
      f === um6 ? { ...f, xml: f.xml.replace(um6Guard, "") } : f) };
    expect(() => generateMerged(upload, undefined, 4, source)).toThrow(/Structure 4 cannot bind/);
    expect(() => generate(4, noMedium)).not.toThrow();
    expect(() => generate(3, noMedium)).toThrow(/Structure 3 cannot bind/);
  });
});

// The default `--v4` output: the pair is in the bundled uM6 (design §5.1), so
// every project structure 4 accepts gets it, on every routing. Here the upload
// (pM3) has the abstract pair and the merged model the network one, which is
// what tells apart the parts of the binding that must read the MERGED model.
const ROUTINGS = ["flooding", "aodv", "dsr"] as const;
const v4Cache = new Map<string, Files>();
const v4 = (r: (typeof ROUTINGS)[number]): Files => {
  if (!v4Cache.has(r))
    v4Cache.set(r, byName(generateMerged(loadProject("AppLayer"), undefined, 4, undefined, true, r)));
  return v4Cache.get(r)!;
};

describe("the default --v4 carries the network pair, from uM6", () => {
  for (const r of ROUTINGS) {
    describe(`routing: ${r}`, () => {
      it("uM6 declares the medium", () => {
        const ext = patternExtensionFor(loadProject("AppLayer"), "pM3", r, true);
        expect(ext.machine).toBe(NEXT_HOP_LEAF);
        const xml = ext.files.find((f) => f.name === "uM6.bum")!.xml;
        const [m] = parseModel([{ name: "uM6.bum", xml }]).machines;
        // The Global Constraints' typing, verbatim.
        const inv = m.invariants.map((i) => i.text);
        for (const v of ["channel", "envNeighbours", "vPktFwdr", "vPktData"])
          expect(m.variables, v).toContain(v);
        for (const p of ["channel ∈ ND ↔ PKT", "envNeighbours ∈ ran(channel) ↔ ND",
          "vPktFwdr ∈ ran(channel) ⇸ ND", "vPktData ∈ ran(channel) ⇸ ℤ"])
          expect(inv, p).toContain(p);
        const init = m.events.find((e) => e.label === "INITIALISATION")!;
        for (const v of ["channel", "envNeighbours", "vPktFwdr", "vPktData"])
          expect(init.actions.map((a) => a.text), v).toContain(`${v} ≔ ∅`);
        const ev = (l: string) => m.events.filter((e) => e.label === l);
        for (const l of ["send_down", "send_up"]) {
          expect(ev(l), l).toHaveLength(1);
          expect(ev(l)[0].refines, l).toBe(l);
          expect(ev(l)[0].parameters, l).toEqual(["fwdr", "data"]);
        }
        expect(ev("find_neighbours")).toHaveLength(1);
        expect(ev("find_neighbours")[0].refines).toBeUndefined();
        expect(ev("find_neighbours")[0].extended).toBe(false);
      });

      it("structure 4 generates", () => {
        expect(Object.keys(v4(r)).sort()).toEqual(["EbWsn.cc", "EbWsn.h", "EbWsn.ned"]);
      });

      it("the arrival stages the wire copies and calls send_up with them", () => {
        networkPairChecks(v4(r)).arrivalStagesWireAndCallsSendUp();
      });

      it("a declined delivery rolls back its staged wire copies", () => {
        networkPairChecks(v4(r)).declinedDeliveryRollsBack();
      });

      it("the arrival restores every field, since the copy-only send_up restores none", () => {
        networkPairChecks(v4(r)).arrivalRestoresEveryField();
      });

      it("the transmit is limited by channel, not txRealised", () => {
        networkPairChecks(v4(r)).transmitLimitedByChannel();
      });

      it("the transmit serialises the forwarder its own start_tx stamped", () => {
        networkPairChecks(v4(r)).transmitSerialisesItsOwnStamp();
      });

      it("find_neighbours is realised by the radio", () => {
        networkPairChecks(v4(r)).findNeighboursRealisedByRadio();
      });

      it("no SensorApp remnant in the network send_up", () => {
        networkPairChecks(v4(r)).noSensorAppRemnantInSendUp();
      });

      // structure4.test.ts lets these methods differ from structure 3; this is
      // what they are. Identical on every routing (the names table renames none).
      it("pins the pair's methods: sendDown, handleLowerPacket, find_neighbours", () => {
        const cc = v4(r)["EbWsn.cc"];
        const guard = (g: string) => `    if (!(${g}))\n        return false;\n`;
        expect(methodText(cc, "bool EbWsn::sendDown(Node x, PktId pkt, int fwdr, int data) {")).toContain(
          "bool EbWsn::sendDown(Node x, PktId pkt, int fwdr, int data) {\n"
          + guard("sentDown.count({x, pkt}) > 0") + guard("channel.count({x, pkt}) == 0")
          + guard("live_pktFwdr.count(pkt) > 0") + guard("fwdr == pktOf(pkt)->getFwdrAddr()")
          + guard("live_pktData.count(pkt) > 0") + guard("data == pktOf(pkt)->getData()")
          + guard("!(vPktFwdr.count(pkt) > 0)") + guard("!(vPktData.count(pkt) > 0)")
          + "    // The model made this packet; send THAT, not a placeholder payload.\n"
          + "    // (The CommPattern merge put SensorApp's own ByteCountChunk transmit here,\n"
          + "    // which was right while the model had no packet of its own.)\n"
          + "    channel.insert({x, pkt});\n    vPktFwdr[pkt] = fwdr;\n    vPktData[pkt] = data;\n"
          + "    rememberSentPacket(pkt);   // so its echo resolves to this id\n"
          + "    transmitPacket(x, pkt);\n");
        expect(methodText(cc, "bool EbWsn::sendDown(")).toMatch(/ {4}sentDown\.erase\(\{x, pkt\}\);\n {4}return true;\n\}\n$/);
        // Copy only (option (i)): the sender keeps its own fields and their
        // liveness; nothing is serialised away.
        expect(methodText(cc, "bool EbWsn::sendDown(")).not.toMatch(/live_\w+\.erase/);
        expect(methodText(cc,
          "bool EbWsn::handleLowerPacket(Node x, PktId pkt, const std::set<Node>& nbrs, int fwdr, int data) {")).toBe(
          "bool EbWsn::handleLowerPacket(Node x, PktId pkt, const std::set<Node>& nbrs, int fwdr, int data) {\n"
          + guard("sentUp.count({x, pkt}) == 0") + guard("sentDown.count({x, pkt}) > 0")
          + guard("!(ctlNeighbours.count(pkt) > 0)") + guard("!nbrs.empty()")
          + guard("channel.count({x, pkt}) > 0")
          + guard("(envNeighbours.count(pkt) > 0 && nbrs == envNeighbours.at(pkt))")
          + guard("vPktFwdr.count(pkt) > 0") + guard("(fwdr == vPktFwdr.at(pkt))")
          + guard("vPktData.count(pkt) > 0") + guard("(data == vPktData.at(pkt))")
          + "    for (auto _v : nbrs) ctlNeighbours[pkt].insert(_v);\n"
          + "    sentDown.erase({x, pkt});\n    sentUp.insert({x, pkt});\n"
          + "    channel.erase({x, pkt});\n    envNeighbours.clear();\n"
          + "    vPktFwdr.erase(pkt);\n    vPktData.erase(pkt);\n"
          + "    return true;\n}\n");
        expect(methodText(cc, "bool EbWsn::find_neighbours(")).toBe(
          "bool EbWsn::find_neighbours(int f, int p, const std::set<Node>& nbs) {\n"
          + guard("channel.count({f, p}) > 0") + guard("!nbs.empty()") + guard("envNeighbours.empty()")
          + "    for (auto _v : nbs) envNeighbours[p].insert(_v);\n    return true;\n}\n");
        // The arrival's pair block, in order: medium, wire copies, propagation,
        // then the call with every parameter.
        const arrival = arrivalCode(cc);
        const order = ["    bool _st_channel = channel.insert({_f, _pkt}).second;",
          "    vPktFwdr[_pkt] = _wire->getFwdrAddr();", "    vPktData[_pkt] = _wire->getData();",
          "    envNeighbours[_pkt].insert(myNodeId);",
          "    if (handleLowerPacket(_f, _pkt, _nbrs, vPktFwdr.at(_pkt), vPktData.at(_pkt))) {"]
          .map((l) => arrival.indexOf(`${l}\n`));
        expect(order.every((i) => i >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
      });
    });
  }
});
