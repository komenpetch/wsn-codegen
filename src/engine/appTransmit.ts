// Transmit, for the APPLICATION shell.
//
// The network-layer module gets its transmit from the medium binding, which ends
// every frame in `sendDown(packet)` -- a NetworkProtocolBase method. An
// ApplicationBase has no such method; it has a socket. So this is the same three
// steps at a different layer, and the shape is taken from the shell's OWN
// working transmit rather than invented:
//
//     Packet *packet = new Packet(name);
//     packet->addTag<PacketProtocolTag>()->setProtocol(...);
//     packet->addTag<L3AddressReq>()->setDestAddress(...);
//     socket->send(packet);
//
// What this replaces, and why it is a replacement rather than an addition
// ----------------------------------------------------------------------
// The CommPattern merge already put SensorApp's transmit inside the model's own
// `send_down` method, and it sends a PLACEHOLDER: a ByteCountChunk of
// payloadLength bytes, addressed to the sink. That was right while the model had
// no packet of its own. Now it does -- the creating events build a PPkt and the
// transmit events stamp it -- so the placeholder is swapped for the packet the
// model actually made, dispatched on its own type.
//
// The per-type method names are MintRoute's, which is what the advisor asked
// for: sendBeaconBroadcast, sendRouteBroadcast, sendDataBroadcast. They are
// derived from the packet-type lattice's leaves, not listed, so a model with
// different packet types gets different methods (RTMCS: sendRreq/Rrep/Rrer).
//
// BROADCAST, because that is what the model means. MintRoute's own methods
// address MacAddress::BROADCAST_ADDRESS; the application's equivalent is the
// address type's broadcast address, the same value the network shell's
// resolveBroadcast() returns.

import type { GeneratedTree } from "./types";
import type { PacketModel, PacketField } from "./packetModel";
import { broadcastMethodOf, getterOf, setterOf, DELIVERED_BY, BROADCAST_SHAPE } from "./packetModel";
import { headerOf, implOf, mustFind, mustReplace } from "./emitted";
import { esc } from "./text";
import { emitLocalIdFor, emitRememberSentPacket, identityMembers } from "./mediumBinding";
import type { PacketIdentity, MediumPlan } from "./mediumBinding";
import type { ShellKind } from "./nodeIdentity";

// Where the CommPattern merge put SensorApp's transmit inside the model's event.
const PLACEHOLDER_START = "    // — SensorApp transmit structure (SensorApp::sendSensorPacket) —";
const DISPATCH = "transmitPacket";
// The module's own record of which transmissions it has already realised, used
// only when the model's transmit event keeps no such record of its own.
const TX_DONE = "txRealised";

const decls = (tags: string[], once: boolean, shell: ShellKind): string => [
  "    // ── Transmit ──",
  "    // One method per packet type, named as MintRoute names its own. The",
  "    // application hands the frame to its socket where the network protocol",
  "    // would hand it to sendDown(); everything else is the same three steps.",
  "    //",
  "    // `x` is send_down's own sender parameter — see the wire copy below for",
  "    // why the transmit takes it rather than reading it back off the chunk.",
  `    void ${DISPATCH}(Node x, PktId pkt);`,
  ...tags.map((t) => `    virtual void ${broadcastMethodOf(t)}(Node x, PktId pkt);`),
  // The network shell already declares resolveBroadcast(), and addresses the
  // frame at the MAC rather than through an L3AddressReq tag, so it needs no
  // L3 broadcast helper of its own.
  ...(shell === "application" ? ["    L3Address broadcastAddress() const;"] : []),
  ...(once ? [
    "    // Transmissions this module has already realised. The model's own",
    "    // send_down keeps no such record, and nothing clears the pair it",
    "    // observes on the SENDER, so without this one packet goes on the air",
    "    // once per scheduler tick -- see transmitRecordsItsOwnFiring.",
    `    std::set<std::pair<Node, PktId>> ${TX_DONE};`,
  ] : []),
].join("\n");

