// `import type` on purpose: pipeline imports THIS module, so a value import
// would close a runtime cycle and `parsedMachines is not a function` at load.
// A type-only import is erased.
import type { EbFiles } from "./pipeline";
import type { RawModel } from "./types";
import { parseModel } from "./parser";
import { packetTypeLattice } from "./packetTypes";
import uM4 from "../assets/pattern-extension/uM4.bum?raw";
import pM5 from "../assets/pattern-extension/pM5.bum?raw";
import uM6 from "../assets/pattern-extension/uM6.bum?raw";
import { routingProfile, checkRoutingStructure, type RoutingStyle } from "./routing";
import { NODE_ROOT, nodeSetsOf } from "./nodeIdentity";
import { lowerTag } from "./text";

// The pattern extension — PPkt and PRouteTable — SHIPPED INSIDE THE TOOL.
//
// Structure 3 is V2's shell carrying these two, and the whole point is that the
// user uploads ONE project: the pattern is the generator's, the way the rule
// catalog is. Before this, the extension was an INPUT handed in through
// `--ppkt-from`, so the tool knew nothing about the pattern it is meant to
// embody and the user had to supply the second project themselves.
//
// The two files are real Rodin sources rather than strings embedded here, so
// they open in Rodin for proof and review, and there is one copy of each.
//
//   C2_ctl.buc   Tier A — the FLOODING control split, MintRoute C3's
//                `partition(CONTROL, {ROUTE}, {BEACON})`
//   C2_aodv.buc  Tier A — the AODV control split, RTMCS C4's
//                `partition(CONTROL, {RREQ}, {RREP}, {RRER})`
//   C2_dsr.buc   Tier A — the same partition under DSR's own context
//                At most ONE split is bundled, only when the project has no
//                split of its own: the one `--routing` names, else the one the
//                project's shape reads as (routingStyleOf, below). The three are
//                loaded by routing.ts, each in its routing's profile.
//   uM4.bum      Tier A — the per-packet sequence number, plus the per-leaf
//                creating events DERIVED into it (see deriveControlEvents)
//   pM5.bum      Tier B — the neighbour table and its pair-keyed metrics
//   uM6.bum      Structure 4 only — the next-hop design. Refines pM5; carries
//                every pM5 variable and event down (carryDown).
//
// ⚠ They EXTEND the uploaded chain rather than standing beside it: `uM4 refines
// <the project's leaf>` and `pM5 refines uM4`. That is why only these files are
// bundled — bundling a copy of the base chain as well would make the tool carry
// a second, drifting copy of the user's own model.
//
// ⚠ THE CONTROL SPLIT IS A DEFAULT, NOT A FIXTURE — AND THIS REVISES OPTION A
// WITHOUT DISCARDING IT.
//
// `C2_ctl.buc` once shipped `partition(CONTROL, {ROUTE}, {BEACON})` with two
// creating events hardcoded beside it. Option A (c45cd08) deleted BOTH for one
// stated reason: two partitions of one set are CONTRADICTORY in Event-B rather
// than additive, so a bundled split would make RTMCS — which declares
// `partition(CONTROL, {RREQ}, {RREP}, {RRER})` — inconsistent.
//
// ✅ THE HARDCODED EVENTS STAY DELETED. Deriving them per leaf is the part that
// generalises, and it is what lets a project name its own leaves (and lets the
// flooding case study's FLOOD work as well as CONTROL). Nothing below names a
// leaf.
//
// ✅ THE CONTEXT COMES BACK, because the contradiction was measured and cannot
// arise: the extension only applies to a project passing REQUIRED_BASE_STATE,
// and BOTH case studies fail that gate — neither MintRoute nor RTMCS declares
// `createdPkts`, so neither ever meets this file. A project that DOES reach
// here and splits the control set itself keeps its own leaves and the default
// is left out, so the two partitions still never coexist.
//
// Structure 3's purpose is to flood with the control subtypes the pattern needs
// and does not itself declare; supplying them is what the tool carrying PPkt
// means. ⚠ The uploaded project is NOT edited to obtain them — that was tried
// on 2026-09-21 and reversed.
//
// ✅ AND THERE ARE SEVERAL (2026-09-27, DSR's 2026-10-24): MintRoute's split for
// a flooding-shaped project and RTMCS's for an AODV-shaped one, chosen by
// routingStyleOf, and DSR's when `--routing dsr` asks for it (routing.ts). The
// events derived from any of them are the same derivation; only the leaves differ.
// ⚠ Under the current scope (no unicast) an AODV-shaped module FLOODS all three
// of RREQ, RREP and RRER, where RTMCS sends RREP and RRER to one next hop — a
// deliberate stand-in (user decision d2), recorded in
// docs/findings/netlayer/2026-09-27-rreq-rrep-rrer-pattern-study.md.
export const PATTERN_EXTENSION_LEAF = "pM5";
// The leaf structure 4 generates from.
export const NEXT_HOP_LEAF = "uM6";

// The context uM4 sees when no bundled split is in play: the pattern's own,
// which every bundled split extends.
const SEES_WITHOUT_SPLIT = "C1";

/**
 * Which routing the project's own shape points to, read off its contexts.
 *
 * ⚠ A GUESS FROM SHAPE, BY DECISION (user, 2026-09-27: "guess from input shape";
 * the tool must produce either flooding or AODV depending on the model it is
 * given, and no model is edited to say which).
 *
 * The signal is how the model names its sink, and it separates every case study
 * on disk:
 *
 *   MintRoute        `Sink ∈ ND`            one sink node; everything flows to it
 *   flooding study   `Sink ∈ ND`            the same
 *   RTMCS            `Sink ∈ Destination`, `partition(Destination, {Sink}, Actuators)`
 *                                           the sink is ONE OF a set of destinations
 *   C0_project       no sink at all
 *
 * So: a node constant declared a member of a PROPER SUBSET of the nodes — a
 * destination set with a named member — is RTMCS's shape, and the model gets
 * RTMCS's RREQ/RREP/RRER split. Anything else gets MintRoute's ROUTE/BEACON
 * split: flooding is the DEFAULT.
 *
 * ⚠ THE DEFAULT IS A RULING, NOT A READING (user, 2026-09-27: "for flooding can
 * we use normal C0_project since our v3 can gen and run the sim. no addition").
 * A project that names no sink carries no signal either way — see the next
 * paragraph — so something has to decide it. It was AODV for part of that day;
 * it is flooding, which is what structure 3 generated before the two routings
 * existed and what every earlier v3 measurement ran.
 *
 * ⚠ WHY NOT THE PER-PACKET DESTINATION. It is the obvious signal and it is
 * useless here: `des = ran({pkt} ◁ finalDestAddr)` and `x ∈ ND ∖ Dests` are in
 * pM1's own `creatingPkt`, the shared pattern every structure-3 input refines,
 * so every input carries it and it cannot tell two of them apart. Checked on
 * all four pattern-based projects on disk.
 *
 * ⚠ LIMITATION, STATED RATHER THAN HIDDEN: the DSR stub (`WBAN_1_0/C0.buc`)
 * declares `Sink ∈ ND` and reads flooding, though DSR discovers routes on
 * demand the way AODV does. It has no network-layer model and no control set,
 * so structure 3 never sees it. Shape predicts the case study, not the algorithm.
 */
export function routingStyleOf(contexts: RawModel["contexts"]): RoutingStyle {
  const declared = new Set(contexts.flatMap((c) => c.constants));
  const destinationSets = new Set([...nodeSetsOf(contexts)].filter((s) => s !== NODE_ROOT));
  const member = /^(\w+)\s*∈\s*(\w+)$/;
  const namedDestination = contexts
    .flatMap((c) => c.axioms.map((a) => member.exec(a.text.trim())))
    .some((m) => m !== null && declared.has(m[1]) && destinationSets.has(m[2]));
  return namedDestination ? "aodv" : "flooding";
}

/**
 * The routing a structure-3 or -4 module is generated for: the one asked for,
 * or else the one the project's shape reads as. The ONE place that rule is
 * written: the bundled split (patternExtensionFor) and the baseline shell's
 * names (pipeline) both take it from here, so the two cannot disagree.
 */
