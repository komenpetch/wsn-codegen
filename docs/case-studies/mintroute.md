# Case study: MintRoute

MintRoute builds a collection tree towards a sink. The sink broadcasts beacons; every node
estimates the quality of each link from the packets it hears, advertises its own cost in a
route broadcast, and picks the neighbour with the lowest path cost as its parent. This case
study runs the generated structure 4 as a MintRoute node and checks that the tree comes out
right.

**Baseline:** INET's MintRoute port (`src/inet/networklayer/mintroute/` in this project's INET
tree), which follows the MiXiM `MintRoute` of the thesis.

## Input

The pattern project: the application-layer chain `pM1 → uM2 → pM3` with its contexts, the
advisor's working copy `C0_project`. The project is not published (see
[About](../about.md#availability)). Structure 4 also needs the contexts to declare a split of
the control packet type, which is why it refuses the public example project. For MintRoute the
split is the pattern's `ROUTE` and `BEACON` control types.

```bash
npm run generate -- <pattern project> out --v4 --routing mintroute
```

## Generated and pasted

| Generated | Pasted (the Specific layer) |
|---|---|
| `PPkt`, `RoutePkt` and `BeaconPkt` packet classes | `chooseParent`: pick the neighbour with the lowest total cost, with the baseline's skip tests and switch threshold |
| `sendBeaconBroadcast`, `sendRouteBroadcast`, `onReceiveBeaconPkt`, `onReceiveRoutePkt`, under MintRoute's names | `evaluateCost`: the ETX link cost, `2^24 / (sendEst · receiveEst) + (parentCost << 6)` |
| one timer per packet type: beacons every 5 s, route floods every 20 s, in the shape of MintRoute's `handleSelfMessage` | `updateEst` and `updateNeighborTable`: the smoothed link estimates |
| the neighbour table with its per-link counters (`received`, `lastSeqno`, `missed`), and `findOrCreateEntry`, `newEntry`, `updateNbrCounters` | the route fields (parent, cost, hop count, the estimate list) carried in a `MintRoutePkt` that extends the generated `RoutePkt` |
| the route-table operation `addEntry` and route publication into INET's routing table | `MintRouteTable`: the ETX state the generator does not produce |
| the flood with duplicate suppression, and the baseline's counters (`nbBeaconsSent`, `nbRouteFloodsSent`, `nbRouteFloodsReceived`) | the call that records the chosen parent with `addEntry` |

The generated module has two empty hooks, `updateNeighborTable()` and `chooseParent()`, called
from the route timer in the order `MintRoute.cc` calls them. The pasted code fills them. Parent
selection is hand-written on purpose: the Event-B model's version computes the whole network's
tree in one step and uses a different link cost, so it does not translate into a per-node
module (see the last section).

The generated `sendDown` and `handleLowerPacket` are the case studies' network-layer
`send_down`/`send_up` (since 2026-11-19): the sender puts the packet on a medium with wire copies
of its forwarder and data, and the arrival delivers it to the node the radio reached and reads
those copies back. The pair is copy only: the case studies' delete of the sender's own fields
and their restore on receive refused, in a one-node module, every further copy of a packet the
node held, and broke the tree (3,472 accepted receptions fell to 1,792 in `V4`); it was measured
and reverted.

## Run it

Setting up OMNeT++ and INET is described on the [Installation](../installation.md) page.

1. Generate the module as above and paste the test code into it. Every pasted line is marked
   `[MintRoute test code]`, and the NED parameter `mintRoute` switches it on.
2. Build the simulation harness (not part of this repository) with `build.sh`, then run one
   configuration with `CONFIG=<name> run.sh`. The scripts assume the OMNeT++ and INET layout of
   the author's machine.

Settings: the sink is outside the set of destinations, so it originates; only the sink beacons
(the sensors' beacon interval is 0), as in `MintRoute.cc`. Every node route-floods every 20 s.
Frames are 10 bytes. The field and link settings are on the [overview](index.md).

| Configuration | What it is |
|---|---|
| `V4` | the generated module alone, 60 s |
| `Baseline` | INET's MintRoute port on the same field, 60 s |
| `ParentPlain` | the control: the settings below with the test code off, 300 s |
| `Parent` | the test code on, 300 s |

## Expected result

Harness field, 19.2 kbps, 10-byte frames. An event number is the index of the run's last event.

| Config | Run | What was measured |
|---|---|---|
| `V4` | 60 s, ends at #36346 | 88 beacons and 24 route floods created (11 and 3 per sensor), no queue overflow, the sink consumes all 112 |
| `Baseline` | 60 s, #5434 | the sink beacons 11 times and the sensors never; every node route-floods 3 times; each node receives exactly 3 times its neighbour count, so nothing is rebroadcast and nothing is lost |
| `ParentPlain` | 300 s, #78440 | complete flood, every node transmits 194 frames (59 sink beacons plus 135 route floods), no overflow |
| `Parent` | 300 s, #78440 | the tree below. The pasted code changes no timing: every scalar equals `ParentPlain`'s |

The network pair (2026-11-19) left every event number, tree and count above unchanged; only the
module's `"packets received"` scalar halved (`V4` 3,472 in all), so that it equals the frames
delivered to the model, because the old model method counted each frame a second time.

![The route tree at 360 s on the harness field: each sensor's arrow points to its parent, the number in a node is its hop count](../assets/mintroute-tree.svg)

**The tree** (`Parent`, harness field, the one drawn above): sensor6 chooses the sink at 45 s; sensor3, sensor5 and
sensor8 choose sensor6 at 65 s; sensor2 chooses sensor3 and sensor4 and sensor7 choose sensor5
at 85 s; sensor1 chooses sensor2 at 105 s. Every hop count is the shortest path. Costs are 4, 8,
12 and 16 (about 4 per perfect hop). No node changes parent. INET's routing table holds a route
to the sink via the chosen parent on all eight sensors, and 4,320 of 4,320 route packets arrived
carrying the route fields.

On the **figure field** (links exactly as drawn in the paper) the same configurations give a
different tree and the same behaviour: sensor6 and sensor8 choose the sink, sensor3 and sensor5
choose sensor6, sensor7 chooses sensor8, sensor2 chooses sensor3, sensor4 chooses sensor5 and
sensor1 chooses sensor2. Five runs with seed sets 0 to 4 (`Parent360`, 360 s) give that tree
every time, complete at 105 s with no parent change. The figure field's network file and the
`Parent360` and failure configurations that use it are kept in a separate project folder, not in
the repository.

**Node failure** (figure field, node dead from 150 s, run to 600 s). INET's own crash cannot be
used, since a crashed module whose timer fires throws, so the test code drops every message once
a switch time has passed.

| Config | Result |
|---|---|
| `FailSensor5` | sensor4 moves to sensor7 at 225 s; every living sensor still reaches the sink |
| `FailSensor6` | sensor5 moves to sensor8 at 225 s, sensor2 to sensor5 at 245 s, sensor3 to sensor2 at 285 s; no loop at any time; every sensor reaches the sink through sensor8 |

On the harness field, sensor6 is the sink's only neighbour, so failing it leaves no route to the
sink at all. That run says something about the field, not the protocol.

## Checks

- **Ground truth for the tree.** All 1,156 `chooseParent` decisions across seven runs were
  recorded and replayed against an independent copy of `MintRoute.cc`'s rules: 0 disagreements.
  Every neighbour entry's hop, parent and cost matched that neighbour's latest advertisement.
- **Conservation laws** (`invariants.sh`): every transmit is an origination or a forward, a node
  forwards no more than it accepted, the queue conserves frames, accepted plus duplicates equals
  the frames the MAC decoded. Green on every run, and red on a hand-broken copy.
- **Per-type laws and leaks** (`type_check.sh`, `leak_check.sh`): green; 0 of 6,208 deliveries
  stuck at 300 s.
- **Six deliberate faults** in the hand-written code (no `addEntry`, no send estimate, parent
  set to the sink, a drifted copy of the transmit, and so on) were each caught, by the tree
  checker or by the copy check that refuses a build whose copy of the generated transmit has
  drifted.

## Comparison with the baseline

**Originations match; receptions do not, by design.** Over 1,200 s the sink beacons 239 times
and every node route-floods 60 times, in both modules. Receptions differ because the model
floods and the baseline deletes a control packet after counting it: 17,247 route packets
received in the generated module against 1,920 in the baseline.

**The baseline has no tree to compare with.** Without data traffic, INET's port chooses no
parent on any sensor, at 60, 300 or 1,200 s. It counts link quality only from beacons and data,
never from route packets, and only the sink beacons, so only sensor6 measures any link. With
SensorApp data added it forms one parent of eight at 1,200 s. The reference for the tree is
therefore the field itself: shortest hops from the coordinates, the rule replay above, and
INET's own routing table.

**Similarity**, scored with the same longest-common-subsequence measure as the SensorApp case,
against `MintRoute.cc`, on the version with the measurement support taken out. Behaviour was
checked unchanged by that removal.

| Scope | Precision | Recall | F |
|---|---|---|---|
| the 14 methods the structure covers, generated code only | 21.91 % | 28.70 % | 24.85 % |
| 18 functions: those 14 plus the 4 of the parent choice (`chooseParent`, `evaluateCost`, `updateEst`, `updateNeighborTable`) | 33.52 % | 43.21 % | 37.75 % |
| all three files (`.h`, `.cc`, `.ned` against `MintRoute.h`, `.cc`, `.ned`) | 11.17 % | 31.84 % | 16.54 % |

All 14 baseline method names exist in the generated module; 3 of the 14 are statement-identical
(`handleSelfMessage`, `setDownControlInfo`, `resolveBroadcast`), and 4 of the 18 with the parent
choice. The figure stays below 100 % for reasons the model decides: the generated send methods
build the model's header where `MintRoute.cc` builds its own, and the receive handlers carry the
model's bodies. The network pair (2026-11-19) matched no new statement; precision fell because the
scored `handleLowerPacket` is the arrival, which now stages the medium and the wire copies.
Since the arrival split (2026-11-21) the arrival is scored together with its four helpers, in call
order, so moving statements into helpers cannot raise the score (the 18 functions were 34.47 /
43.21 / 38.35 % before it). The complexity steps of 2026-11-23 to 24 left every function-level
figure as it was. The three-file figures moved only by statement count (precision 10.44 to
11.17 %, F 15.72 to 16.54 %), because shared helpers and shared guard runs moved statements, not
because the code came closer to the baseline. All figures were re-run on 2026-11-30 on the
generator at `eb93321`.

## Code complexity

The same scored version against `MintRoute.h` and `MintRoute.cc`, one or more indicators for each
of the six keys for a reliable program (the method is on the [case studies](index.md) page):

| Key | Indicator | Module (generated and pasted) | `MintRoute.cc` |
|---|---|---|---|
| | functions | 137 | 31 |
| control structure | CCN total / average | 469 / 3.42 | 114 / 3.68 |
| | functions above CCN 10 / above 20 | 7 / 0 | 2 / 0 |
| | highest CCN | `chooseParent` 19, `initialize` 14, `handleLowerPacket` 13 | `chooseParent` 17, `initialize` 11 |
| | deepest brace nesting; `goto` | 5; 0 | 3; 0 |
| execution time | deepest loop nesting; functions with nested loops | 1; 0 | 1; 0 |
| exception handling | divisions with an unchecked divisor | 1 | 1 |
| | `map::at` calls / with no lookup before them | 33 / 1 | 0 / 0 |
| | `throw`; `try`/`catch` | 4; 0 | 4; 0 |
| meaningful variable | names of one or two characters | 27 of 115 (23.5 %) | 7 of 56 (12.5 %) |
| program structure | lines of code in functions, average per function | 1,283, 9.4 | 496, 16.0 |
| | functions above 50 lines | 1 | 3 |
| program description | comment lines; functions with a header comment | 28.4 %; 39.4 % | 7.0 %; 9.7 % |

By origin: the 112 generated functions average CCN 3.38, the 19 hand-written ones (the parent
choice and its route fields) 2.37, and the 6 generated functions the test code edits 7.50;
`chooseParent` (19) and `initialize` (14) are the two highest in the module.

**History, and the target.** The module's average was 4.67 after the network pair (2026-11-19),
4.56 after the arrival was split into helpers (2026-11-21), 4.35 after a guard-chain change
(2026-11-23), and is 3.42 after five further steps in the generator (2026-11-23 to 24). In order:
dropping a type test that another guard implies, and accumulating the delivery round's result with
`|=` (4.23); not repeating in the creating events the guards their binder has already made
true (4.11); one helper each for the repeated erase, membership test and chunk test (3.95); the
guard runs that related events share, written once with each Event-B clause above its guard
(3.62); and one iteration skeleton for the binders (3.42). The total went from 557 to 469 while
the function count rose from 128 to 137, because the shared parts are functions: about 0.24 of
the fall in the average is those nine functions, and 469 over 128 functions would be 3.66. Also,
13 of the CCN removed come from writing `if (f()) _any = true;` as `_any |= f();`, which the count
does not see; written as an `if` the module would be 482.

As scored, the advisor's request is met: 3.42 is below the INET port (3.68) and below a second,
closer baseline built from MiXiM's own code (3.87). The total is not below (469 against 114 and
147), and the reading depends on what is counted. With the baseline's generated message class
counted (158 functions, average 2.75) the module is above it, and on function definitions in `.cc`
files alone the module is 4.66 against 4.32. An event method also no longer re-checks what its only
caller, the binder, has just established; the model's guards are unchanged in the Event-B. The
runs are a separate matter: all 34 runs ended at their recorded events with every scalar equal and
every picture identical. That supports unchanged behaviour in the tested scenarios; it says nothing
about the complexity target.

- **The flagged items are safe in context.** The unchecked division is `% estimateToRouteRatio`,
  ported line for line from `MintRoute.cc`, which has the same one; the divisor is a NED parameter
  with default 3. The one `at()` without a lookup is `received.at({y, x})` in `updateNbrCounters`: a guard
  just before it requires `{y, x}` in the neighbour table, and the model's invariant makes `received`
  total on that table.
- **The short names are the model's.** Event-B parameters are `x`, `y`, `nb`, `nh`, `pkt`, and the
  generated code keeps them so that each line can be traced back to its clause.
- **No function has nested loops now.** The binders walk their pairs, keys and sets through three
  shared iteration helpers (`forEachPair`, `forEachKey`, `forEachMember`), so the scanner finds a
  loop depth of at most 1. `runDeliveryEvents` still repeats its round, at most 64 times, around
  the drains that walk the pending pairs; its brace nesting of 5 is the deepest in the module.

## What it does not show

- **The link cost is ETX, and the Event-B model's differs.** The thesis text, the MiXiM code and
  the INET port all use ETX. Model machine `M5` uses `(120 − rEst)(120 − sEst) + cpCost` on
  percentages. Replaying the minimum-cost tree under both on the same runs, the optimal parents
  differ at one node in four of seven runs, always between equally short alternatives. The tool
  follows the baseline; the difference is an open question.
- **Ties depend on the seed.** Three nodes have two equally short candidates. One lost frame in
  the first 45 s decides each tie, so a different seed set can give a different, equally short
  tree. A given configuration and seed always gives the same tree.
- **No data.** Routes and the tree are built and checked; no data packet is sent, so the unicast
  branch of the transmit is compiled and read but never run.

## Files

The `v4_mintroute` harness (not part of this repository): `omnetpp.ini` with every
configuration, its prediction and its result; the field; `build.sh`, `run.sh`, `loop.sh`;
`tree.mjs` (the tree checker), `compare.mjs` (baseline beside generated), `invariants.sh`,
`type_check.sh`, `leak_check.sh`; the hand-written class (`MintRoute.{h,cc,ned}`,
`MintRouteTable.h`, `MintRoutePkt.h`); and `BaselineMintRoute` for the run with data.
