import { describe, it, expect } from "vitest";
import type { FlatEvent } from "../src/engine/types";
import type { PacketField } from "../src/engine/packetModel";
import { deliveryPacketParamOf } from "../src/engine/mediumBinding";

// The delivery event's packet parameter (mediumBinding.ts). A delivery that
// restores the node's fields names it in the restore action; the network
// pair's copy-only send_up (structure 4's uM6, design §4, option (i)) restores
// nothing and names it only through the wire copies it reads back.

const field = (ebName: string): PacketField =>
  ({ name: ebName, ebName, cppType: "int", source: "variable", total: false });
const fields = [field("pktFwdr"), field("pktData")];
const ev = (guards: string[], actions: string[]): FlatEvent =>
  ({ label: "send_up", parameters: ["x", "pkt", "nbrs", "fwdr", "data"], guards, actions });
const wire = ["vPktFwdr", "vPktData"];

const copyOnly = ev(
  ["x ↦ pkt ∈ sentDown", "x ↦ pkt ∈ channel", "nbrs = ran({pkt} ◁ envNeighbours)",
    "pkt ∈ dom(vPktFwdr) ∧ fwdr = vPktFwdr(pkt)", "pkt ∈ dom(vPktData) ∧ data = vPktData(pkt)"],
  ["channel ≔ channel ∖ {x ↦ pkt}", "envNeighbours ≔ ∅", "vPktFwdr ≔ {pkt} ⩤ vPktFwdr",
    "vPktData ≔ {pkt} ⩤ vPktData"]);

describe("deliveryPacketParamOf", () => {
  it("recognises a copy-only delivery by the wire copies it reads", () => {
    expect(deliveryPacketParamOf(copyOnly, fields, wire)).toBe("pkt");
  });

  it("still takes a restoring delivery's parameter from its restore action", () => {
    const restoring = ev(copyOnly.guards, [...copyOnly.actions,
      "pktFwdr ≔ pktFwdr ∪ {p2 ↦ fwdr}"]);
    // The restore names `p2`; the wire reads name `pkt`. The restore wins, as
    // before the copy-only case existed, so M4Wsn/M6Wsn bind as they did.
    expect(deliveryPacketParamOf(restoring, fields, wire)).toBe("p2");
  });

  it("reads only the transmit's wire copies, not any function of a packet", () => {
    expect(deliveryPacketParamOf(copyOnly, fields, [])).toBeUndefined();
    expect(deliveryPacketParamOf(copyOnly, fields, ["vPktOther"])).toBeUndefined();
  });
});