export function resolveRouting(routing: RoutingStyle | undefined,
  contexts: RawModel["contexts"]): RoutingStyle {
  return routing ?? routingStyleOf(contexts);
}

/**
 * The routing the model's shape names, or null for a project that names no node
 * as a destination. The translation still floods such a project (routingStyleOf's
 * default), but a default is not a detection: the web page gives it the
 * application module.
 */
export function namedRoutingOf(contexts: RawModel["contexts"]): RoutingStyle | null {
  const declared = new Set(contexts.flatMap((c) => c.constants));
  const nodeSets = nodeSetsOf(contexts);
  const member = /^(\w+)\s*∈\s*(\w+)$/;
  const namesANode = contexts
    .flatMap((c) => c.axioms.map((a) => member.exec(a.text.trim())))
    .some((m) => m !== null && declared.has(m[1]) && nodeSets.has(m[2]));
  return namesANode ? routingStyleOf(contexts) : null;
}

// The machine `uM4` is authored against the app-layer pattern's own leaf name.
const AUTHORED_AGAINST = "pM3";

// The closing tag every derived event is spliced in front of.
//
// ⚠ A bare `.replace` here is the silent-failure shape this project has paid
// for repeatedly: if the bundled .bum's closing tag ever drifts, the derived
// control events are dropped WITHOUT a word, the machine ships with no way to
// create a control packet, and the flood dies somewhere far from the cause.
// The sibling `at()` helper below already refuses on a missing anchor; these
// two splices were the ones that did not, which is two policies for one job in
// one file. Named so both use the same one.
const MACHINE_END = "</org.eventb.core.machineFile>";

function spliceBeforeEnd(xml: string, add: string, what: string): string {
  if (!xml.includes(MACHINE_END))
    throw new Error(`patternExtension: the bundled ${what} has no ${MACHINE_END} to splice `
      + `the derived events in front of. The extension's own files changed shape; this `
      + `needs revisiting rather than silently emitting a machine without them.`);
  return xml.replace(MACHINE_END, `${add}\n${MACHINE_END}`);
}

// What the extension's events actually read and write in the base. Derived by
// reading uM4/pM5: the creating events rebuild the abstract event's actions
// (createdPkts, pktFwdr, pktData, ndBuff) and `update_nbr` reads `pktFwdr` and
// `sentUp`. A project without these is not built on the CommPattern, so the
// extension cannot refine it and says so rather than emitting events that read
// variables which do not exist.
const REQUIRED_BASE_STATE = ["createdPkts", "pktFwdr", "pktData", "ndBuff", "sentUp"] as const;

const BUNDLED = [
  { name: "uM4.bum", xml: uM4 },
  { name: "pM5.bum", xml: pM5 },
];

// WHICH set is the control set, read off the model rather than named.
//
// `creatingControlPacket` guards `type(pkt) ∈ <SET>`, and that is the model
// saying what a control packet is. MintRoute and the pattern call it CONTROL;
// the advisor's flooding case study calls the same thing FLOOD. Reading the
// guard works for both, and for a fourth name nobody has written yet.
export function controlSetOf(raw: RawModel): string | null {
  for (const m of raw.machines)
    for (const e of m.events)
      for (const g of e.guards) {
        const hit = /^\s*type\s*\(\s*\w+\s*\)\s*∈\s*(\w+)\s*$/.exec(g.text);
        if (hit) return hit[1];
      }
  return null;
}

// The leaves of the control set's own partition, in declaration order.
// Empty when the project does not split it — which is not a gap: a model that
// draws no distinction between control subtypes does not get subtype events
// invented for it, and the abstract `creatingControlPacket` is what runs.
function controlLeavesOf(raw: RawModel): string[] {
  const set = controlSetOf(raw);
  if (!set) return [];
  const lattice = packetTypeLattice(raw.contexts);
  const kids = lattice?.children.get(set);
  if (!kids) return [];
  // Only leaves: a child that is itself partitioned is an intermediate group,
  // and its own leaves are what carry a packet type.
  const out: string[] = [];
  const walk = (n: string) => {
    const c = lattice!.children.get(n);
    if (c) c.forEach(walk); else out.push(n);
  };
  kids.forEach(walk);
  return out;
}

// An Event-B packet-type constant is SHOUTED (`BEACON`, `RREQ`); the event and
// variable names derived from it are not (`create_beaconPkt`, `rreqSeqNo`).
// lowerTag (text.ts) is that lowering; it was called `camel`, which it never was.

/**
 * What the per-control creating events are derived FOR: the leaves of the
 * control split, or the control set itself when nothing splits it.
 *
 * ⚠ THE DEGENERATE CASE IS NOT AN EXCEPTION, and treating it as one left Tier A
 * with dead state. `pktSeqNo` is declared in uM4 as a PPkt field serving
 * duplicate detection and the missed count — the B2 decision, and a COMMON
 * concern rather than a per-case-study one. But only the per-leaf creating
 * events stamp it, so a project that declares no split had nothing stamp it at
 * all: `update_nbr` guards `pkt ∈ dom(pktSeqNo)` and fired ZERO times, which
 * left `updateNbrs` undrained and every node accepting exactly one packet for
 * the whole run.
 *
 * So the obligation belongs to "a control packet is created", not to "a control
 * SUBTYPE is created". An unsplit set is its own leaf — the same reading the
 * type stamp already uses, where the emitted enum has a CONTROL member exactly
 * when nothing splits CONTROL further.
 *
 * ✅ And the derivation reproduces MintRoute's own name for it: MintRoute M1,
 * before its own C3 splits CONTROL into ROUTE and BEACON, calls this event
 * `create_controlPkt`.
 *
 * ⚠ This does NOT invent a split. No packet subtype is created that the project
 * does not declare, and the type guard stays the membership the model states.
 */
function creatingTargetsOf(raw: RawModel): { name: string; isSet: boolean }[] {
  const leaves = controlLeavesOf(raw);
  if (leaves.length > 0) return leaves.map((name) => ({ name, isSet: false }));
  const set = controlSetOf(raw);
  return set ? [{ name: set, isSet: true }] : [];
}

/**
 * One creating event per control leaf, plus the per-node counter each one needs.
 *
 * The rule is the pattern's and is uniform; only the leaves differ. Every guard
 * and action below except `@grd7`/`@grd8`/`@act5`/`@act6` is the abstract
 * `creatingControlPacket` verbatim — `@grd7` strengthens `type(pkt) ∈ <SET>` to
 * `= <LEAF>`, which is valid because the partition puts the leaf inside the set.
 *
 * ⚠ ONE COUNTER PER LEAF, not one shared (B6). `delta = sNo − lastSeqno − 1` in
 * `update_nbr` is only a LOSS COUNT if the sequence a receiver sees is
 * contiguous. A shared counter leaves a gap wherever another leaf consumed a
 * number, inflating the count. MintRoute keeps floodSeqNo, routeSeqNo,
 * dataSeqNo and linkSeqNo apart for exactly this reason.
 */
