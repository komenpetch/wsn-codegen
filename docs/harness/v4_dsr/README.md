# v4_dsr

Structure 4 with the DSR split (`EbWsn`) on the old SensorScope field: the
WBAN/DSR case study (HCMS). **Since 2026-11-28 the DSR code is rebuilt from
DSR-UU**, which is also the baseline (`design/V4_DSR_UU_Plan.md`). The DSR-UU
baseline itself runs in `../v4_dsruu_fix`.

## Files (current)

| File | What it is |
|---|---|
| `EbWsn.{h,cc,ned}` | the generated module (`npm run generate -- AppLayer <dir> --v4 --routing dsr`, branch `v4-network-pair`) with the DSR code pasted in: `scratch/v4_dsr_uu/paste_dsr_uu/edited/` (18 steps, `GUIDE.md` there) |
| `SensorScopeNetwork.ned` | the old field (the sink's only neighbour is sensor6) |
| `omnetpp.ini` | `Control`, `Route360` ×5, `FailSensor5`, `FailSensor6`, with their expected results; the earlier `[Config Baseline]` is kept, marked withdrawn |
| `build.sh`, `run.sh` | build and run; the executable is named after the folder |
| `route.mjs <run.sca>` | every cached path against the field's links, retry times against DSR-UU's, the model's and INET's routes against the chosen path (`--requests` for a requests-only run) |
| `tree_svg.mjs <run.sca> <run-tree.svg>` | a route picture against its run's results |
| `invariants.sh` | conservation laws, restated for DSR-UU's retries; `SCA=<file>` checks a recorded run |
| `type_check_b3.sh . <label> <time> <config> <run>` | per-packet-type laws, with `type_probe_b3.mjs`; works on a copy |
| `leak_check.sh <time> <config> <run>` | no delivery left unconsumed; restores the module |
| `type_check.sh`, `type_probe.mjs` | the older per-type probe, for modules before the binder change; not used now |
| `DSRRoute.*`, `CTL6.*`, `DSRPkt.msg`, `baseline_dsr.mjs`, `similarity_dsr.mjs`, `compare_dsr.mjs` | the withdrawn earlier baseline and its scripts (history only) |

Results: `results/` holds the rebuilt module's runs; `results_before_rebuild/`
the earlier module's.

## Rebuilt from DSR-UU (2026-11-28)

- Runs (360 s; Control 60 s), events: Control #26590; Route360 #34037 #32505
  #36169 #36350 #33574; FailSensor5 #34564; FailSensor6 #87240. Every sensor
  that can reach the sink gets a path, all of them shortest.
- Checks, all green from this folder: `route.mjs` and `tree_svg.mjs` on the
  seven DSR runs, `invariants.sh` on all eight, `type_check_b3.sh` on Route360
  #0 and #3, `leak_check.sh` on Route360 #0, #3 and FailSensor5. The results
  equal the ones tested while building it (`scratch/v4_dsr_uu/step7/`).
- Compared with DSR-UU, sensor by sensor, over five runs
  (`scratch/v4_dsr_uu/compare_uu.mjs`): same path 30 of 40, same first hop 31,
  same hop count 39; paths longer than the shortest: ours 0, DSR-UU 1;
  requests 129 against 210. DSR-UU also sends and learns from data, so counts
  and times are not like for like.
- Scores against modified DSR-UU (test support removed): complexity 3.54
  against 4.39 per function; the 25 main functions precision 40.65 %, recall
  16.06 %, F 23.03 %; all files F 4.41 %
  (`scratch/v4_dsr_uu/similarity_rebuild_2026-11-28.txt`,
  `complexity_dsr_rebuild_2026-11-28.txt`).
- The checkers `invariants.sh` and `type_probe_b3.mjs` are made from the
  earlier scripts by `scratch/v4_dsr_uu/checks/make_checks.mjs`.

## The mirror

`wsn-codegen/docs/harness/v4_dsr/` holds this folder's source files (not
`EbWsn.*`, the Makefile, `out/`, results, logs or the executable). DSR-UU's
own sources (GPL) are not copied there.

---

# History: the module before the rebuild

Everything below describes the earlier DSR v4 (first version, with its own
`DSRRoute` baseline). Its files are in
`scratch/v4_dsr_backup_2026-11-28/v4_dsr/`.

Structure 4 with the DSR split (`EbWsn`) on the old SensorScope field: the
WBAN/DSR case study (HCMS) of the v4 DSR plan, `design/V4_DSR_Plan.md`.