const defs = (cls: string, tags: string[], senderSetter: string | null,
  shell: ShellKind, lengthInBits: boolean): string => {
  // The frame's length. The shell declares `int headerLength @unit(b)`, so the
  // number the module reads is a count of BITS. MintRoute's INET port applies it
  // as bytes, `B(headerLength)` (MintRoute.cc:135), and so do the MiXiM modules
  // it descends from (WiseRoute's and the thesis MintRoute's `setByteLength`
  // on the same bit-declared parameter) and INET's WiseRoute: a configured
  // `80b` makes an 80-byte frame. Structure 4 applies it in the unit it is
  // declared in, as INET's Flooding does (`b(headerLength)`, Flooding.cc:283)
  // and MiXiM's BaseNetwLayer (`setBitLength`). User, 2026-10-13: "q1 a".
  // Measured with the frame at 10 B: structure 4's flood becomes complete (the
  // sink consumes 112 of 112, overflow 64 -> 0). Structures 1-3 keep `B` (O1).
  const length = lengthInBits ? "b(headerLength)" : "B(headerLength)";
  // The last three steps are the only thing the two shells do differently, and
  // the network form is not invented here: it is the medium binding's own
  // transmit, which ends every frame the network module sends. An
  // ApplicationBase has a socket and an L3 destination tag; a
  // NetworkProtocolBase has setDownControlInfo() and sendDown(), and addresses
  // the frame at the MAC. `payloadLength` and `socket` are SensorApp shell
  // members that installNetProtocolShell replaces, so neither may be named on
  // the network side -- `headerLength` is the network shell's own parameter.
  const send = (tag: string): string[] => shell === "network" ? [
    `    chunk->setChunkLength(${length});`,
    `    Packet *packet = new Packet("eb-${tag.toLowerCase()}", chunk);`,
    "    // setDownControlInfo tags the protocol in both directions, so there is",
    "    // no separate PacketProtocolTag here as there is on the socket path.",
    "    setDownControlInfo(packet, MacAddress::BROADCAST_ADDRESS);",
    "    emit(packetSentSignal, packet);",
    "    sendDown(packet);",
  ] : [
    "    chunk->setChunkLength(B(payloadLength));",
    `    Packet *packet = new Packet("eb-${tag.toLowerCase()}", chunk);`,
    "    packet->addTag<PacketProtocolTag>()->setProtocol(&Protocol::manet);",
    "    packet->addTag<L3AddressReq>()->setDestAddress(broadcastAddress());",
    "    emit(packetSentSignal, packet);",
    "    socket->send(packet);",
  ];
  const one = (tag: string) => [
    `// Event-B: the model's own transmit, for a packet of type ${tag}.`,
    `// Shaped after ${BROADCAST_SHAPE}: build the frame from the`,
    "// packet the model made, address it to the broadcast address, send it, count it.",
    `void ${cls}::${broadcastMethodOf(tag)}(Node x, PktId pkt) {`,
    "    PPkt *held = pktOf(pkt);",
    shell === "network"
      ? "    if (held == nullptr) return;"
      : "    if (held == nullptr || socket == nullptr) return;",
    "    auto chunk = makeShared<PPkt>(*held);",
    ...(senderSetter ? [
      "    // ⚠ THE SENDER IS PINNED FROM THE MODEL, NOT READ BACK OFF THE CHUNK.",
      "    //",
      "    // There is ONE local chunk per packet identity (localIdFor), and both",
      "    // the arrival and this transmit path use it. So between start_tx",
      "    // stamping the forwarder and this method copying the chunk, another",
      "    // arrival of the SAME packet from a different neighbour can overwrite",
      "    // that stamp -- and the frame then goes out carrying the neighbour's",
      "    // id. Receivers record a neighbour they have never heard from.",
      "    //",
      "    // The model already says who is sending: send_down observes",
      "    // `x ↦ pkt ∈ sentDown`, and that `x` is this transmission's sender.",
      "    // Pinning the wire copy from it closes the race without the local",
      "    // chunk having to be race-free -- the chunk is the model's state and",
      "    // stays as the model left it; only the copy on the wire is fixed.",
      "    //",
      "    // Measured before this: 15 frames across a nine-node field left with",
      "    // the wrong forwarder, which cost every node up to three neighbour",
      "    // table entries for nodes outside its radio range.",
      `    chunk->${senderSetter}(x);`,
    ] : []),
    ...send(tag),
    "    sentCount++;",
    "}",
  ].join("\n");

  return [
    ...(shell === "application" ? [
      "// The broadcast address of whatever address type this node resolved, which is",
      "// the same value the network-layer shell's resolveBroadcast() returns.",
      `L3Address ${cls}::broadcastAddress() const {`,
      "    return sinkAddress.isUnspecified()",
      "        ? L3Address() : sinkAddress.getAddressType()->getBroadcastAddress();",
      "}",
      "",
    ] : []),
    "// Dispatch on the packet's OWN type, as the model recorded it.",
    `void ${cls}::${DISPATCH}(Node x, PktId pkt) {`,
    "    PPkt *held = pktOf(pkt);",
    "    if (held == nullptr) return;",
    "    switch (held->getType()) {",
    ...tags.map((t) => `        case PktType::${t}: ${broadcastMethodOf(t)}(x, pkt); break;`),
    "        default:",
    `            EV_WARN << "${cls}: packet " << pkt << " has no transmit method for its type" << endl;`,
    "            break;",
    "    }",
    "}",
    "",
    ...tags.map(one),
  ].join("\n");
};