function deriveControlEvents(raw: RawModel): { vars: string; invs: string; inits: string; events: string } {
  const targets = creatingTargetsOf(raw);
  const vars: string[] = [], invs: string[] = [], inits: string[] = [], events: string[] = [];

  targets.forEach(({ name: leaf, isSet }, i) => {
    const ctr = `${lowerTag(leaf)}SeqNo`;
    vars.push(`   <org.eventb.core.variable name="varc${i}" org.eventb.core.identifier="${ctr}"/>`);
    invs.push(`   <org.eventb.core.invariant name="invc${i}" org.eventb.core.label="MPacket_${ctr}_inv" `
      + `org.eventb.core.predicate="${ctr} ∈ ND → ℕ" `
      + `org.eventb.core.comment="per-node sequence counter for ${leaf}; one per leaf so each leaf's own sequence is contiguous" `
      + `org.eventb.core.theorem="false"/>`);
    inits.push(`      <org.eventb.core.action name="actc${i}" org.eventb.core.label="MPacket_${ctr}_int" `
      + `org.eventb.core.assignment="${ctr} ≔ ND × {0}"/>`);
    events.push(`   <org.eventb.core.event name="evtc${i}" org.eventb.core.convergence="0" `
      + `org.eventb.core.extended="false" org.eventb.core.label="create_${lowerTag(leaf)}Pkt" `
      + `org.eventb.core.comment="Tier A, DERIVED from partition(&lt;control set&gt;, ... {${leaf}} ...). `
      + `Guards 1-6 and actions 1-4 are the abstract creatingControlPacket verbatim.">
      <org.eventb.core.refinesEvent name="refc${i}" org.eventb.core.target="creatingControlPacket"/>
      <org.eventb.core.parameter name="prm01" org.eventb.core.identifier="x"/>
      <org.eventb.core.parameter name="prm02" org.eventb.core.identifier="des"/>
      <org.eventb.core.parameter name="prm03" org.eventb.core.identifier="pkt"/>
      <org.eventb.core.parameter name="prm04" org.eventb.core.identifier="data"/>
      <org.eventb.core.parameter name="prm05" org.eventb.core.identifier="sno"/>
      <org.eventb.core.guard name="grd01" org.eventb.core.label="MPacket_creating_pkt_g1" org.eventb.core.predicate="x ∈ ND ∖ Dests ∧ pkt ∈ PKT ∧ data ∈ ℤ" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd02" org.eventb.core.label="MPacket_creating_pkt_g2" org.eventb.core.predicate="x = initialSrcAddr(pkt) ∧ des = ran({pkt} ◁ finalDestAddr)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd03" org.eventb.core.label="MPacket_creating_pkt_g3" org.eventb.core.predicate="pkt ∉ dom(pktFwdr)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd04" org.eventb.core.label="MPacket_creating_pkt_g4" org.eventb.core.predicate="pkt ∉ dom(pktData)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd05" org.eventb.core.label="MNDbuffMgt_record_ndBuff_g1" org.eventb.core.predicate="x ↦ pkt ∉ ndBuff" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd06" org.eventb.core.label="User_defined_guard_g1" org.eventb.core.predicate="data = CTL_VAL" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd07" org.eventb.core.label="User_defined_guard_g2" org.eventb.core.predicate="type(pkt) ${isSet ? "∈" : "="} ${leaf}" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd08" org.eventb.core.label="MPacket_${ctr}_g" org.eventb.core.predicate="pkt ∉ dom(pktSeqNo) ∧ x ∈ dom(${ctr}) ∧ sno = ${ctr}(x) + 1" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd09" org.eventb.core.label="MFlood_own_g" org.eventb.core.predicate="x ∈ dom(floodTbl) ∧ pkt ∉ floodTbl(x)" org.eventb.core.comment="MintRoute M1 create_controlPkt g5." org.eventb.core.theorem="false"/>
      <org.eventb.core.action name="act01" org.eventb.core.label="MPacket_creating_pkt_a1" org.eventb.core.assignment="createdPkts ≔ createdPkts ∪ {pkt}"/>
      <org.eventb.core.action name="act02" org.eventb.core.label="MPacket_creating_pkt_a2" org.eventb.core.assignment="pktFwdr ≔ pktFwdr ∪ {pkt ↦ x}"/>
      <org.eventb.core.action name="act03" org.eventb.core.label="MPacket_creating_pkt_a3" org.eventb.core.assignment="pktData ≔ pktData ∪ {pkt ↦ data}"/>
      <org.eventb.core.action name="act04" org.eventb.core.label="MNDbuffMgt_record_ndBuff_a1" org.eventb.core.assignment="ndBuff ≔ ndBuff ∪ {x ↦ pkt}"/>
      <org.eventb.core.action name="act05" org.eventb.core.label="MPacket_pktSeqNo_a1" org.eventb.core.assignment="pktSeqNo ≔ pktSeqNo ∪ {pkt ↦ sno}"/>
      <org.eventb.core.action name="act06" org.eventb.core.label="MPacket_${ctr}_a" org.eventb.core.assignment="${ctr} ≔ ${ctr} ⊕ {x ↦ sno}"/>
      <org.eventb.core.action name="act07" org.eventb.core.label="MFlood_own_a" org.eventb.core.assignment="floodTbl(x) ≔ floodTbl(x) ∪ {pkt}" org.eventb.core.comment="MintRoute M1 create_controlPkt a3: the originator has seen its own packet. Without it a neighbour's rebroadcast of it can be consumed by neither receive event (s ≠ nb rejects it; it is not in floodTbl) and blocks every later copy -- measured 2026-09-27: 84 of 93 stuck deliveries."/>
   </org.eventb.core.event>`);
  });

  return {
    vars: vars.join("\n"), invs: invs.join("\n"),
    inits: inits.join("\n"), events: events.join("\n"),
  };
}

/**
 * The FLOOD: accept a control packet once, and consume a repeat without
 * rebroadcasting it.
 *
 * Read off MintRoute's own flooding events (M1 `receive_pkt`/`receive_dup_pkt`,
 * M2's medium substitution, M3's control-type refinement) and expressed in the
 * pattern's vocabulary. Every guard below is one of MintRoute's, and the
 * mapping is stated per guard rather than left to be reconstructed.
 *
 * ⚠ WHAT THE PATTERN ALREADY DOES, so that this adds only what is missing.
 * `receive` takes a packet off `ctlNeighbours` into `recvBuff`;
 * `fwdr_receive_pkt` (`nb ∉ Dests`) re-queues it into `ndBuff`, which is what
 * `start_tx` transmits from — so THE REBROADCAST IS ALREADY THERE, and so is
 * the destination exclusion, as its own event paired with `dest_recv_pkt`
 * (`nb ∈ Dests`). MintRoute collapses those into one `nb ≠ Sink` guard; the
 * pattern's decomposition is the richer one and is left alone. Two things are
 * genuinely absent, and they are what this adds:
 *
 *   1. `receive`'s guards are ALL NEGATIVE — it does not require that the
 *      packet was ever delivered. Measured: it fired once per packet the node
 *      CREATED itself, 59 times on a node that had received nothing, while
 *      real receptions went unconsumed.
 *   2. There is no duplicate test, so a rebroadcast has nothing to stop it
 *      coming back round. `floodTbl` is that test.
 *
 * ⚠ AND THE DUPLICATE CONSUMER IS NOT OPTIONAL, which is worth stating because
 * a guard-only dedup looks sufficient. `send_up` guards `pkt ∉
 * dom(ctlNeighbours)`, so ONE unconsumed entry stops that packet ever being
 * published again, anywhere. A node that merely declines a duplicate leaves
 * exactly such an entry, and the flood stops after two hops.
 */
/**
 * The transmit, split so the PER-HOP sequence number is stamped where MintRoute
 * stamps it — and the per-node counter is consumed only by the traffic whose
 * loss is being counted.
 *
 * ⚠ WHY THIS EXISTS: `missed` WAS IDENTICALLY ZERO ON EVERY LINK. `update_nbr`
 * read `pktSeqNo`, which the creating event sets ONCE, per ORIGINATOR, while
 * `lastSeqno(y ↦ x)` is keyed by the (neighbour, me) pair — a per-LINK baseline.
 * `delta = sNo − lastSeqno − 1` therefore compared two different sequences, and
 * because `update_nbr`'s packet is existentially quantified the scheduler simply
 * searched `pktStore` until it found one giving delta = 0. Self-fulfilling
 * guard, no information. Measured across the nine-node field: missedTotal 0 on
 * all 33 table entries, while `received` counted correctly.
 *
 * ✅ MintRoute does not have this problem and its files say why — it carries BOTH
 * numbers and reads the right one:
 *
 *     pktSeqNo ∈ PKT ⇸ ℕ    (M2)  set once at creation; identifies the packet
 *     netSeqNo ∈ PKT → ℕ    (M3)  re-stamped every hop; what loss is measured on
 *     linkSeqNo ∈ ND → ℕ    (M3)  the transmitting node's own count
 *
 *     start_tx_bconPkt:  lsno = linkSeqNo(x) + 1
 *                        linkSeqNo ≔ linkSeqNo ⊕ {x ↦ lsno}
 *                        netSeqNo(pkt) ≔ lsno
 *
 * ⚠ TWO BRANCHES, NOT ONE, and the reason is B6's own: a shared counter leaves a
 * gap wherever traffic the receiver does not count consumed a number, and delta
 * is a loss count only while the sequence the receiver sees is contiguous.
 * MintRoute maintains `linkSeqNo` for BEACONs only and gives its non-beacon
 * branch an unconstrained `lsno ∈ ℕ`. We maintain it on the control branch only,
 * and the other branch stamps nothing at all — ⚠ a deliberate difference from
 * MintRoute, because an unconstrained ℕ has no binding and is exactly the
 * defect B6 was raised about.
 *
 * ⚠ IN SCOPE, argued from the chain rather than from judgement: both variables
 * are declared at M3, and the generated/Specific line is the M4/M5 boundary (M4
 * adds neighbourTbl/lastSeqno/liveliness/sentEst, M5 adds parent/cost/
 * cRouteTree). `totalSentBcon`, which MintRoute increments in the same event, is
 * NOT brought across: it is the denominator of the ETX estimate, and
 * receiveEst/sentEst are deliberately out.
 */