## Files

| File | What it is |
|---|---|
| `EbWsn.{h,cc,ned}` | `npm run generate -- AppLayer <dir> --v4 --routing dsr` (wsn-codegen 3f68fb5 + the uncommitted AODV and DSR names tables) |
| `SensorScopeNetwork.ned` | the old field, copied from `../v4_aodv` (the sink's only neighbour is sensor6) |
| `omnetpp.ini` | `[General]` = `../v4_aodv`'s verbatim (-85 dBm, 250 kbps); `[Config Control]`, `Route360`, `Route360Plain`, each with its prediction and result |
| `build.sh`, `run.sh` | as `../v4_aodv`'s; the executable is named after the folder |
| `DSRRoute.{h,cc,ned}`, `CTL6.{h,cc}`, `DSRPkt.msg` | the DSR baseline (2026-10-27): an INET network protocol shaped on the Final Report's printed MiXiM `DSRRoute`, with its wrapper `DSRRouteNetworkLayer`; see "The DSR baseline" below |
| `similarity_dsr.mjs [module.cc] [--self]` | the v4 DSR module scored against `DSRRoute.cc` on the printed functions; see "Score and run comparison" below |
| `compare_dsr.mjs <Route360-#r.sca> <Baseline-#r.sca>` | v4 DSR beside the baseline, sensor by sensor: paths, hop counts, first-route times |
| `baseline_dsr.mjs <Baseline-#r.sca>` | the baseline's report: each sensor's path against the field, deliveries by path and by flood, RREQ/RREP counts; FAIL, REFUSE or GREEN |

## Build and run

From PowerShell:

```powershell
$env:MSYSTEM='CLANG64'; $env:CHERE_INVOKING='1'
& 'C:\Users\Komen\Desktop\omnetpp-6.3.0\tools\win32.x86_64\usr\bin\bash.exe' -l /c/Users/Komen/Desktop/Proj/Simulation/v4_dsr/build.sh
```

and the same with `run.sh` (`CONFIG=Control` is the default).

## Step 1 (2026-10-24)

The generator's `--routing dsr`: the RREQ/RREP/RRER partition in its own
context (`C2_dsr`), and the RREQ transmit named `sendRREQ` after the Final
Report (printed p.48); nothing named after INET's AODV. The module is
`../v4_aodv`'s with AODV's names undone, so Control behaves identically: event
#26590, 649 of 649 scalars equal to `../v4_aodv/results/Control-#0.sca`.

## Step 3 (2026-10-24): the DSR test code and the route test

The staged `EbWsn.{h,cc,ned}` are now the edited files from
`scratch/v4_dsr_2026-10-24/paste_dsr/edited/` (13 pasted edits, every line
marked `[DSR test code]`, active only with `dsr = true`).

| File | What it checks |
|---|---|
| `route.mjs <sca> SensorScopeNetwork.ned` | every sensor's cached path against the field (links from the `.ned` positions and the `.sca`'s radio parameters): FAIL, REFUSE (wrong config, sensitivity or rate) or GREEN, with each path, its shortest length and the counters |
| `invariants.sh` | `../v4_aodv`'s battery with the DSR counters (`SCA=<file> ./invariants.sh` checks a recorded run) |
| `type_check.sh`, `leak_check.sh` | per-type conservation and stuck deliveries; each instruments, builds, runs and restores the module |

Results (`results/`):

- Control on the edited files: event #26590, as step 1.
- Route360 (360 s, seed sets 0-4): GREEN x5, RREQs 8/8/8/8/10, all routed by
  12.1 s, no queue overflow; 6 of 40 paths one hop longer than shortest (the
  rebroadcast race; see the ini).
- Route360Plain (route record free on the air): GREEN x5, RREQs 8/9/11/8/11,
  6 of 40 longer.
- `invariants.sh` GREEN on all 11 runs; type and leak checks GREEN on
  Route360 #0.

