import type { GeneratedTree } from "./types";
import { headerOf, implOf } from "./emitted";

// Structure 4's arrival, one helper per job (2026-11-21).
//
// The finished arrival (`handleLowerPacket(Packet *)`) did six jobs in one body:
// tell model frames from other traffic, drop the node's own echoes, learn the
// sender's address, copy the wire fields into the local packet, stage the medium
// and run send_up (rolling it back if it declines), and dispatch by packet type.
// Several passes write it -- appTransmit the body, routingTable the address
// learning, baselineShell the dispatch -- so it is split here, after all of them,
// rather than in any one of them.
//
// ⚠ A MOVE, NOT A REWRITE. Every statement moves unchanged into its helper and the
// helpers are called in the order the statements ran, so the module does the same
// thing step for step. The one change of form: the two echo tests now RETURN true
// where they deleted the packet and returned, and the arrival deletes it on true.
// Both helpers that need the L3 tag look it up themselves (the tag is an INET
// Ptr, and keeping it out of the signatures keeps the header free of new types).
//
// ⚠ Every block is found by the text the passes above emit, exactly once, or the
// pass refuses: a block that silently stayed in place would leave the arrival as
// it was and report nothing.

const PASS = "splitArrival";
const ARRIVAL = "void %CLS%::handleLowerPacket(Packet *packet) {";
const DECLARATION = "    void handleLowerPacket(Packet *packet) override;";

const ECHO_START = "    auto _srcInd = packet->findTag<L3AddressInd>();\n";
const ECHO_END = "    Node _f = _wire->";
const LEARN_START = "    if (_srcInd != nullptr)\n        nodeAddress[_f]";
const DESER_START = "    // ⚠ DESERIALISE";
const MEDIUM_START = "    // What the delivery and the receive events require of the MEDIUM.";
const DISPATCH_START = "    // A delivery enables the receive events;";

const ECHO_L3 = "        delete packet;   // our own broadcast, looped back by the stack\n        return;";
const ECHO_MAC = "            delete packet;   // our own frame, straight off the air\n            return;";

function once(text: string, needle: string, what: string): number {
  const at = text.indexOf(needle);
  if (at < 0 || text.indexOf(needle, at + 1) >= 0)
    throw new Error(`${PASS}: the ${what} is not in the emitted code exactly once (looked for `
      + `${JSON.stringify(needle.split("\n")[0])}). The passes that write the arrival changed its shape; `
      + "this pass needs revisiting rather than skipping.");
  return at;
}

export function splitArrival(tree: GeneratedTree, cls: string): GeneratedTree {
  const ccFile = implOf(tree);
  const hFile = headerOf(tree);
  if (!ccFile || !hFile) throw new Error(`${PASS}: the arrival needs both the .h and the .cc.`);
  const cc = ccFile.content;

  const start = once(cc, ARRIVAL.replace("%CLS%", cls), "arrival handleLowerPacket(Packet *)");
  const end = cc.indexOf("\n}\n", start);
  if (end < 0) throw new Error(`${PASS}: the arrival has no closing brace.`);
  const arrival = cc.slice(start, end + 3);

  // The blocks, in the order they run.
  const echoAt = once(arrival, ECHO_START, "echo test");
  const echoEnd = once(arrival, ECHO_END, "line after the echo test");
  const learnAt = once(arrival, LEARN_START, "sender-address learning");
  const deserAt = once(arrival, DESER_START, "deserialisation");
  const mediumAt = once(arrival, MEDIUM_START, "medium staging");
  const dispatchAt = once(arrival, DISPATCH_START, "dispatch");
  if (!(echoAt < echoEnd && echoEnd < learnAt && learnAt < deserAt && deserAt < mediumAt && mediumAt < dispatchAt))
    throw new Error(`${PASS}: the arrival's blocks are not in the order this pass expects.`);

  const echo = arrival.slice(echoAt, echoEnd);
  const learn = arrival.slice(learnAt, deserAt);
  const deser = arrival.slice(deserAt, mediumAt);
  const deliver = arrival.slice(mediumAt, dispatchAt);

  // The echo test, returning its verdict instead of acting on it.
  for (const [needle, what] of [[ECHO_L3, "L3 echo drop"], [ECHO_MAC, "MAC echo drop"]] as const)
    once(echo, needle, what);
  const echoBody = echo
    .replace(ECHO_L3, "        return true;   // our own broadcast, looped back by the stack")
    .replace(ECHO_MAC, "            return true;   // our own frame, straight off the air");

  const newArrival = arrival.slice(0, echoAt)
    + "    if (isOwnEcho(packet)) {\n        delete packet;\n        return;\n    }\n"
    + arrival.slice(echoEnd, learnAt)
    + "    learnSenderAddress(packet, _f);\n"
    + "    copyWireToLocal(_pkt, _wire.get());\n"
    + "    deliverToModel(_f, _pkt, _wire.get());\n"
    + arrival.slice(dispatchAt);

  const helpers = [
    "",
    "// The arrival's jobs, one helper each (splitArrival). Each holds, unchanged, the",
    "// statements the arrival ran at that point.",
    `bool ${cls}::isOwnEcho(Packet *packet) {`,
    echoBody + "    return false;",
    "}",
    "",
    `void ${cls}::learnSenderAddress(Packet *packet, Node _f) {`,
    "    auto _srcInd = packet->findTag<L3AddressInd>();",
    learn.replace(/\n$/, ""),
    "}",
    "",
    `void ${cls}::copyWireToLocal(PktId _pkt, const PPkt *_wire) {`,
    deser.replace(/\n$/, ""),
    "}",
    "",
    `void ${cls}::deliverToModel(Node _f, PktId _pkt, const PPkt *_wire) {`,
    deliver.replace(/\n$/, ""),
    "}",
    "",
  ].join("\n");

  const newCc = cc.slice(0, start) + newArrival + helpers + cc.slice(end + 3);

  const h = hFile.content;
  const declAt = once(h, DECLARATION, "arrival's declaration");
  const declEnd = declAt + DECLARATION.length;
  const newH = h.slice(0, declEnd)
    + "\n    // The arrival's jobs, one helper each (splitArrival)."
    + "\n    bool isOwnEcho(Packet *packet);"
    + "\n    void learnSenderAddress(Packet *packet, Node _f);"
    + "\n    void copyWireToLocal(PktId _pkt, const PPkt *_wire);"
    + "\n    void deliverToModel(Node _f, PktId _pkt, const PPkt *_wire);"
    + h.slice(declEnd);

  return tree.map((f) => (f === ccFile ? { ...f, content: newCc } : f === hFile ? { ...f, content: newH } : f));
}