function deriveTransmitEvents(raw: RawModel): { uM4: string; labels: string[] } {
  const set = controlSetOf(raw);
  if (!set) return { uM4: "", labels: [] };
  const ctl = `start_tx_${lowerTag(set)}Pkt`, other = "start_tx_otherPkt";
  // The abstract `start_tx` verbatim — pM1's own guards and actions.
  const base = (i: string) => `
      <org.eventb.core.parameter name="prm01" org.eventb.core.identifier="x"/>
      <org.eventb.core.parameter name="prm02" org.eventb.core.identifier="pkt"/>${i}
      <org.eventb.core.guard name="grd01" org.eventb.core.label="MSend_start_tx_g1" org.eventb.core.predicate="x ∈ ND ∧ pkt ∈ PKT" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd02" org.eventb.core.label="MSend_start_tx_g2" org.eventb.core.predicate="x ↦ pkt ∉ sentDown" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd03" org.eventb.core.label="MSend_start_tx_g3" org.eventb.core.predicate="x ↦ pkt ∉ sentUp" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd04" org.eventb.core.label="MPacket_start_tx_g4" org.eventb.core.predicate="pkt ∈ dom(pktFwdr)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd05" org.eventb.core.label="MNDbuffMgt_start_tx_g5" org.eventb.core.predicate="x ↦ pkt ∈ ndBuff" org.eventb.core.theorem="false"/>`;
  const acts = `
      <org.eventb.core.action name="act01" org.eventb.core.label="MSend_start_tx_a1" org.eventb.core.assignment="sentDown ≔ sentDown ∪ {x ↦ pkt}"/>
      <org.eventb.core.action name="act02" org.eventb.core.label="MPacket_set_pktFwdr_a2" org.eventb.core.assignment="pktFwdr ≔ pktFwdr ⊕ {pkt ↦ x}"/>
      <org.eventb.core.action name="act03" org.eventb.core.label="MNDbuffMgt_start_tx_a3" org.eventb.core.assignment="ndBuff ≔ ndBuff ∖ {x ↦ pkt}"/>`;
  const uM4 = `   <org.eventb.core.event name="evt_tx_ctl" org.eventb.core.convergence="0" org.eventb.core.extended="false" org.eventb.core.label="${ctl}" org.eventb.core.comment="Tier A, DERIVED. The abstract start_tx with MintRoute M3 start_tx_bconPkt&apos;s sequence maintenance: take the next number off this node&apos;s own counter and stamp it on the packet. Guards 1-5 and actions 1-3 are the abstract event verbatim.">
      <org.eventb.core.refinesEvent name="reftxc" org.eventb.core.target="start_tx"/>${base(`
      <org.eventb.core.parameter name="prm03" org.eventb.core.identifier="lsno"/>`)}
      <org.eventb.core.guard name="grd06" org.eventb.core.label="MPacket_start_tx_ctl_g" org.eventb.core.predicate="type(pkt) ∈ ${set}" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd07" org.eventb.core.label="MPacket_linkSeqNo_g" org.eventb.core.predicate="x ∈ dom(linkSeqNo) ∧ lsno = linkSeqNo(x) + 1" org.eventb.core.theorem="false"/>${acts}
      <org.eventb.core.action name="act04" org.eventb.core.label="MPacket_linkSeqNo_a" org.eventb.core.assignment="linkSeqNo ≔ linkSeqNo ⊕ {x ↦ lsno}"/>
      <org.eventb.core.action name="act05" org.eventb.core.label="MPacket_netSeqNo_a" org.eventb.core.assignment="netSeqNo(pkt) ≔ lsno"/>
   </org.eventb.core.event>
   <org.eventb.core.event name="evt_tx_oth" org.eventb.core.convergence="0" org.eventb.core.extended="false" org.eventb.core.label="${other}" org.eventb.core.comment="Tier A, DERIVED. The other half of the partition, so refining the control branch does not narrow what the abstract start_tx could transmit. ⚠ It stamps NOTHING: MintRoute&apos;s own non-beacon branch stamps netSeqNo from an unconstrained lsno in N, which has no binding and is the defect B6 was raised about. A packet transmitted here keeps netSeqNo at its initial 0, which is sound because update_nbr only reads it for control packets.">
      <org.eventb.core.refinesEvent name="reftxo" org.eventb.core.target="start_tx"/>${base("")}
      <org.eventb.core.guard name="grd06" org.eventb.core.label="MPacket_start_tx_oth_g" org.eventb.core.predicate="type(pkt) ∉ ${set}" org.eventb.core.theorem="false"/>${acts}
   </org.eventb.core.event>`;
  return { uM4, labels: [ctl, other] };
}

// One flood pair: the reception that accepts a packet once, and the one that
// consumes a repeat. The control pair and the data pair (D9) are the same shape
// and differ only in their type guard and their comments, so both are written
// by this one template rather than as two copies of thirty lines.
interface FloodPair {
  ids: [string, string];       // the two events' XML element names, unique per machine
  fresh: string; dup: string;  // the two event labels
  typeGuard: string;           // `type(pkt) ∈ CONTROL`, `type(pkt) = DATA`
  typeLabel: string; freshComment: string; typeComment: string; dupComment: string;
}