// Replace the placeholder transmit inside the model's send_down method with the
// dispatch. The region runs from the marker the CommPattern merge writes to the
// method's closing `return true;`, so the event's GUARDS and its accounting are
// untouched -- only what is put on the wire changes.
function rewriteSendDown(cc: string, once: boolean, drain: readonly string[],
  shell: ShellKind): string {
  // ⚠ A PRECONDITION, NOT AN OPTIONAL REWRITE — and the closing anchor two
  // lines below was already treated that way while this one gave up silently.
  //
  // codeEmitter writes this marker on its `hasSendDown` branch, i.e. exactly
  // when the model has the CommPattern transmit, which is the only case in
  // which this pass has anything to do. Absent, TWO things go wrong at once
  // and neither is visible: the module keeps SensorApp's PLACEHOLDER payload
  // (a ByteCountChunk addressed to the sink) in place of the packet the model
  // built, AND the sender-side drain below is never emitted — so `sentDown`
  // grows one entry per transmission and BOTH of pM1's cleanup events, which
  // guard `pkt ∉ ran(sentDown)`, die permanently for every packet this node
  // has ever sent. Measured before the drain existed: 765 residual entries
  // against 763 transmissions. It compiles, links and runs its full sixty
  // seconds either way.
  //
  // The network branch already refuses on this same marker — see
  // mediumBinding, "the shell's shape changed". This is the application's
  // half of that, and the two now agree.
  const at = mustFind(cc, PLACEHOLDER_START, "appTransmit (send_down transmit block)");
  const end = cc.indexOf("\n    return true;\n}", at);
  if (end < 0)
    throw new Error("appTransmit: the SensorApp transmit block has no closing `return true;`.");
  // ⚠ THE EVENT'S OWN ACTIONS SIT BETWEEN THE PLACEHOLDER AND `return true;`,
  // and they are kept. The abstract send_down has none, so nothing was lost
  // while that was the only one; the network layer's send_down serialises the
  // packet there (`channel ∪ {x ↦ pkt}` and the wire copies),
  // and slicing them away left a transmit that put the frame on the air and
  // changed nothing in the model. They go BEFORE the realisation: an Event-B
  // event is atomic, and the transmission realises the whole of it (the same
  // order mediumBinding gives M4Wsn). The block ends at codeEmitter's
  // `sentCount++;`, its last line (TRANSMIT_BLOCK).
  const blockEndLine = "\n    sentCount++;";
  const blockEnd = cc.indexOf(blockEndLine, at);
  if (blockEnd < 0 || blockEnd > end)
    throw new Error("appTransmit: the SensorApp transmit block does not end in `sentCount++;` before "
      + "the method's `return true;`.");
  const actions = cc.slice(blockEnd + blockEndLine.length, end).split("\n").filter((l) => l !== "");
  return cc.slice(0, at) + [
    "    // The model made this packet; send THAT, not a placeholder payload.",
    "    // (The CommPattern merge put SensorApp's own ByteCountChunk transmit here,",
    "    // which was right while the model had no packet of its own.)",
    // `socket` and `sendSeqNo` are SensorApp shell members, and
    // installNetProtocolShell replaces that whole member block. The network
    // shell has no socket to check and no send counter beyond sentCount, which
    // the per-type method below already increments.
    ...(shell === "application" ? ["    if (socket == nullptr) return false;"] : []),
    ...(once ? [
      "    // ⚠ ONE TRANSMISSION PER (node, packet).",
      "    //",
      "    // This model's send_down is an OBSERVATION -- it has no actions, and",
      "    // nothing here removes the pair it observes: `sentDown` is cleared by",
      "    // send_up, which in a per-node module runs on the RECEIVER. So the",
      "    // guard above stays true for ever on the sender and the scheduler",
      "    // re-fires the event every tick. Measured: 57 frames on the air for one",
      "    // start_tx_bconPkt.",
      "    //",
      "    // Re-firing the EVENT is legal -- with no actions it is idempotent.",
      "    // Realising it is not, because the realisation is a transmission. A",
      "    // model whose own transmit event keeps this record (MintRoute guards",
      "    // `cn ↦ pkt ∉ channel` and adds to it) gets none of this; see",
      "    // transmitRecordsItsOwnFiring.",
      `    if (!${TX_DONE}.insert({x, pkt}).second)`,
      "        return false;",
    ] : []),
    ...actions,
    `    ${DISPATCH}(x, pkt);`,
    ...(shell === "application" ? ["    sendSeqNo++;"] : []),
    ...(drain.length ? [
      "    // ⚠ THE SENDER PUTS BACK ITS OWN PAIR, because the model's cleanup runs",
      "    // on the wrong node: `send_up` removes it, and in a per-node module that",
      "    // runs on the RECEIVER, against the copy the arrival staged. Left here",
      "    // the sender's entry survives for ever -- one per transmission, measured",
      "    // at 765 residual against 763 transmissions -- and since BOTH of pM1's",
      "    // cleanup events guard `pkt ∉ ran(sentDown)`, both die permanently for",
      "    // every packet this node has ever sent.",
      "    //",
      ...(once ? [
        "    // Safe only because the pair is not this transmit's self-limit: the",
        "    // record above is. See senderSideDrainOf, which computes that exclusion.",
      ] : [
        "    // Safe only because the pair is not this transmit's self-limit: the",
        "    // model's own `∉` guard above is, and it is not drained. See",
        "    // senderSideDrainOf, which computes that exclusion.",
      ]),
      ...drain.map((v) => `    ${v}.erase({x, pkt});`),
    ] : []),
  ].join("\n") + cc.slice(end);
}

