// The evidence behind the packet-field storage (storage.ts). Storage is chosen for
// every packet field the model declares, whatever its name, and works by the SHAPE
// of a clause, so the evidence is recorded per shape. Each citation is
// "Project.event:field" -- a real clause of that event, on that field, that the
// catalogue writes onto the chunk -- and packetRulesEvidence.test.ts checks every one of
// them against the flattened corpora. A kind with no citation would be a rule
// with no evidence, and composeRules refuses it.
//
// (Until 2026-12-13 the table was keyed by field name, so a model that named a
// field differently got none of these rules: its reads and writes fell through
// to the plain catalogue's map rules and went to a machine map nothing reads.)
//
// Citations from "Bundle" are the tool's own shipped machines (structure 4),
// admitted by decision O2 (2026-10-09); "AppLayer" is the pattern project, the
// only corpus that spells a packet-field read as a relational image.
export type PacketRuleKind =
  "GET" | "IMG" | "SET" | "SET_KEY" | "DOM" | "DOM_NOT" | "DEL" | "DEL_MAPLET" | "MEM" | "ARITH";
export const PACKET_EVIDENCE: Record<PacketRuleKind, string[]> = {
  GET: [
    "MintRoute.create_dataPkt:initialSrcAddr", "RTMCS.create_dataPkt:initialSrcAddr",
    "RTMCS.dest_recv_rreqPkt:finalDestAddr", "RTMCS.final_tx_pkt:finalDestAddr",
    "RTMCS.receive_rreqPkt:finalDestAddr", "MintRoute.send_down:pktSeqNo",
    "RTMCS.send_down:pktSeqNo", "MintRoute.send_down:pktSrc", "RTMCS.send_down:pktSrc",
    "MintRoute.send_down:pktFwdr", "RTMCS.send_down:pktFwdr", "MintRoute.send_down:pktData",
    "RTMCS.send_down:pktData", "MintRoute.send_down:pktNbHops", "RTMCS.send_down:pktNbHops",
    "MintRoute.update_nbr:netSeqNo", "RTMCS.add_bwdRouteEntry:netSeqNo",
    "MintRoute.find_neighbours:vPktDestAddr", "MintRoute.send_down:pktDestAddr",
    "RTMCS.send_up:vPktData", "RTMCS.send_down:netDestAddr",
  ],
  IMG: [
    "AppLayer.creatingControlPacket:finalDestAddr", "AppLayer.creatingDataPacket:finalDestAddr",
  ],
  SET: [
    "RTMCS.create_rreq:finalDestAddr", "RTMCS.create_rrep:finalDestAddr",
    "RTMCS.create_dataPkt:finalDestAddr", "MintRoute.create_bconPkt:pktSeqNo",
    "MintRoute.create_routePkt:pktSeqNo", "MintRoute.create_bconPkt:pktSrc",
    "MintRoute.create_routePkt:pktSrc", "MintRoute.create_bconPkt:pktFwdr",
    "MintRoute.create_routePkt:pktFwdr", "MintRoute.create_bconPkt:pktData",
    "MintRoute.create_routePkt:pktData", "MintRoute.create_bconPkt:pktNbHops",
    "MintRoute.create_routePkt:pktNbHops", "MintRoute.send_down:vPktDestAddr",
    "MintRoute.create_bconPkt:pktDestAddr", "MintRoute.create_routePkt:pktDestAddr",
    "RTMCS.send_down:vPktData", "RTMCS.create_rreq:netDestAddr", "RTMCS.create_rrep:netDestAddr",
    "RTMCS.send_down:envDestAddr", "RTMCS.create_rrer:pktErrND", "Bundle.create_dataPkt:pktNextHop",
    "Bundle.start_tx_dataPkt_bct:pktNextHop", "Bundle.start_tx_dataPkt_fwd:pktNextHop",
  ],
  SET_KEY: [
    "MintRoute.start_tx_bconPkt:netSeqNo", "RTMCS.start_tx_rrep:netSeqNo",
  ],
  DOM: [
    "RTMCS.create_rrer:initialSrcAddr", "RTMCS.receive_rreqPkt:finalDestAddr",
    "RTMCS.clear_pkt:finalDestAddr", "RTMCS.dest_recv_rreqPkt:finalDestAddr",
    "MintRoute.send_down:pktSeqNo", "RTMCS.send_down:pktSeqNo", "MintRoute.send_down:pktSrc",
    "RTMCS.send_down:pktSrc", "MintRoute.send_down:pktFwdr", "RTMCS.send_down:pktFwdr",
    "MintRoute.send_down:pktData", "RTMCS.send_down:pktData", "MintRoute.send_down:pktNbHops",
    "RTMCS.send_down:pktNbHops", "MintRoute.find_neighbours:vPktDestAddr",
    "MintRoute.send_down:pktDestAddr", "RTMCS.send_up:vPktData", "RTMCS.send_down:netDestAddr",
  ],
  DOM_NOT: [
    "MintRoute.create_bconPkt:pktSeqNo", "MintRoute.create_routePkt:pktSeqNo",
    "MintRoute.create_bconPkt:pktSrc", "MintRoute.create_routePkt:pktSrc",
    "MintRoute.create_bconPkt:pktFwdr", "MintRoute.create_routePkt:pktFwdr",
    "MintRoute.create_bconPkt:pktData", "MintRoute.create_routePkt:pktData",
    "MintRoute.create_bconPkt:pktNbHops", "MintRoute.create_routePkt:pktNbHops",
    "MintRoute.send_down:vPktDestAddr", "MintRoute.create_bconPkt:pktDestAddr",
    "MintRoute.create_routePkt:pktDestAddr", "RTMCS.send_down:vPktData",
    "RTMCS.create_rreq:netDestAddr", "RTMCS.create_rrep:netDestAddr", "RTMCS.send_down:envDestAddr",
    "RTMCS.create_rrer:pktErrND", "Bundle.create_dataPkt:pktNextHop",
  ],
  DEL: [
    "RTMCS.clear_pkt:finalDestAddr", "MintRoute.send_down:pktSeqNo", "RTMCS.send_down:pktSeqNo",
    "RTMCS.clear_pkt:pktSeqNo", "MintRoute.send_down:pktSrc", "RTMCS.send_down:pktSrc",
    "MintRoute.send_down:pktFwdr", "RTMCS.send_down:pktFwdr", "RTMCS.clear_pkt:pktFwdr",
    "MintRoute.send_down:pktData", "RTMCS.send_down:pktData", "RTMCS.clear_pkt:pktData",
    "MintRoute.send_down:pktNbHops", "RTMCS.send_down:pktNbHops", "RTMCS.clear_pkt:pktNbHops",
    "MintRoute.send_down:pktDestAddr", "RTMCS.send_up:vPktData", "RTMCS.clear_pkt:netDestAddr",
  ],
  DEL_MAPLET: [
    "RTMCS.send_up:envDestAddr",
  ],
  MEM: [
    "RTMCS.create_rreq:finalDestAddr", "RTMCS.create_rrep:finalDestAddr",
    "MintRoute.update_nbr:pktFwdr", "RTMCS.send_up:envDestAddr",
    "RTMCS.invalidate_neighbour:pktErrND",
  ],
  ARITH: [
    "MintRoute.receive_controlPkt:pktNbHops", "MintRoute.receive_dataPkt:pktNbHops",
  ],
};