function floodPairXml(p: FloodPair): string {
  return `   <org.eventb.core.event name="${p.ids[0]}" org.eventb.core.convergence="0" org.eventb.core.extended="false" org.eventb.core.label="${p.fresh}" org.eventb.core.comment="${p.freshComment}">
      <org.eventb.core.refinesEvent name="refrcv" org.eventb.core.target="receive"/>
      <org.eventb.core.parameter name="prm01" org.eventb.core.identifier="nb"/>
      <org.eventb.core.parameter name="prm02" org.eventb.core.identifier="pkt"/>
      <org.eventb.core.parameter name="prm03" org.eventb.core.identifier="s"/>
      <org.eventb.core.guard name="grd01" org.eventb.core.label="MReceive_receive_g1" org.eventb.core.predicate="nb ∈ ND ∧ pkt ∈ PKT" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd02" org.eventb.core.label="MReceive_receive_g2" org.eventb.core.predicate="nb ↦ pkt ∉ recvBuff" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd03" org.eventb.core.label="MReceive_receive_g3" org.eventb.core.predicate="nb ↦ pkt ∉ sentUp" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd04" org.eventb.core.label="MReceive_receive_g4" org.eventb.core.predicate="nb ↦ pkt ∉ sentDown" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd05" org.eventb.core.label="MFlood_delivered_g" org.eventb.core.predicate="pkt ↦ nb ∈ ctlNeighbours" org.eventb.core.comment="MintRoute M1 receive_pkt g2. THE MISSING GUARD: the abstract receive removes from ctlNeighbours without ever requiring membership, so it consumed nothing and fired on packets the node had created itself." org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd06" org.eventb.core.label="MFlood_medium_g" org.eventb.core.predicate="pkt ∉ ran(sentDown) ∧ pkt ∈ ran(sentUp)" org.eventb.core.comment="MintRoute M2 receive_pkt g1. The medium condition written in the CommPattern pair&apos;s own variables -- M2 is where MintRoute itself substitutes sentDown/sentUp for its M1 WiMedium, so this substitution is the model&apos;s, not ours." org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd07" org.eventb.core.label="MFlood_notMine_g" org.eventb.core.predicate="s ∈ ND ∧ s = initialSrcAddr(pkt) ∧ s ≠ nb" org.eventb.core.comment="MintRoute M1 receive_pkt g5: a node does not receive its own originated packet." org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd08" org.eventb.core.label="MFlood_fresh_g" org.eventb.core.predicate="nb ∈ dom(floodTbl) ∧ pkt ∉ floodTbl(nb)" org.eventb.core.comment="MintRoute M1 receive_pkt g7: the duplicate test." org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd09" org.eventb.core.label="${p.typeLabel}" org.eventb.core.predicate="${p.typeGuard}" org.eventb.core.comment="${p.typeComment}" org.eventb.core.theorem="false"/>
      <org.eventb.core.action name="act01" org.eventb.core.label="MReceive_receive_a1" org.eventb.core.assignment="recvBuff ≔ recvBuff ∪ {nb ↦ pkt}"/>
      <org.eventb.core.action name="act02" org.eventb.core.label="MReceive_receive_a2" org.eventb.core.assignment="ctlNeighbours ≔ ctlNeighbours ∖ {pkt ↦ nb}"/>
      <org.eventb.core.action name="act03" org.eventb.core.label="MFlood_seen_a" org.eventb.core.assignment="floodTbl(nb) ≔ floodTbl(nb) ∪ {pkt}"/>
   </org.eventb.core.event>
   <org.eventb.core.event name="${p.ids[1]}" org.eventb.core.convergence="0" org.eventb.core.extended="false" org.eventb.core.label="${p.dup}" org.eventb.core.comment="${p.dupComment}">
      <org.eventb.core.parameter name="prm01" org.eventb.core.identifier="nb"/>
      <org.eventb.core.parameter name="prm02" org.eventb.core.identifier="pkt"/>
      <org.eventb.core.guard name="grd01" org.eventb.core.label="MFlood_dup_g1" org.eventb.core.predicate="nb ∈ ND ∧ pkt ∈ PKT" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd02" org.eventb.core.label="MFlood_dup_g2" org.eventb.core.predicate="pkt ↦ nb ∈ ctlNeighbours" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd03" org.eventb.core.label="MFlood_dup_g3" org.eventb.core.predicate="nb ∈ dom(floodTbl) ∧ pkt ∈ floodTbl(nb)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd04" org.eventb.core.label="MFlood_dup_g4" org.eventb.core.predicate="${p.typeGuard}" org.eventb.core.theorem="false"/>
      <org.eventb.core.action name="act01" org.eventb.core.label="MFlood_dup_a1" org.eventb.core.assignment="ctlNeighbours ≔ ctlNeighbours ∖ {pkt ↦ nb}"/>
   </org.eventb.core.event>`;
}

function deriveFloodEvents(raw: RawModel): { uM4: string; pM5: string } {
  const set = controlSetOf(raw);
  if (!set) return { uM4: "", pM5: "" };
  // `receive_controlPkt` for CONTROL, `receive_floodPkt` for FLOOD — the
  // derivation reproduces each case study's own spelling rather than imposing
  // one. MintRoute names these events exactly this.
  const fresh = `receive_${lowerTag(set)}Pkt`, dup = `receive_dup_${lowerTag(set)}Pkt`;

  const uM4 = floodPairXml({
    ids: ["evt_rcv", "evt_rcvdup"], fresh, dup, typeGuard: `type(pkt) ∈ ${set}`,
    typeLabel: "MFlood_ctl_g",
    freshComment: "Tier A, DERIVED from the control set the abstract creatingControlPacket names. Guards 1-4 and actions 1-2 are the abstract receive verbatim; 5-9 are MintRoute&apos;s own flooding guards, cited individually.",
    typeComment: "MintRoute M3 receive_controlPkt g1. LEAF-INDEPENDENT, the same reasoning update_nbr already carries: which control subtypes exist is per case study, so the flood says only that a control packet is what floods.",
    dupComment: `Tier A, DERIVED. MintRoute M1 receive_dup_pkt, guard for guard: a repeat is consumed off ctlNeighbours and goes no further -- it never reaches recvBuff, so fwdr_receive_pkt never re-queues it and nothing rebroadcasts it. ⚠ ADVISOR REVIEW (B7). This is a NEW event and it modifies ctlNeighbours, which is ABSTRACT (pM1), so it has no refinement. BOTH case studies do the same thing and get away with it: MintRoute and the advisor&apos;s flooding study each declare ctlNeighbours in M1 and introduce receive_pkt AND receive_dup_pkt there as new events, so both refine skip freely. We cannot, because the publication is declared three machines up. ⚠ AND REFINING receive INSTEAD IS PROVABLY IMPOSSIBLE, not merely awkward -- it was tried and measured. Any refinement inherits receive&apos;s negative guards, among them nb |-&gt; pkt not-in sentDown; sentDown is emptied only by send_up, which in a per-node module runs on the RECEIVER, so the sender&apos;s own entry is never removed. After a node forwards a packet the guard is false for ever -- which is exactly when duplicates of it arrive. Measured: as a refinement of receive this event fired 0-1 times instead of 332-421, and update_nbr fell from 423/512 to 95/95 on the interior nodes, undercounting every neighbour a node hears a repeat from. ⚠ AND THE REMAINING OPTION IS RULED OUT BY PROJECT DECISION (2026-09-20), so this is SETTLED rather than pending. The only other place the event could refine cleanly is pM1, which declares ctlNeighbours and is where both case studies put theirs -- but pM1 is the advisor&apos;s shared CommPattern and the standing rule is that it is not edited, and no pattern-level event is invented outside it either. So the behaviour is kept and the obligation stays unmet BY CHOICE: this event is correct as C++ and unproved as Event-B, and that trade was made with the numbers above in hand. Do not re-derive it, and do not propose a pattern change for it.`,
  });

  // Tier B's hook, layered the way MintRoute layers it: M1 floods, M3 adds the
  // forwarder and queues the pair the route table drains. Extended events, so
  // the flood guards above are inherited verbatim and only the table's own
  // parameter, guards and action appear here.
  //
  // ⚠ THIS IS ALSO WHAT CLOSES B5. `update_nbr` drains `updateNbrs` and nothing
  // filled it, so neither it nor `add_newEntry` was ever carried. B5's recorded
  // worry -- that a DATA reception would queue a pair only a BEACON-guarded
  // drain could remove -- does not arise: both sides guard the control set, so
  // every pair queued here is drainable there.
  const hook = (name: string, ev: string) =>
    `   <org.eventb.core.event name="${name}" org.eventb.core.convergence="0" org.eventb.core.extended="true" org.eventb.core.label="${ev}" org.eventb.core.comment="Tier B hook, mirroring MintRoute M3: the flood is where the route table learns who it heard from.">
      <org.eventb.core.parameter name="prm09" org.eventb.core.identifier="f"/>
      <org.eventb.core.guard name="grd21" org.eventb.core.label="MRouteTable_fwdr_g" org.eventb.core.predicate="pkt ∈ dom(pktFwdr) ∧ f = pktFwdr(pkt)" org.eventb.core.theorem="false"/>
      <org.eventb.core.guard name="grd22" org.eventb.core.label="MRouteTable_pending_g" org.eventb.core.predicate="f ∈ ND ∧ f ↦ nb ∉ updateNbrs" org.eventb.core.theorem="false"/>
      <org.eventb.core.action name="act11" org.eventb.core.label="MRouteTable_pending_a" org.eventb.core.assignment="updateNbrs ≔ updateNbrs ∪ {f ↦ nb}"/>
   </org.eventb.core.event>`;

  return { uM4, pM5: `${hook("evt_rcv5", fresh)}\n${hook("evt_rcvdup5", dup)}` };
}