/**
 * What a caller tells the transmit pass beyond the module, the class and the
 * packet model. Named, not positional, for the reason SchedulerOptions is.
 * Every field is optional and defaults to the application shell's plain case.
 */
export interface TransmitOptions {
  /**
   * True when the model's transmit event does NOT record its own firing, so the
   * module must. See transmitRecordsItsOwnFiring.
   */
  once?: boolean;
  /**
   * The field that carries the sender, from senderFieldOf. The FIELD, not one
   * of its spellings: this used to take a pre-derived setter name while the
   * arrival took a pre-derived getter and the scheduler took the Event-B name,
   * three primitive shapes of one concept crossing three boundaries.
   * Null when the model stamps no such field, in which case the wire copy is
   * left exactly as the model made it.
   */
  senderField?: PacketField | null;
  /**
   * Pair-sets the sender must put back once the transmission is realised,
   * from senderSideDrainOf. Empty when the model limits itself. (Not the
   * scheduler's `drain`, which is a boolean about its own passes.)
   */
  senderSideDrain?: readonly string[];
  /**
   * Which shell this transmit is being installed into. The three steps are the
   * same; where the frame goes is not. See `send` in defs().
   */
  shell?: ShellKind;
  /**
   * Structure 4 only: the network shell's frame length in the unit its
   * parameter declares (bits). See `length` in defs().
   */
  lengthInBits?: boolean;
}

export function installAppTransmit(tree: GeneratedTree, cls: string, pm: PacketModel,
  {
    once = false, senderField = null, senderSideDrain: drain = [], shell = "application",
    lengthInBits = false,
  }: TransmitOptions = {}): GeneratedTree {
  // Ordered by tag value, the same order the PktType enum is emitted in.
  const tags = [...pm.lattice.tagOf.entries()].sort((a, b) => a[1] - b[1]).map(([t]) => t);
  if (tags.length === 0) return tree;

  const h = headerOf(tree), cc = implOf(tree);
  if (!h || !cc) return tree;
  const anchor = "    // Event-B events, one guarded bool method each";
  if (!h.content.includes(anchor))
    throw new Error("appTransmit: no event block found to place the transmit declarations before.");

  return tree.map((f) => {
    if (f.path.endsWith(".h")) {
      const withDecls = f.content.replace(anchor, decls(tags, once, shell) + "\n\n" + anchor);
      // getAddressType() lives here; the app shell does not already include it.
      // The network shell's own include list already carries it, so adding it
      // again would duplicate the line rather than supply anything.
      return { ...f, content: shell === "network" ? withDecls
        : withDecls.replace('#include "inet/networklayer/common/L3Address.h"',
          '#include "inet/networklayer/common/L3Address.h"\n'
          + '#include "inet/networklayer/contract/IL3AddressType.h"') };
    }
    if (f.path.endsWith(".cc")) {
      const body = rewriteSendDown(f.content, once, drain, shell);
      const at = body.search(new RegExp(`^bool ${esc(cls)}::`, "m"));
      if (at < 0) throw new Error("appTransmit: no event method to place the transmit definitions before.");
      return { ...f, content: body.slice(0, at)
        + defs(cls, tags, senderField ? setterOf(senderField) : null, shell, lengthInBits)
        + "\n\n" + body.slice(at) };
    }
    return f;
  });
}

