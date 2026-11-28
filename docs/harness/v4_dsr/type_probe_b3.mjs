// STAGE-3 ADAPTATION (type_probe_b3.mjs): the same probe as type_probe.mjs with ONE change, the way a per-type event is found.
// type_probe.mjs anchors on `firedCount["<event>"]++;`. Since phase 6 stage 3 (B3) a converted binder ends in
// `return fired("<event>", <call>);` instead; this probe accepts either form, once per event, counts with the SAME text
// in the same place (after the event fired, before the binder returns true), and throws if an event matches neither or both.
// It prints which form each event used. type_probe.mjs is kept unchanged as the historical probe.
//
// Per-TYPE instrumentation of the staged module (structure 4, DSR split, with
// the DSR test code pasted in; ../v4_aodv's probe with the DSR sendRREQ anchor). A probe, not a generator change. Backs up
// EbWsn.cc and refuses to run over a stale backup.
//
//   node type_probe.mjs <harness-dir>           instrument
//   node type_probe.mjs <harness-dir> restore   put it back, delete the backup
//
// ../v4_mintroute's type_probe.mjs without MintRoute.cc, with the RREQ transmit
// the test code edits (sendRREQ builds an AodvRreqPkt, plan §6) counted as a
// frame built, so law P3 (frames built = send_down, per type) covers it. An RREP
// is the test code's own frame (sent by sendAODVPacket, received by handleRREP
// before the model's arrival), so it is in no per-type law: only the model's
// types are (plan §8: per-type laws for RREQ only).
//
// For every node and every packet type it counts: created, start_tx, send_down,
// wireTx (frames built), wireRx (frames that reached the arrival), accept, dup,
// fwdr, dest -- and the DISTINCT originators whose packets of that type this node
// accepted (reach).
import { readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const CC = join(dir, "EbWsn.cc");
const BAK = `${CC}.typebak`;

if (process.argv[3] === "restore") {
  if (existsSync(BAK)) { copyFileSync(BAK, CC); rmSync(BAK); }
  console.log("restored, backup removed");
  process.exit(0);
}
if (existsSync(BAK)) throw new Error("a backup already exists -- restore first");
copyFileSync(CC, BAK);

let cc = readFileSync(CC, "utf8");
const count = (s) => cc.split(s).length - 1;
function once(anchor, replacement) {
  const n = count(anchor);
  if (n !== 1) throw new Error(`anchor matched ${n} times: ${anchor}`);
  cc = cc.replace(anchor, replacement);
}
function every(anchor, replacement, expect) {
  const n = count(anchor);
  if (n !== expect) throw new Error(`anchor matched ${n} (not ${expect}) times: ${anchor}`);
  cc = cc.split(anchor).join(replacement);
  return n;
}

once('#include "EbWsn.h"\n', [
  '#include "EbWsn.h"',
  "#include <tuple>",
  "static std::map<std::tuple<int,std::string,int>, long> LEAF_cnt;  // [TYPE-PROBE]",
  "static std::set<std::tuple<int,int,int>> LEAF_reach;            // [TYPE-PROBE] (node, type, originator)",
  "",
].join("\n"));

const EVENTS = ["send_down", "fwdr_receive_pkt", "dest_recv_pkt", "start_tx_controlPkt",
  "receive_controlPkt", "receive_dup_controlPkt"];
const FORMS = [];
for (const e of EVENTS) {
  const a = `firedCount["${e}"]++;`;
  const extra = e === "receive_controlPkt"
    ? ` if (pktOf(pkt)) LEAF_reach.insert(std::make_tuple(getId(), (int)pktOf(pkt)->getType(), (int)pktOf(pkt)->getInitialSrcAddr()));`
    : "";
  const probe = `LEAF_cnt[std::make_tuple(getId(), std::string("${e}"), pktOf(pkt) ? (int)pktOf(pkt)->getType() : -1)]++;${extra} /* [TYPE-PROBE] */`;
  const nOld = count(a);
  const nNew = count(`fired("${e}",`);
  const line = new RegExp(String.raw`^( *)return fired\("${e}", (.*)\);$`, "m").exec(cc);
  if (nOld === 1 && nNew === 0) {
    once(a, `${a} ${probe}`);                                   // Stage 1/2 module: exactly the original instrumentation
    FORMS.push(`${e}:firedCount`);
  } else if (nOld === 0 && nNew === 1 && line) {
    // Stage 3 module: the lambda holds the same declarations, so `pkt` is in scope at the fire line. The count is added after
    // the event fired and was counted, before the binder returns true: the same moment as in the original.
    cc = cc.replace(line[0], () => `${line[1]}if (fired("${e}", ${line[2]})) { ${probe} return true; }\n${line[1]}return false;`);
    FORMS.push(`${e}:fired()`);
  } else {
    throw new Error(`event ${e}: cannot be identified (firedCount form x${nOld}, fired() form x${nNew}, line ${line ? "found" : "not found"}) -- refusing to skip or reclassify it`);
  }
}
// An event counted per type must never be a creating binder in the fired() form (the creating events are found by the original anchor below).
if (/fired\("create_\w+Pkt"/.test(cc)) throw new Error("a creating event is written in the fired() form; this probe does not know how to count it");
const created = [...cc.matchAll(/firedCount\["(create_\w+Pkt)"\]\+\+;/g)].map((m) => m[1]);
if (created.length === 0) throw new Error("no create_<leaf>Pkt success line found");
for (const e of created) {
  const a = `firedCount["${e}"]++;`;
  once(a, `${a} LEAF_cnt[std::make_tuple(getId(), std::string("created"), pktOf(pkt) ? (int)pktOf(pkt)->getType() : -1)]++; /* [TYPE-PROBE] */`);
}

const TX = "    LEAF_cnt[std::make_tuple(getId(), std::string(\"wireTx\"), (int)held->getType())]++; // [TYPE-PROBE]\n";
const nGen = every("    if (held == nullptr) return;\n    auto chunk = makeShared<PPkt>(*held);\n",
  "    if (held == nullptr) return;\n" + TX + "    auto chunk = makeShared<PPkt>(*held);\n", 3);
once("    if (held == nullptr) return;\n    // [DSR test code] the request goes out with its option: the originator's\n",
  "    if (held == nullptr) return;\n" + TX + "    // [DSR test code] the request goes out with its option: the originator's\n");

once("    PktId _pkt = localIdFor(_wire.get());\n",
  "    LEAF_cnt[std::make_tuple(getId(), std::string(\"wireRx\"), (int)_wire->getType())]++; // [TYPE-PROBE]\n    PktId _pkt = localIdFor(_wire.get());\n");

once("void EbWsn::finish() {\n", [
  "void EbWsn::finish() {",
  "    { for (auto& e : LEAF_cnt) if (std::get<0>(e.first) == getId()) // [TYPE-PROBE]",
  '        recordScalar(("LEAF_" + std::get<1>(e.first) + "_t" + std::to_string(std::get<2>(e.first))).c_str(), e.second);',
  "      std::map<int, long> reach; for (auto& r : LEAF_reach) if (std::get<0>(r) == getId()) reach[std::get<1>(r)]++;",
  '      for (auto& r : reach) recordScalar(("LEAF_reach_t" + std::to_string(r.first)).c_str(), r.second); }',
  "",
].join("\n"));
writeFileSync(CC, cc, "utf8");
console.log(`per-type events found via: ${FORMS.join(", ")}`);
console.log(`instrumented [TYPE-PROBE]: ${created.length} creating events (${created.join(", ")}), ${nGen} generated send methods + sendRREQ`);