// ── Structure 4: the next-hop design (design/NextHop_Extension_Draft.md) ──────
//
// Everything from here to `patternExtensionFor` is used ONLY when structure 4 is
// generated (`nextHop`). Structure 3 keeps the bundle exactly as it was: the
// structure-4 machines are built from structure 3's instantiated ones, never by
// changing them.

// The DATA type: what is left of the packet-type partition once the control set
// is taken out. Read off the model, as the control set is (controlSetOf). In the
// pattern that is `partition(TYPE, CONTROL, {DATA})`, so it is DATA. Null when
// the rest is not exactly one leaf, which the caller refuses: the data receptions
// below would then not cover every non-control packet.
export function dataTypeOf(raw: RawModel, controlSet: string): string | null {
  const lattice = packetTypeLattice(raw.contexts);
  const top = lattice?.children.get(lattice.root) ?? [];
  if (!top.includes(controlSet)) return null;
  const rest = top.filter((t) => t !== controlSet);
  return rest.length === 1 && !lattice!.children.has(rest[0]) ? rest[0] : null;
}

/**
 * D9's data receptions, beside the control ones in uM4.
 *
 * The draft's §4.5, checked against MintRoute's own: M3 `receive_dataPkt`
 * extends `receive_pkt` with one guard, `type(pkt) = DATA`, and
 * `receive_dup_dataPkt` is `receive_dup_controlPkt`'s shape with the same
 * guard. Neither has the `updateNbrs` hook its control twin gets at M3, because
 * `update_nbr` counts control packets only, so pM5 adds nothing to them.
 */
function deriveDataReceiveEvents(data: string): string {
  const fresh = `receive_${lowerTag(data)}Pkt`, dup = `receive_dup_${lowerTag(data)}Pkt`;
  return floodPairXml({
    ids: ["evt_rcvd", "evt_rcvdupd"], fresh, dup, typeGuard: `type(pkt) = ${data}`,
    typeLabel: "MFlood_data_g",
    freshComment: "Tier A, DERIVED (D9). The control reception&apos;s guards and actions with the data type in place of the control set. MintRoute M3 receive_dataPkt.",
    typeComment: "MintRoute M3 receive_dataPkt g9. No Tier B hook: update_nbr counts control packets only.",
    dupComment: "Tier A, DERIVED (D9). MintRoute receive_dup_dataPkt: a repeat is consumed off ctlNeighbours and goes no further. A new event modifying the abstract ctlNeighbours: the same B7 trade as the control duplicate (settled 2026-09-20), with the thesis&apos;s precedent (App. A p. 314).",
  });
}

// The pattern's own name for the event that creates a data packet (uM2 splits
// creatingPkt into it). The bundled machines already extend it by this name.
const DATA_CREATING_EVENT = "creatingDataPacket";

/**
 * Draft §4.1: every creating event stamps the packet next hop `BROADCAST`, so a
 * packet leaves as a broadcast unless a route says otherwise. One template for
 * all of them, spliced into uM6.
 *
 * The control ones extend the derived `create_<leaf>Pkt` in place. ⚠ The data
 * one does NOT extend `creatingDataPacket` under that name: the base model has
 * an event called `creatingDataPacket`, and the carry keeps the base's version of
 * any name it already has (packetOps.ts carryEvents), so the stamp would never
 * reach the module. It is `create_<data>Pkt extends creatingDataPacket` instead,
 * MintRoute's and RTMCS's own name for it, and supersession retires the base's
 * `creatingDataPacket` exactly as `create_<leaf>Pkt` retires
 * `creatingControlPacket` (user, 2026-10-09).
 *
 * Sources: MintRoute M5 create_dataPkt g17/a13, create_bconPkt g18/a11,
 * create_routePkt g21/a11; RTMCS M5 create_dataPkt g23/a18, create_rreq g20/a14,
 * create_rrep g21/a13, create_controlPkt g20/a14.
 */
function deriveCreatingStamps(raw: RawModel, data: string): string {
  const stamp = (id: string, label: string, refines: string | null, comment: string) =>
    `   <org.eventb.core.event name="${id}" org.eventb.core.convergence="0" org.eventb.core.extended="true" `
    + `org.eventb.core.label="${label}" org.eventb.core.comment="${comment}">`
    + (refines ? `\n      <org.eventb.core.refinesEvent name="refnh" org.eventb.core.target="${refines}"/>` : "")
    + `
      <org.eventb.core.guard name="grdnh" org.eventb.core.label="nh_g1" org.eventb.core.predicate="pkt ∉ dom(pktNextHop)" org.eventb.core.theorem="false"/>
      <org.eventb.core.action name="actnh" org.eventb.core.label="nh_a1" org.eventb.core.assignment="pktNextHop ≔ pktNextHop ∪ {pkt ↦ BROADCAST}"/>
   </org.eventb.core.event>`;
  return [
    ...creatingTargetsOf(raw).map(({ name }, i) => stamp(`nhc${i}`, `create_${lowerTag(name)}Pkt`, null,
      "Draft 4.1: every creating event stamps the packet next hop BROADCAST.")),
    stamp("nhd", `create_${lowerTag(data)}Pkt`, DATA_CREATING_EVENT,
      "Draft 4.1: every creating event stamps the packet next hop BROADCAST. Named as MintRoute and RTMCS name it, so it is carried and supersedes the base model&apos;s creatingDataPacket."),
  ].join("\n");
}

// Remove one static extended stub from a bundled machine (D9: the generic event
// goes where it is split). Only a stub with no children is removed, so an event
// carrying its own guards or actions can never be dropped by this; and it must
// be there exactly once, or the bundle has changed shape.
function dropStub(xml: string, label: string, file: string): string {
  const stub = new RegExp(`^   <org\\.eventb\\.core\\.event [^>\\n]*org\\.eventb\\.core\\.extended="true" `
    + `org\\.eventb\\.core\\.label="${label}">\\r?\\n   </org\\.eventb\\.core\\.event>\\r?\\n`, "gm");
  const hits = xml.match(stub)?.length ?? 0;
  if (hits !== 1)
    throw new Error(`patternExtension: ${file} should hold exactly one empty extended ${label}, `
      + `and holds ${hits}. The bundled machine changed shape.`);
  return xml.replace(stub, "");
}

/**
 * Carry a refined machine's whole interface down into its refinement (§6 item 9).
 *
 * In Event-B a refinement must say what it keeps: a variable it does not
 * redeclare disappears, and so does an event it neither extends nor refines.
 * `instantiateB` keeps pM5 complete from three explicit lists, which is the
 * blind spot the 2026-10-06 audit found for variables. This reads both lists off
 * the parent machine itself, so whatever the parent gains, the child carries.
 *
 * An event is covered when the child lists it by label or refines it (a split).
 *
 * ⚠ THE CHILD'S EVENTS COME OUT IN THE PARENT'S ORDER, because order is
 * behaviour here: the flattener orders events by the leaf machine's own listing
 * (flattener.ts), and the scheduler attempts them in that order. Each parent
 * event is replaced IN PLACE by the child events that list or refine it, or by an
 * empty extended stub; the child's genuinely new events (those covering nothing
 * in the parent) follow at the end, in their own order. Appending the stubs
 * instead would put every refinement ahead of everything it did not touch.
 * Carried variables go before the child's first invariant or event.
 */