// ── Receive ────────────────────────────────────────────────────────────────
//
// The mirror of the transmit, and the other half of what the network module
// gets from the medium binding. An arrival IS the delivery the model's `send_up`
// describes, so the callback does not hand-write that event's postcondition --
// it stages what the event's guards require and then RUNS the event.
//
// This replaces the `EXTENSION POINT (send-up flow)` the app-layer shell has
// carried since v4, which said in as many words that binding the identities and
// calling the send_up overload here was the remaining hand step.
const ARRIVAL_MARKER = "    // EXTENSION POINT (send-up flow):";

// What an arrival puts into the medium before running the delivery: the
// memberships the delivery event's own guards require present (`insert`) and
// absent (`remove`), plus what the receive events downstream of it require.
export interface MediumStaging {
  insert: readonly string[];
  remove: readonly string[];
}

/**
 * The model's own MEDIUM, when it has one: the network layer's send_down /
 * send_up of the case studies (design/V4_Network_Pair_Design.md §2), read off
 * the model by planMedium. With it the arrival stages the wire copies the
 * transmit serialised, says who received the packet through the propagation
 * variable, and calls the delivery event with every parameter it takes.
 * Without it the delivery event is the CommPattern's abstract
 * `send_up(x, pkt, nbrs)` and gets exactly those three.
 */
export interface ArrivalMedium {
  /** The wire copies, each a machine map staged from the arriving chunk. */
  wire: MediumPlan["wire"];
  /** The variable the delivery event reads its receivers from (`envNeighbours`). */
  propagation: string;
  /** The delivery event's arguments, as planMedium binds them. */
  args: readonly string[];
}