Run, for example, `CONFIG=Route360 ./run.sh`, then
`node route.mjs "results/Route360-#0.sca" SensorScopeNetwork.ned` from the Bash
tool (`node` is not on the OMNeT++ shell's PATH).

## Step 4 (2026-10-24): the failure tests

`[Config FailSensor5]` and `[Config FailSensor6]`: one node dead from 1 s,
before the first RREQ (timers first fire at 5.1-5.9 s), 360 s, one run each.
`route.mjs` refuses a failure run unless exactly the named node failed and
it sent no model frame before failing.

- FailSensor5 (#26100): GREEN; the seven living sensors routed by 10.1 s,
  none through sensor5, 7 RREQs.
- FailSensor6 (#124896): GREEN; no sensor has a path; 71 RREQs on each living
  sensor (497 in all), no RREP.
- `invariants.sh` GREEN on both; type and leak checks GREEN on FailSensor5.

## Step 5 (2026-10-24): the tree drawing

The test code's TREE DRAWING block (plan B3 a) draws the routes and changes
nothing else: every run above ends at the same event, with every scalar equal.

- With `dsr` on, the sink writes `results/<config>-#<run>-tree.svg` at the end
  of each run:
  - an arrow from each sensor to its path's first hop, blue, or red where
    following first hops never reaches the sink;
  - the path's hop count inside each node, and the radio links heard;
  - a failed node grey with a cross;
  - every sensor's whole path listed below the field, marked where it is not
    its first hop's own path. A DSR route belongs to its originator, so the
    arrows alone do not show it.
- In Qtenv each sensor's arrow follows its cached path (its tooltip is the
  whole path); a failed node turns red.
- `node tree_svg.mjs results/<run>.sca results/<run>-tree.svg` checks a picture
  against its run, reading only the picture and the `.sca`.

## Step 6 (2026-10-24): the paste guide and the user folder

`scratch/v4_dsr_2026-10-24/paste_dsr/GUIDE.md` gives the fifteen paste steps
(made from the same edit list as the staged files). `Proj/copy-sim-dsr/` holds
these three files with the same field, the same settings and each config's
expected result, ready to import into the IDE as a project of its own; built
from scratch, every run there equals the run recorded here.

## The DSR baseline (2026-10-27)

`design/V4_DSR_Plan.md` section 13 settles it (Q1-Q16). `DSRRoute` is an INET
4.5 network protocol in the style of this project's MintRoute port, carrying
the Final Report's printed function names (Fig 6.8-6.12): `handleUpperMsg`
(Fig 6.9, statement by statement), `handleLowerMsg` (Fig 6.10), `reverseRoute`
(Fig 6.11; the printed loop runs past entry 0 and returns nothing, so here it
stops at entry 0), `sendRREQ`, `sendRREP`, `updateRouteCacheTable`,
`selectRoute`. It holds the controller `CTL6` as `ctl6`, whose methods are the
Fig 6.8 events, each written from the RTMCS M6 event of the same name with the
route tables replaced by the path and the route cache, and from Q16's choices
(first path kept; an RREP known by the sink and its own number; one control
counter for RREQ and RREP, one for data; the hop limit at `MAX_PATHLEN`; next
hop = the entry after the node's own). On demand: a datagram with no cached
path is broadcast and flooded and starts an RREQ; only the sink answers;
only the originator caches. Every frame carries a 116 B header. No RRER.
⚠ Not independent of the v4 DSR test code: both come from the same sources.

Its protocol is `dsrroute` (ethertype 0x86FA), looked up in the current
network's group on every call as the generated `ebProtocol()` is; SensorApp
finds it by that name. GlobalArp runs on module-path addresses.

`[Config Baseline]`: SensorApp on every sensor every 10 s from
`exponential(1s)`, 10 B, to the sink; 360 s, five runs (seed sets 0-4).
Scalars `bl:*` on each node: its path to the sink (node indices, sink = 0),
first-route time, RREQ/RREP counts, data sent by path and by flood, received
at the sink by path and by flood and per originator, duplicates, hop-limit
drops and packets off their path.

Measured (prediction written into the ini first; it held): events #112862
#107330 #119202 #121314 #109261, `baseline_dsr.mjs` GREEN on all five. Every
sensor: one RREQ, its first datagram flooded and the other 35 by path, its
path cached at 1.1-8.1 s. The sink: 288 of 288 received in every run (280 by
path, 8 by flood). Paths longer than the shortest: 1/0/1/2/0 of 8. No
hop-limit drop, nothing off its path, no queue overflow. `baseline_dsr.mjs`
caught 10 of 10 doctored copies. Control and Route360 #0 are identical on the
rebuilt executable.

## Score and run comparison (2026-10-28)

`similarity_dsr.mjs`: the v4 module (staged `EbWsn.cc`, b08e2331) against
`DSRRoute.cc`, on the Final Report's printed functions only. Pairing: by name for
`sendRREQ`, `sendRREP`, `reverseRoute`, `updateRouteCacheTable`, `selectRoute`;
`handleLowerMsg` against v4's `onReceiveRreqPkt` followed by its arrival
`handleLowerPacket(Packet *)` (which takes the RREP before the model);
`handleUpperMsg` not ported (no DATA). The INET helpers and `CTL6` are not scored.
`--self` is the positive control (7 of 7 identical).

Measured: 6 of 7 defined, 0 identical, **sym 3.7 %, recall 4.3 %** (module 180,
baseline 141, 6 statements in common, all in `handleLowerMsg`). The two readings
share function names and behaviour and almost no statements, for reasons decided
in the plan: node ids against `L3Address` (Q6) in every signature; state changes
through `ctl6.` in the baseline (Q8), inline in v4; and Q16's fresh choices gave
the baseline the printed signatures (`selectRoute(myNetwAddr, path)`,
`updateRouteCacheTable(origin, path, hopCount)`, `sendRREP(initialSrcAddr, path)`)
where the v4 test code has its own (`selectRoute(src, dest)`,
`updateRouteCacheTable(reversePath)`, `sendRREP(…, rreqSeqNum)`).

`compare_dsr.mjs` on the five recorded pairs (paired by seed set only; the two
modules draw from the RNG differently): every sensor routed on both sides in all
five; same path 29 of 40, same hop count 34 of 40, same first hop 31 of 40.
Paths longer than the shortest: v4 6 of 40, baseline 4 of 40. The baseline routes
earlier (1.1-8.1 s, its first datagram at about 1 s) than v4 (5.1-12.0 s, its
first RREQ tick at 5.1-5.9 s). RREQs 8 on both sides in four runs; v4 #4 sends
10 (its 5 s tick retries), the baseline 8.

## The mirror (step 7, 2026-10-24)

`wsn-codegen/docs/harness/v4_dsr/` holds a copy of this folder's source files:
this README, `omnetpp.ini`, `SensorScopeNetwork.ned`, `build.sh`, `run.sh`,
`route.mjs`, `tree_svg.mjs`, the invariant, type and leak checks with their
probes, and the DSR baseline (`DSRRoute.{h,cc,ned}`, `CTL6.{h,cc}`,
`DSRPkt.msg`, `baseline_dsr.mjs`, `similarity_dsr.mjs`, `compare_dsr.mjs`). Not copied: the staged `EbWsn.{h,cc,ned}` (the generated files with the
DSR test code pasted in; they are `scratch/v4_dsr_2026-10-24/paste_dsr/edited/`,
made by `tools/make_paste_dsr.mjs` from `original/`), the Makefile, `out/`,
`results/`, the logs and the executable. Change a file here, then copy it back.

## The DSR test code ported from the baseline (2026-11-17)

The DSR test code pasted into `EbWsn.*` (source:
`scratch/v4_dsr_2026-10-24/paste_dsr/`) was rewritten as a port of this folder's
baseline: one packet class `DSRPkt` for RREQ and RREP (in place of plan B2's
`DsrRreqPkt`/`DsrRrepPkt`), the controller object `ctl6` with `CTL6.cc`'s events,
and the shell functions `handleLowerMsg`, `sendRREP`, `reverseRoute`,
`updateRouteCacheTable`, `selectRoute`, `sendToNextHop` with the printed
signatures. Node ids, the model's own RREQ flood and the five assumptions are
kept. The staged `EbWsn.*` are the ported files (`.h` bfeab8c4, `.cc` 0a72a325,
`.ned` a21e0296 unchanged).

One step of the baseline was not taken over: re-sending the received RREP
frame made forwarded RREPs arrive later (four runs ended at another event), so
the port sends a new frame, as the code did before.

Runs unchanged: all thirteen configs (Control, Route360 #0-#4, Route360Plain
#0-#4, FailSensor5, FailSensor6) end at the recorded event with every `scalar`
line equal and every picture byte-identical; Baseline unchanged. `route.mjs`
12/12, `tree_svg.mjs` 12/12, `baseline_dsr.mjs` 5/5, `invariants.sh` 13/13,
`type_check.sh` and `leak_check.sh` green on Route360 #0 and FailSensor5.
`compare_dsr.mjs` unchanged (same path 29, hop count 34, first hop 31 of 40).

Score after the port (`similarity_dsr.mjs`, which now also pairs the module's
own `handleLowerMsg` into `handleLowerMsg`): 6 of 7 defined, 0 identical,
**sym 22.9 %, recall 25.5 %** (was 3.7 % / 4.3 %). Precision/recall
(`scratch/prf_dsr.mjs`, test support removed): 22 protocol functions
241/173/68 = P 28.22 %, R 39.31 %, F 32.85 % (was 3.55 / 3.47 / 3.51 %), 22/22
defined, 2/22 identical; all three files 1712/471/122 = P 7.13 %, R 25.90 %,
F 11.18 % (was 5.76 / 19.53 / 8.90 %). A separate Python recount agrees.
⚠ The baseline is not independent (written from the same Final Report
figures), so the higher figure measures agreement with the printed structure.

## Regenerated 2026-11-19 — the network layer's own send_down / send_up (copy-only)

The module was regenerated from the wsn-codegen working tree on branch
`v4-network-pair` (uncommitted; `npm run generate -- AppLayer <dir> --v4 --routing
dsr`) and the DSR test code re-pasted with `tools/make_paste_dsr.mjs`: all 15
edits applied with no anchor or block changed, `GUIDE.md` byte-identical, and the
change in `edited/` is line for line the generated change. Staged now: `EbWsn.cc`
5a69238d, `EbWsn.h` 979108d0, `EbWsn.ned` 337ff332 (= `paste_dsr/edited/`;
`original/` 2d767565 / 120923e5 / c7da20d2). clang `-fsyntax-only` 0 errors and 0
warnings on `original/`, `edited/` and `no_test_support/`.

What changed in the generated part is the same as in `../v4_aodv` (see its README):
the copy-only pair (`channel`, `vPktFwdr`/`vPktData`, `envNeighbours`; staged by the
arrival with rollback; every field still restored), `find_neighbours` realised by
the radio, `txRealised` gone, no `receivedCount` in the model method, and
PActivate's unused NED parameter. The test code takes RREPs at the `_wire` cast,
above the counter and the new staging, as before. A control build of HEAD
(`6592b3a`) + the same paste ran Route360 #0 with every scalar equal to the recorded
run.

Predictions were written before the run and held exactly:

- Unchanged: every event number (Control #26590; Route360 #26691 #26613 #27268
  #27274 #28079; Route360Plain #26815 #27497 #29326 #27094 #29378; FailSensor5
  #26100; FailSensor6 #124896; Baseline #112862 #107330 #119202 #121314 #109261);
  every scalar except one (below); all 12 pictures byte-identical; `route.mjs` GREEN
  on all 12 runs, `tree_svg.mjs` 12/12, `baseline_dsr.mjs` 5/5, `compare_dsr.mjs`
  output identical (same path 29, hop count 34, first hop 31 of 40);
  `invariants.sh` 13/13; `type_check.sh` and `leak_check.sh` GREEN on Route360 #0
  and FailSensor5 (0 stuck), staged module restored after each.
- Moved: `"packets received"` on each `generic.np` halves to `fired:send_up`
  (Route360 #0 total 512 -> 256), because the old model method counted each
  accepted model frame a second time.
- Per node, every run: accept + duplicates = `send_up` = model arrivals and
  `update_nbr` = `send_up`; `send_up` + RREPs received ≤ MAC Rx.
- Residues at the end (probe on Route360 #0 and Control): `channel` = the node's own
  transmissions (8 per node in Route360 #0); `vPktFwdr`/`vPktData` 0 on every sensor
  and = its `send_down` on the sink; `envNeighbours`, `sentDown`, `sentUp` 0.

Not re-measured here: `similarity_dsr.mjs` and `scratch/prf_dsr.mjs`. Evidence:
`scratch/v4_network_pair_2026-11-19/task4/`.

## The sink no longer rebroadcasts (2026-12-12)

The DSR code now makes the sink a destination of the model (it does not forward a request, like
DSR-UU's target), and a node that receives a reply records its sender as a neighbour. The events
and counts in the section of 2026-11-28 above are the earlier module's. With this one:
Control #26590; Route360 #36021 #31561 #38233 #38211 #37775; FailSensor5 #33315; FailSensor6
#87240. Requests per Route360 run 26, 15, 26, 30, 29; sink queue drops 3, 0, 0, 5, 3. `route.mjs`,
`tree_svg.mjs`, `invariants.sh` (two rules updated: a destination is also the DSR sink, and it
sends no model frame), `type_check_b3.sh` and `leak_check.sh` pass.