function carryDown(child: string, parent: string, file: string): string {
  const [c] = parseModel([{ name: file, xml: child }]).machines;
  const [p] = parseModel([{ name: `parent-of-${file}`, xml: parent }]).machines;
  for (const id of ["cdv", "cde"])
    if (child.includes(`name="${id}`))
      throw new Error(`patternExtension: ${file} already uses the element names carryDown gives `
        + `the parts it adds (${id}…).`);
  const { head, events, tail } = eventBlocks(child, file);
  const declared = new Set(c.variables);
  const vars = p.variables.filter((v) => !declared.has(v)).map((v, i) =>
    `   <org.eventb.core.variable name="cdv${i}" org.eventb.core.identifier="${v}"/>\n`).join("");
  const at = /^ {3}<org\.eventb\.core\.(invariant|event) /m.exec(head);
  const top = !vars ? head : at ? `${head.slice(0, at.index)}${vars}${head.slice(at.index)}` : `${head}${vars}`;

  const placed = new Set<number>();
  const body: string[] = [];
  let stubs = 0;
  for (const pe of p.events) {
    const mine = events.flatMap((e, k) =>
      !placed.has(k) && (e.label === pe.label || e.refines === pe.label) ? [k] : []);
    if (mine.length === 0)
      body.push(`   <org.eventb.core.event name="cde${stubs++}" org.eventb.core.convergence="0" `
        + `org.eventb.core.extended="true" org.eventb.core.label="${pe.label}">\n   </org.eventb.core.event>\n`);
    for (const k of mine) { body.push(events[k].text); placed.add(k); }
  }
  events.forEach((e, k) => { if (!placed.has(k)) body.push(e.text); });
  return `${top}${body.join("")}${tail}`;
}

// A bundled machine split into what precedes its events, the events (one text
// block each, with its label and the event it refines), and what follows.
// ⚠ The events must be one contiguous run, or reordering them would also move
// whatever sat between them; anything else means the file changed shape.
const EVENT_BLOCK =
  /^ {3}<org\.eventb\.core\.event\b[^>]*?(?:\/>|>[\s\S]*?\n {3}<\/org\.eventb\.core\.event>)\r?\n/gm;
function eventBlocks(xml: string, file: string): {
  head: string; tail: string; events: { text: string; label: string; refines?: string }[];
} {
  const found = [...xml.matchAll(EVENT_BLOCK)];
  if (found.length === 0) throw new Error(`patternExtension: ${file} has no events.`);
  const start = found[0].index!;
  const end = found[found.length - 1].index! + found[found.length - 1][0].length;
  if (found.map((m) => m[0]).join("") !== xml.slice(start, end))
    throw new Error(`patternExtension: ${file}'s events are not one contiguous run, so they cannot `
      + "be put in their parent's order. The bundled machine changed shape.");
  return {
    head: xml.slice(0, start), tail: xml.slice(end),
    events: found.map((m) => ({
      text: m[0],
      // The event's own label is on its first line; guards and actions have labels too.
      label: /org\.eventb\.core\.label="([^"]+)"/.exec(m[0].split("\n")[0])![1],
      refines: /<org\.eventb\.core\.refinesEvent [^>]*org\.eventb\.core\.target="([^"]+)"/.exec(m[0])?.[1],
    })),
  };
}

// Splice `add` in after `anchor`. A missing anchor is an error rather than a
// silent no-op -- these files are ours, so one drifting is a bug.
function spliceAfter(xml: string, anchor: string, add: string, file: string, what: string): string {
  if (!add) return xml;
  if (!xml.includes(anchor))
    throw new Error(`patternExtension: ${file} no longer contains the ${what} anchor `
      + `(${anchor.trim().slice(0, 48)}…), so the derived control events cannot be spliced in.`);
  return xml.replace(anchor, `${anchor}\n${add}`);
}

// Both bundled machines declare `pktSeqNo` on this line, and the derived per-leaf
// counters go right after it in each, so the two list their variables in one order.
const PKT_SEQ_NO_VARIABLE = `   <org.eventb.core.variable name="var13" org.eventb.core.identifier="pktSeqNo"/>`;

// Splice the derived parts into the bundled uM4. Each anchor is the last line of
// its kind, so the additions land in a well-formed place.
function instantiate(xml: string, raw: RawModel): string {
  const { vars, invs, inits, events } = deriveControlEvents(raw);
  const flood = deriveFloodEvents(raw).uM4;
  const tx = deriveTransmitEvents(raw).uM4;
  if (!vars && !events && !flood && !tx) return xml;   // nothing declared: nothing to add
  xml = spliceAfter(xml, PKT_SEQ_NO_VARIABLE, vars, "uM4.bum", "variable");
  xml = spliceAfter(xml, `org.eventb.core.predicate="pktSeqNo ∈ PKT ⇸ ℕ" `
    + `org.eventb.core.comment="per-packet sequence number: serves duplicate detection and the missed count, both communication concerns" `
    + `org.eventb.core.theorem="false"/>`, invs, "uM4.bum", "invariant");
  xml = spliceAfter(xml, `      <org.eventb.core.action name="act01" org.eventb.core.label="MPacket_pktSeqNo_int_1" `
    + `org.eventb.core.assignment="pktSeqNo ≔ ∅"/>`, inits, "uM4.bum", "INITIALISATION");
  return spliceBeforeEnd(xml, [events, flood, tx].filter(Boolean).join("\n"), "uM4.bum");
}

// The same treatment for pM5, which carries Tier B's hook onto the derived
// flood events.
//
// ⚠ pM5 USED TO HARDCODE `create_routePkt` and `create_bconPkt` as extended
// events -- MintRoute's leaf names, left behind when option A made the leaves
// derived. On a project that declares no control split those refined events
// that uM4 no longer contains, so the file did not open cleanly in Rodin; on
// one that splits CONTROL differently they named leaves it does not have. They
// are derived here now, from the same leaf list uM4's are.
function instantiateB(xml: string, raw: RawModel): string {
  const creating = creatingTargetsOf(raw).map(({ name: leaf }, i) =>
    `   <org.eventb.core.event name="evt_ctl${i}" org.eventb.core.convergence="0" `
    + `org.eventb.core.extended="true" org.eventb.core.label="create_${lowerTag(leaf)}Pkt">\n`
    + `   </org.eventb.core.event>`).join("\n");
  // The derived transmit refinements must be carried forward too: uM4 splits
  // `start_tx`, so a pM5 that still extended the abstract event would refine one
  // uM4 no longer contains.
  const txStubs = deriveTransmitEvents(raw).labels.map((l, i) =>
    `   <org.eventb.core.event name="evt_tx${i}" org.eventb.core.convergence="0" `
    + `org.eventb.core.extended="true" org.eventb.core.label="${l}">\n   </org.eventb.core.event>`)
    .join("\n");
  // ⚠ AND THE VARIABLES uM4 DERIVED. pM5 refines uM4, and a refinement that
  // leaves out an abstract variable makes it DISAPPEAR -- yet pM5's extended
  // creating and transmit events inherit writes to the per-leaf counters. Until
  // 2026-10-06 only events were spliced here, so pM5 was not a valid Rodin
  // refinement; the C++ never showed it, because the flattener unions every
  // machine's variables. No invariant is spliced: a kept variable keeps the
  // typing uM4 gave it.
  xml = spliceAfter(xml, PKT_SEQ_NO_VARIABLE, deriveControlEvents(raw).vars, "pM5.bum", "variable");
  const add = [creating, deriveFloodEvents(raw).pM5, txStubs].filter(Boolean).join("\n");
  if (!add) return xml;
  return spliceBeforeEnd(xml, add, "pM5.bum");
}

/**
 * The uploaded project, extended by the bundled pattern.
 *
 * Returns the shape the emitter already consumes for structure 3, so the
 * carrying machinery is unchanged — what changed is only where the second
 * model comes from. The base of the pair stays the uploaded project alone;
 * this is that same project plus the extension, which is what makes the new
 * events (create_routePkt, create_bconPkt, add_newEntry, update_nbr) the
 * difference between the two.
 */