function arrival(deliverMethod: string, senderGetter: string,
  staged: MediumStaging, deserialise: readonly { setter: string; getter: string; live: string }[],
  medium?: ArrivalMedium): string[] {
  const pair = "{_f, _pkt}";
  // ⚠ A wire copy the model types over PKT is an ENC7 field: its home is the
  // chunk, not a map, and staging it needs a different shape (and a different
  // undo). No model structure 3/4 carries has one -- MintRoute types its wire
  // copies over ran(channel), as the bundled pattern does -- so it is refused
  // rather than emitted half-right.
  const chunkWire = medium?.wire.filter((w) => w.enc !== null) ?? [];
  if (chunkWire.length)
    throw new Error(`The arrival cannot stage ${chunkWire.map((w) => w.staging).join(", ")}: the model `
      + "types that wire copy over PKT, so it lives on the chunk rather than in a map, and this "
      + "arrival stages wire copies into maps only. Type the wire copies over ran(channel), as "
      + "MintRoute does.");
  const prop = medium?.propagation ?? "";
  // The wire copies: one machine map per serialised field, written from the
  // arriving chunk. The flag says whether this arrival created the entry; the
  // old value is kept so a declined delivery leaves the map exactly as found.
  const wireStage = (medium?.wire ?? []).flatMap((w) => [
    `    bool _st_${w.staging} = !${w.staging}.count(_pkt);`,
    `    auto _was_${w.staging} = _st_${w.staging} ? decltype(${w.staging})::mapped_type{} : ${w.staging}.at(_pkt);`,
    `    ${w.staging}[_pkt] = _wire->${w.getter}();`,
  ]);
  const wireUndo = (medium?.wire ?? []).map((w) =>
    `        if (_st_${w.staging}) ${w.staging}.erase(_pkt); else ${w.staging}[_pkt] = _was_${w.staging};`);
  const propStage = medium ? [
    `    bool _had_${prop} = ${prop}.count(_pkt) > 0;`,
    `    auto _was_${prop} = _had_${prop} ? ${prop}.at(_pkt) : decltype(${prop})::mapped_type{};`,
    `    ${prop}[_pkt].clear();`,
    `    ${prop}[_pkt].insert(myNodeId);`,
  ] : [];
  const propUndo = medium
    ? [`        if (_had_${prop}) ${prop}[_pkt] = _was_${prop}; else ${prop}.erase(_pkt);`] : [];
  const call = medium
    ? `${deliverMethod}(${medium.args.join(", ")})`
    : `${deliverMethod}(_f, _pkt, _nbrs)`;
  // Remember only what was actually CHANGED. Inserting a pair a set already
  // holds changes nothing, so erasing it on the way out would delete state the
  // model owns rather than state this arrival staged.
  const stage = [
    ...staged.insert.map((v) => `    bool _st_${v} = ${v}.insert(${pair}).second;`),
    ...staged.remove.map((v) => `    bool _st_${v} = ${v}.erase(${pair}) > 0;`),
  ];
  const undo = [
    ...staged.insert.map((v) => `        if (_st_${v}) ${v}.erase(${pair});`),
    ...staged.remove.map((v) => `        if (_st_${v}) ${v}.insert(${pair});`),
  ];
  return [
    "    // An arrival is the delivery the model's send_up describes. Peek the",
    "    // front chunk AS A CHUNK and cast: peeking it as a PPkt asks INET to",
    "    // CONVERT whatever is there into one, which throws on any other chunk",
    "    // type -- and the shell's own traffic arrives at this same callback.",
    "    auto _front = packet->peekAtFront<Chunk>(b(-1), Chunk::PF_ALLOW_NULLPTR);",
    "    auto _wire = dynamicPtrCast<const PPkt>(_front);",
    "    if (_wire == nullptr) {",
    "        EV_INFO << \"non-model arrival (\" << packet->getByteLength() << \"B)\" << endl;",
    "        receivedCount++;",
    "        emit(packetReceivedSignal, packet);",
    "        delete packet;",
    "        return;",
    "    }",
    "    // ⚠ ECHO SUPPRESSION, on an address the SIMULATOR owns.",
    "    //",
    "    // An IP stack delivers a limited broadcast back UP to its own sender, so",
    "    // this callback sees the node's own frames. The obvious test -- is the",
    "    // packet's forwarder me? -- CANNOT be used: the forwarder is a model",
    "    // field and the model re-stamps it. Measured: the sink transmitted its",
    "    // own beacon carrying another node's id as the forwarder, so the test",
    "    // passed, the echo was accepted, and each accepted echo produced another",
    "    // beacon at zero simulated time. 52,034 events at one instant.",
    "    //",
    "    // The L3 source address is the simulator's own record of who sent it.",
    "    // ⚠ AND ON WHICHEVER TAG THIS SHELL ACTUALLY HAS.",
    "    //",
    "    // L3AddressInd is attached by an IP layer. A network protocol sits",
    "    // directly above the MAC, where nothing attaches one -- measured on the",
    "    // nine-node field: present on 0 of 1571 arrivals, so the L3 test alone",
    "    // is a guard that cannot fire. The MAC's own source address is there",
    "    // instead, on 1571 of 1571. Self-echo measured 0 either way, because a",
    "    // radio does not receive its own transmission; the test is kept live",
    "    // rather than deleted because \"this cannot happen\" is precisely what",
    "    // was believed about the loopback case above, and it was wrong.",
    "    auto _srcInd = packet->findTag<L3AddressInd>();",
    "    if (_srcInd != nullptr && isOwnAddress(_srcInd->getSrcAddress())) {",
    "        delete packet;   // our own broadcast, looped back by the stack",
    "        return;",
    "    }",
    "    if (_srcInd == nullptr) {",
    "        auto _macSrc = packet->findTag<inet::MacAddressInd>();",
    "        if (_macSrc != nullptr && isOwnMacAddress(_macSrc->getSrcAddress())) {",
    "            delete packet;   // our own frame, straight off the air",
    "            return;",
    "        }",
    "    }",
    `    Node _f = _wire->${senderGetter}();`,
    "    emit(packetReceivedSignal, packet);",
    "    receivedCount++;",
    "    PktId _pkt = localIdFor(_wire.get());",
    // WHO DELIVERED IT -- recorded here because that is the only place it is
    // known. The publication outlives this arrival and the shared chunk moves
    // on; see DELIVERED_BY.
    `    ${DELIVERED_BY}[_pkt] = _f;`,
    ...(deserialise.length === 0 ? [] : [
      ...(medium ? [
      "    // ⚠ DESERIALISE what the model's own delivery event does not.",
      "    //",
      "    // This model's send_up is the network layer's: it reads the packet",
      "    // back from the wire copies staged below. A field it restores itself",
      "    // is left to it (it would guard that this node does not hold it yet);",
      "    // every other field travels on the chunk and no event on a receiving",
      "    // node writes it, so the arrival copies it here. The copy-only pair",
      "    // restores none, so that is every field. See deserialiseFieldsOf.",
      ] : [
      "    // ⚠ DESERIALISE, because the model's own delivery event does not.",
      "    //",
      "    // Event-B keeps a packet's attributes as functions keyed by packet id,",
      "    // so \"this node knows this packet\" is literally `pkt ∈ dom(pktNbHops)`.",
      "    // The packet source's own delivery event restores every field from the",
      "    // wire copies its transmit staged, and a module running THAT event gets",
      "    // the deserialisation for free. This module runs the base chain's",
      "    // delivery event instead -- the abstract one, which publishes who",
      "    // received the packet and nothing else -- because the CommPattern pair",
      "    // belongs to the base model and is what the socket callback is bound to.",
      "    // So the arrival does it: without this the chunk exists locally while",
      "    // the model considers the packet non-existent, and every carried receive",
      "    // event fails that domain guard. Measured: 18 of 18 rejections.",
      ]),
      "    PPkt *_local = ensurePkt(_pkt);",
      ...deserialise.map((d) => `    _local->${d.setter}(_wire->${d.getter}());`),
      // One insert per field WRITTEN just above -- that is what puts the
      // packet in each of those domains. A field this arrival did not write
      // stays out of its own, which a single shared set could not express.
      ...deserialise.filter((d) => d.live !== "").map((d) => `    ${d.live}.insert(_pkt);`),
    ]),
    "    // What the delivery and the receive events require of the MEDIUM. In the",
    "    // global model the transmitting node wrote these into one shared",
    "    // relation; here the transmission itself is the evidence, and it just",
    "    // happened. Derived from the events' own guards -- see",
    "    // arrivalRequirementsOf and deliveryRequirementsOf. Without the medium",
    "    // membership every attempt at the forwarding event was rejected by its",
    "    // FIRST guard and no later one was ever reached.",
    "    //",
    "    // ⚠ STAGED, AND UNDONE WHEN THE DELIVERY DECLINES. These memberships are",
    "    // a PRECONDITION being asserted, not state the model asked for: they say",
    "    // \"a transmission of this packet reached this node\", and they are only",
    "    // true of the model's state once the delivery event has consumed them. A",
    "    // declined delivery that leaves them behind poisons the medium — measured:",
    "    // send_up fired 1-3 times on a node that received dozens of frames, and",
    "    // every other arrival left a pair in sentDown that nothing removes, after",
    "    // which the forwarding event's `pkt ∉ ran(sentDown)` guard could never be",
    "    // true again. Same defect as the scheduler's bail-out leak: stage, fail,",
    "    // don't roll back.",
    ...stage,
    ...(medium ? [
      "    // The wire copies the sender's send_down serialised the packet into.",
      "    // In the global model they are one shared relation the sender wrote;",
      "    // here they arrive on the chunk, and the delivery event reads them",
      "    // back into the packet's fields. Staged like the medium above.",
      ...wireStage,
      "    // Who receives: the radio's answer, written where the delivery event",
      "    // reads it (the model's find_neighbours, realised by the radio).",
      ...propStage,
    ] : []),
    "    // Who received it: this node. The radio already decided that.",
    "    std::set<Node> _nbrs{ myNodeId };",
    `    if (${call}) {`,
    '        firedCount["send_up"]++;',
    "    } else {",
    "        // Nothing consumed the staging, so this node never saw the packet as",
    "        // far as the model is concerned. Put the medium back exactly as found.",
    ...undo,
    ...wireUndo,
    ...propUndo,
    "    }",
    "    // A delivery enables the receive events; run one round now rather than",
    "    // waiting for the next tick. That is what turns a reception into a",
    "    // rebroadcast: they re-queue the packet into the buffer the transmit",
    "    // events read.",
    "    runDeliveryEvents();",
    "    delete packet;",
    "}",
  ];
}