export function patternExtensionFor(files: EbFiles, base: string,
  routing?: RoutingStyle, nextHop = false): { files: EbFiles; machine: string } {
  // Checked before the project is read: an unknown routing is refused by name,
  // and one the structure cannot carry (dsr is structure 4 only, which is what
  // `nextHop` builds) by its profile's rule, as the pipeline does.
  const structure = nextHop ? 4 : 3;
  if (routing !== undefined) checkRoutingStructure(routing, structure);
  const project = parseModel(files);

  const declared = new Set(project.machines.flatMap((m) => m.variables));
  const missing = REQUIRED_BASE_STATE.filter((v) => !declared.has(v));
  if (missing.length > 0)
    throw new Error(
      `The pattern extension (PPkt + PRouteTable) refines the CommPattern, and this project does `
      + `not declare ${missing.join(", ")}. Structure ${structure} carries that extension, so it only applies `
      + `to a project built on the pattern. For a model that is not, use structure 2 from the `
      + `command line (npm run generate -- <project> <out> --v2).`);

  // THE DEFAULT APPLIES ONLY TO A PROJECT WHOSE CONTROL SET IS THE ONE IT
  // SPLITS, AND ONLY WHERE THAT SET IS NOT ALREADY SPLIT.
  //
  // Both halves are load-bearing and neither is hypothetical:
  //
  //   already split  — two partitions of one set are CONTRADICTORY in Event-B
  //                    rather than additive, which is option A's own argument
  //                    and the reason the default must stand down rather than
  //                    be added alongside.
  //   another set    — the bundled file splits CONTROL. A project whose control
  //                    set is FLOOD, or which declares none, would receive a
  //                    partition of a set it does not have.
  //
  // WHICH bundled split is read off the project's shape (routingStyleOf) when
  // no routing is given. Only one is ever added: they partition the same set
  // differently and would contradict each other.
  //
  // ⚠ OR BY THE CALLER (`routing`, the CLI's `--routing`). Every routing comes
  // from the pattern the tool ships, and the input is never edited to say which
  // (user, 2026-09-27: "we not try to edit the input, everything that we build
  // came from pattern"), so a project that names no sink can still be generated
  // any way. It only ever chooses between the TOOL's splits: a project
  // that declares its own, or whose control set is not the one they split, is
  // REFUSED rather than silently left as it is — a flag that does nothing is the
  // failure this project has paid for before.
  const split = routingProfile(resolveRouting(routing, project.contexts)).split;
  const ctlSet = controlSetOf(project);
  const ownLeaves = controlLeavesOf(project);
  if (routing !== undefined && ownLeaves.length > 0)
    throw new Error(`--routing ${routing} chooses between the tool's bundled control splits, and `
      + `this project declares its own (${ownLeaves.join(", ")}), which is what it gets. Drop --routing.`);
  if (routing !== undefined && ctlSet !== split.splits)
    throw new Error(`--routing ${routing} applies a split of ${split.splits}, and this project's `
      + `control set is ${ctlSet ?? "not declared"}. Drop --routing.`);
  const useDefault = ctlSet === split.splits && ownLeaves.length === 0;
  const withCtl: EbFiles = useDefault ? [...files, { name: split.file, xml: split.xml }] : files;

  // ⚠ RE-PARSED, and this is the whole of why the context alone is not enough.
  // Every derivation below reads the control LEAVES off a parsed model, and
  // `project` is the upload without the bundle — so deriving from it would find
  // no leaves, emit no per-leaf creating events, and ship a module whose only
  // visible change is two dead constants. The leaves have to be in the model
  // the derivation reads.
  const raw = useDefault ? parseModel(withCtl) : project;

  // Retarget onto the machine being generated from, and instantiate the
  // per-leaf creating events from whichever control split is in play. `uM4` is
  // authored against the pattern's own `pM3`, and a project whose machine has
  // another name would leave that refinement dangling.
  // ⚠ uM4 must SEE the context that declares the leaves its derived events
  // name. This changes no emitted C++ — the emitter merges every context it is
  // given and never reads `sees` — but a machine whose events guard
  // `type(pkt) = BEACON` while seeing a context that does not declare BEACON
  // will not open in Rodin, and these files ship as real Rodin sources
  // precisely so they can be proved and reviewed there.
  // ⚠ AND SO MUST pM5, which refines uM4: a refinement has to see its
  // abstraction's contexts. The swap used to reach uM4 alone (2026-09-27 bug
  // hunt), leaving pM5 on C1 — so ONE helper, applied to both.
  const seeSplit = (xml: string, file: string): string => {
    if (!useDefault) return xml;
    const sees = (c: string) =>
      `<org.eventb.core.seesContext name="sees1" org.eventb.core.target="${c}"/>`;
    if (!xml.includes(sees(SEES_WITHOUT_SPLIT)))
      throw new Error(`patternExtension: ${file} no longer sees ${SEES_WITHOUT_SPLIT}, so the `
        + `bundled control split cannot be wired to it. The extension changed shape.`);
    return xml.replace(sees(SEES_WITHOUT_SPLIT), sees(split.ctx));
  };

  const retarget = (f: { name: string; xml: string }) => {
    if (f.name === "pM5.bum") return { ...f, xml: instantiateB(seeSplit(f.xml, f.name), raw) };
    if (f.name !== "uM4.bum") return f;
    // ⚠ Loud, because a silent miss here is invisible until Rodin: uM4 would
    // keep refining `pM3`, a machine the user's project does not contain, and
    // the generated C++ would be fine while the Event-B would not open.
    const refines = (m: string) =>
      `<org.eventb.core.refinesMachine name="ref1" org.eventb.core.target="${m}"/>`;
    let xml = f.xml;
    if (base !== AUTHORED_AGAINST) {
      if (!xml.includes(refines(AUTHORED_AGAINST)))
        throw new Error(`patternExtension: uM4.bum no longer refines ${AUTHORED_AGAINST}, so it `
          + `cannot be retargeted onto ${base}. The bundled extension changed shape.`);
      xml = xml.replace(refines(AUTHORED_AGAINST), refines(base));
    }
    return { ...f, xml: instantiate(seeSplit(xml, f.name), raw) };
  };

  const bundle = BUNDLED.map(retarget);
  // A new array: the caller's list is theirs.
  if (!nextHop) return { files: [...withCtl, ...bundle], machine: PATTERN_EXTENSION_LEAF };

  // ── Structure 4, built FROM structure 3's instantiated machines ──────────
  // D9 (draft §4.5): the generic start_tx and receive go where they are split,
  // so uM4 and pM5 stop extending them, and uM4 gains the data receptions. Then
  // item 9: pM5 carries down whatever uM4 now has that it does not list, and uM6,
  // with its own state, events and the creating stamps, carries down all of pM5.
  const xmlOf = (name: string): string => {
    const f = bundle.find((b) => b.name === name);
    if (!f) throw new Error(`patternExtension: the instantiated bundle has no ${name}.`);
    return f.xml;
  };
  //
  // ⚠ Both splits exist whenever the project has a control set, and structure 4
  // needs them: `_bct`/`_fwd` refine `start_tx_otherPkt`, and the data receptions
  // sit beside the control one. So a project without one is refused here, rather
  // than given a uM6 that refines an event its pM5 does not have.
  const ctl = controlSetOf(raw);
  if (!ctl)
    throw new Error("Structure 4 splits the data transmit that the pattern extension derives beside "
      + "the control one, and this project declares no control set (no `type(pkt) ∈ <set>` guard), "
      + "so there is nothing to split. Use structure 3.");
  const data = dataTypeOf(raw, ctl);
  if (!data)
    throw new Error(`Structure 4 derives one data reception beside the control one, and this `
      + `project's packet-type partition is not "${ctl} and one other type", so there is no single `
      + `data type to receive. Use structure 3.`);
  const d9 = (xml: string, file: string): string =>
    dropStub(dropStub(xml, "start_tx", file), "receive", file);
  const um4 = spliceBeforeEnd(d9(xmlOf("uM4.bum"), "uM4.bum"), deriveDataReceiveEvents(data), "uM4.bum");
  const pm5 = carryDown(d9(xmlOf("pM5.bum"), "pM5.bum"), um4, "pM5.bum");
  const um6 = carryDown(
    spliceBeforeEnd(seeSplit(uM6, "uM6.bum"), deriveCreatingStamps(raw, data), "uM6.bum"), pm5, "uM6.bum");
  return {
    files: [...withCtl, { name: "uM4.bum", xml: um4 }, { name: "pM5.bum", xml: pm5 },
      { name: "uM6.bum", xml: um6 }],
    machine: NEXT_HOP_LEAF,
  };
}