// Whether an address belongs to THIS node -- any of its interfaces, not one
// resolved address.
//
// ⚠ The one-address version was wrong and the run said so. An IP stack loops a
// limited broadcast back to its own sender, and the copy that comes back
// carries the LOOPBACK address as its source: the trace reads
// `me=10.0.0.1 src=127.0.0.1`, so `src == myNetwAddr` was false and the node
// accepted, counted and re-stamped its own beacon. The interface table is the
// node's own list of every address it answers to, loopback included, so it
// cannot be defeated by which interface the stack chose to deliver through.
const isOwnAddressFn = (cls: string): string => [
  "// Is this address one of this node's own? See above: an echo comes back with",
  "// the LOOPBACK source address, so one resolved address is not enough.",
  `bool ${cls}::isOwnAddress(const L3Address& addr) const {`,
  "    if (addr.isUnspecified()) return false;",
  "    IInterfaceTable *ift = L3AddressResolver().findInterfaceTableOf(getContainingNode(this));",
  "    return ift != nullptr && ift->findInterfaceByAddress(addr) != nullptr;",
  "}",
  "",
  "// The same question one layer down, for a shell with no IP layer to attach an",
  "// L3AddressInd. Every interface, not just the first: a node answers to all of",
  "// its own MAC addresses, and the loopback bug above was caused by testing one",
  "// address when the node had several.",
  `bool ${cls}::isOwnMacAddress(const inet::MacAddress& mac) const {`,
  "    if (mac.isUnspecified()) return false;",
  "    IInterfaceTable *ift = L3AddressResolver().findInterfaceTableOf(getContainingNode(this));",
  "    if (ift == nullptr) return false;",
  "    for (int i = 0; i < ift->getNumInterfaces(); i++)",
  "        if (ift->getInterface(i)->getMacAddress() == mac) return true;",
  "    return false;",
  "}",
].join("\n");

export function installAppReceive(tree: GeneratedTree, cls: string,
  id: PacketIdentity, deliverMethod: string, senderField: PacketField,
  staged: MediumStaging = { insert: [], remove: [] },
  deserialise: readonly { setter: string; getter: string; live: string }[] = [],
  // Which shell the arrival attaches to. See the hook derivation below.
  shell: ShellKind = "application",
  // The model's own medium, when its delivery event is the network layer's
  // send_up rather than the CommPattern's abstract one. See ArrivalMedium.
  medium?: ArrivalMedium): GeneratedTree {
  return tree.map((f) => {
    if (f.path.endsWith(".h"))
      return { ...f, content: f.content
        .replace("    // ── Transmit ──",
          `    // Who delivered each packet to this node: a property of the DELIVERY,
    // not of the packet, and not readable off the shared chunk once this
    // node's own transmit has re-stamped it.
    std::map<PktId, Node> ${DELIVERED_BY};
`
          + identityMembers
          + "\n    // Register a packet this node transmits, so its echo resolves to it."
          + "\n    void rememberSentPacket(PktId pkt);"
          + "\n    // True when the address is one of this node's own, loopback included."
          + "\n    bool isOwnAddress(const L3Address& addr) const;"
          + "\n    // The same, one layer down, for a shell with no IP layer to tag an arrival."
          + "\n    bool isOwnMacAddress(const inet::MacAddress& mac) const;\n"
          + "\n    // ── Transmit ──")
        // findInterfaceByAddress lives here; the app shell includes neither.
        .replace('#include "inet/networklayer/contract/IL3AddressType.h"',
          '#include "inet/networklayer/contract/IL3AddressType.h"\n'
          + '#include "inet/networklayer/contract/IInterfaceTable.h"') };
    if (f.path.endsWith(".cc")) {
      // WHERE THE ARRIVAL GOES, which is the one thing the two shells disagree
      // about. On the application shell it replaces the `EXTENSION POINT
      // (send-up flow)` marker inside the socket callback. The network shell
      // has no socket: a frame off the air arrives at handleLowerPacket, which
      // installNetProtocolShell emits as a stub whose entire body is
      // `delete packet;` above a comment saying the binding fills it in. Both
      // regions run to the method's closing brace, and `arrival()` emits that
      // brace itself, so one slice serves both.
      //
      // ⚠ LOUD ON A MISS. This used to `return f` when the marker was absent,
      // which is the worst available outcome: the header still declares the
      // arrival's members, the .cc never fills the callback, and the module
      // compiles, links, runs and receives nothing.
      const hook = shell === "network"
        ? `void ${cls}::handleLowerPacket(Packet *packet) {`
        : ARRIVAL_MARKER;
      const found = mustFind(f.content, hook, "installAppReceive (arrival hook)");
      const at = shell === "network" ? found + hook.length + 1 : found;
      const end = f.content.indexOf("\n}", at);
      if (end < 0) throw new Error("appTransmit: the arrival callback has no closing brace.");
      const received = f.content.slice(0, at)
        + arrival(deliverMethod, getterOf(senderField), staged, deserialise, medium).join("\n")
        + f.content.slice(end + 2);
      // Every packet that leaves is registered before it leaves, so a
      // neighbour's rebroadcast of it resolves to this id. Here rather than in
      // the transmit pass because it is the ARRIVAL's identity map it feeds.
      const body = mustReplace(received, `    ${DISPATCH}(x, pkt);\n`,
        `    rememberSentPacket(pkt);   // so its echo resolves to this id\n    ${DISPATCH}(x, pkt);\n`,
        "installAppReceive (register the transmitted packet)");
      // localIdFor and isOwnAddress go beside the transmit methods. Anchored on
      // the DISPATCH comment, which both shells emit -- the broadcast-address
      // helper it used to key on exists only on the application side.
      const defAt = mustFind(body, "// Dispatch on the packet's OWN type",
        "installAppReceive (localIdFor placement)");
      return { ...f, content: body.slice(0, defAt) + emitLocalIdFor(id, cls) + "\n\n"
        + emitRememberSentPacket(id, cls) + "\n\n"
        + isOwnAddressFn(cls) + "\n\n" + body.slice(defAt) };
    }
    return f;
  });
}
