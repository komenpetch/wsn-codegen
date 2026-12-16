# Case study: DSR

Dynamic Source Routing puts the whole route in the packet. A route request (RREQ) collects the
path it travels; the destination returns a route reply (RREP) carrying that path back along it;
every node that handles a request or a reply caches the paths it learns. This case study runs the
generated structure 4 as a DSR node for the discovery half: requests, replies and the route cache.
No data is sent.

No DSR Event-B model exists in this project beyond an abstract first machine. The protocol logic
comes from **DSR-UU**, the Uppsala implementation of the DSR draft (the `dsr-uu` core of the
`inetmanet-4.x` fork with its OMNeT++ wrapper), which is also the **baseline**. It is written
independently of this project.

**Rebuilt on 2026-11-28.** An earlier version of this case study took its logic from the Final
Report's printed fragment of MiXiM's `DSRRoute` and compared it with a baseline written for this
project from the same fragment. Both are withdrawn; the figures below replace them.

## Input

The same pattern project as the MintRoute case study (not published; see
[About](../about.md#availability)), with the DSR split of the control packet type: the same
`RREQ`, `RREP` and `RRER` types as AODV's, in its own context file. The generated RREQ path
carries DSR-UU's names: the timer's target `dsr_rreq_route_discovery`, the transmit
`dsr_rreq_send` and the reception `dsr_rreq_opt_recv`.

```bash
npm run generate -- <pattern project> out --v4 --routing dsr
```

## Generated and pasted

| Generated | Pasted (`[DSR test code]`, switched by `dsr = true`), ported from DSR-UU |
|---|---|
| `RreqPkt`, `RrepPkt` and `RrerPkt` packet classes | `DSRPkt`, one packet class carrying DSR's options: the request record, the source route and the reply |
| the RREQ flood, with duplicate suppression, and the RREQ path under DSR-UU's names | searches and their retry timers, the request table, request reception: drops, the record, the reply at the destination |
| one timer per packet type; the neighbour table and its counters | replies: build, unicast back along the record, relay, learn |
| the route-table operation `addEntry` and route publication into INET's table | the route cache (`DsrDataBase`): several paths per destination, the shortest unexpired one used, 300 s lifetime; the chosen path's first hop goes into the model's route table through `addEntry` |

The module's `send_down` and `send_up` are the case studies' network-layer pair (see the
[overview](index.md)). A DSR reply is taken at the arrival before the model, so the model never
floods it.

## How it runs

On its RREQ tick, which stands for data waiting to be sent, a sensor with no cached path to the
sink starts a search. DSR-UU's retries follow: 500 ms, doubling to 10 s, at most 16, then idle.
The model floods each request, and every forwarder adds itself to its record. The sink answers
each request once, along the reversed record. Every node on the way caches the routes it learns,
and cancels its own search for them.

Differences from DSR-UU, all recorded:

- **Frames** are 10 B plus 4 B per address they carry; DSR-UU sends IP and DSR option headers.
- **No TTL and no send jitter.** DSR-UU's first request has TTL 10 and its broadcasts wait 0 to
  5 ms; neither is applied.
- **The model's flood creates each request.** The sink is a destination of the model, so like
  DSR-UU's target it does not rebroadcast one. A reply is handled outside the model, and the node
  that receives it records its sender as a neighbour.
- **Left out:** everything that needs data (the send buffer, acknowledgements, maintenance,
  route errors), and branches that never run with these settings (cached replies, promiscuous
  learning, ETX).

## Run it

Setting up OMNeT++ and INET is described on the [Installation](../installation.md) page.

Generate and paste as above, then build and run the simulation harness (not part of this
repository) with `build.sh` and `CONFIG=<name> run.sh`. The NED parameter `dsr` switches the test code and `failAt` the
node-failure switch.

- **Discovery only.** No data, no route error, no route maintenance.
- **Failure is a node dead before discovery**, from 1 s, so it forwards nothing and appears in no
  route record.

## Expected result

Harness field, 250 kbps. An event number is the index of the run's last event.

| Config | Run | What was measured |
|---|---|---|
| `Control` | 60 s, #26590 | the generated module alone |
| `Route360` | 360 s, five seed sets: #36021 #31561 #38233 #38211 #37775 | every sensor caches a path to the sink; all 40 are shortest, cached between 5.2 and 17.0 s; 26, 15, 26, 30 and 29 requests |
| `FailSensor5` | #33315 | the seven living sensors all have a shortest path without sensor5 by 17.1 s; 15 requests |
| `FailSensor6` | #87240 | sensor6 is the sink's only neighbour: no sensor gets a path; each of the seven sends 45 requests (two searches given up, a third under way); no replies |

![The routes to the sink at 360 s in Route360 run 0: each sensor's arrow points to the first hop of its path, and the whole paths are listed below the field](../assets/dsr-tree.svg)

**Some sensors never search.** A node that forwards or receives a reply learns paths from it, so a
sensor may already have a path when its tick comes; requests per run therefore vary from 15 to 30.

**The sink's queue can drop frames.** Sensors retry before a reply can arrive over this MAC, so
replies can pile up at the sink: its interface queue drops at most 5 frames a run (none with
sensor5 failed). The retries recover: every sensor that can reach the sink gets a path.

## Checks

- **Route test** (`route.mjs`): written to be independent of the module. Links come from the node positions and the radio parameters in the run. It checks that
  every cached path uses real links and ends at its destination, that no path passes through a
  failed node, that the retry times are DSR-UU's, and that the model's and INET's routes go through
  the chosen path's first hop. Green on all seven DSR runs; it caught 9 of 9 altered copies of a
  requests-only run and 6 of 6 of the failure runs.
- **Conservation laws** (green on all eight runs), **per-type laws** and **stuck-delivery
  check** (green on the runs tried), restated for DSR-UU's retries.
- **Tree picture** (`tree_svg.mjs`): checks a picture against its run's results; passes on all
  seven and caught 8 of 8 altered copies.

## Comparison with the baseline

The baseline is DSR-UU ported to INET 4.5, with one fix to its route cache: the original stored
the nodes before a relay as the relay's route to the destination, so relays cached routes that did
not exist. It runs on the same field at 250 kbps, five runs of 360 s, with replies only from the
destination and no acknowledgements or promiscuous mode. DSR-UU only searches when it has data, so
SensorApp sends to the sink from every sensor every 10 s. Its sources are GPL and are not
republished here.

Sensor by sensor against `Route360`, five seed sets: the same path in 29 of 40, the same first hop
in 31, the same hop count in 39. Paths longer than the shortest: 0 of 40 in the module, 1 in
DSR-UU. Requests sent: 126 against 210. Time from a sensor's first request to its first path:
median 4.7 s against 11.5 s. DSR-UU also sends data and learns from it, so the request counts and
times are not like for like.

**Similarity**, over normalised statements against modified DSR-UU, the copy adapted to this
simulator (test logging removed). The module is scored with its test support removed:

| Scope | Precision | Recall | F |
|---|---|---|---|
| 25 DSR-UU functions that run for route discovery | 40.65 % | 16.06 % | 23.03 % |
| 30: the same, plus the packet handlers data also uses | 37.20 % | 13.81 % | 20.14 % |
| all files (`.h`, `.cc`, `.ned` against DSR-UU's source files) | 7.83 % | 3.07 % | 4.41 % |

- The module has every DSR-UU function name in the lists (the module merges DSR-UU's two
  `dsr_srt_new`); no function is statement-identical. DSR-UU is C-style code working on IP
  packets with real DSR option headers; the module works on the model's packets and node numbers.
- The generated code alone defines three of the names and matches no statement in them.
- Unmodified DSR-UU gives nearly the same figures (F 22.86, 20.01 and 4.42 %).
- Leaving out DSR-UU's preprocessor lines and the code this build never compiles raises F by about
  1 point at most. Not splitting statements inside brackets lowers it by about 3 points on the
  function rows. The project's usual method is kept.
- A comment line in DSR-UU (`//***...`) had made the older statement method delete about 70 lines
  of DSR-UU from the all-files row; this measure reads comments as a compiler does. No other
  baseline or module on these pages has such a line.

## Code complexity

The module (test support removed) against modified DSR-UU. One or more indicators for each of the
six keys for a reliable program (the method is on the [case studies](index.md) page):

| Key | Indicator | Module (generated and pasted) | DSR-UU |
|---|---|---|---|
| | functions | 167 | 318 |
| control structure | CCN total / average | 595 / 3.56 | 1,397 / 4.39 |
| | functions above CCN 10 / above 20 | 10 / 0 | 33 / 14 |
| | highest CCN | `dsr_srt_split_both` 16, `initialize` 14, `handleLowerPacket` 13 | `dsr_srt_split_both` 43, `ph_srt_add_map` 43, `packetFailed` 39 |
| | deepest brace nesting; `goto` | 5; 0 | 6; 31 |
| execution time | deepest loop nesting; functions with nested loops | 1; 0 | 3; 2 |
| exception handling | divisions with an unchecked divisor | 6 flagged, by the fixed address size | 23 flagged: 20 by fixed sizes (`sizeof`, address-size constants), 3 by link-quality settings |
| | `map::at` calls / with no lookup before them | 33 / 2 | 0 / 0 |
| | `throw`; `try`/`catch` | 9; 0 | 38; 0 |
| meaningful variable | names of one or two characters | 28 of 142 (19.7 %) | 25 of 285 (8.8 %) |
| program structure | lines of code in functions, average per function | 1,739, 10.4 | 5,907, 18.6 |
| | functions above 50 lines | 2 | 30 |
| program description | comment lines; functions with a header comment | 25.7 %; 40.7 % | 12.0 %; 7.2 % |

By origin: the 116 generated functions average CCN 3.31, the 43 hand-written ones 3.67, and the 8
generated functions the test code edits 6.63.

The three versions of DSR-UU, measured the same way:

| DSR-UU version | Functions | Total CCN | Average CCN | Above CCN 10 / 20 | The 25 route-discovery functions, average |
|---|---|---|---|---|---|
| **modified: port and fix, test logging removed (the score)** | 318 | 1,397 | 4.39 | 33 / 14 | 10.32 |
| upstream, unmodified | 318 | 1,397 | 4.39 | 33 / 14 | 10.32 |
| modified, as run, with the test logging | 323 | 1,437 | 4.45 | 33 / 14 | 10.88 |

- **DSR-UU is larger than the module's scope.** Its average includes its data, maintenance,
  acknowledgement and route-error code, which the module does not have. The MintRoute and AODV
  baselines were compared whole in the same way.
- **On the same function names** the module's 24 average 4.63 against DSR-UU's 25 at 10.32. Part
  of that gap is that the port leaves out branches that never run with these settings, so it is
  not only simpler code for the same job.
- **The two `at()` calls without a lookup** are in `updateNbrCounters`, where a guard and the
  model's invariant put the key in the table first, as in the other network modules, and in
  `dsrPublishRoute`, where the same condition first checks that the route is in the table.

## What it does not show

- **The reverse-path guard is not generated.** The Final Report's event `reverse_path_loop`
  contains a guard of the form `pNd = ran({nIdx} ◁ ran({pkt} ◁ dsrPath))`. The generator leaves
  it untranslated under every plausible typing of `dsrPath` (the type is in no source), and the
  event then refuses to fire. Supporting it would need a scalar encoding for natural numbers, a
  packet field that maps an index to a node, rules for nested `ran`, `card` and `max(dom)`, and a
  well-typed form of the guard.
- **No data and no maintenance.** The discovery is checked; the use of the cached path is not.
- **No mobility.** The moving patient node in the Final Report's monitoring scenario exists only in
  the simulation environment, and DSR's answer to it (route maintenance) needs data.

## Files

The `v4_dsr` harness (not part of this repository): `omnetpp.ini` with each configuration and its
expected result; the field; `build.sh`, `run.sh`; `route.mjs`, `tree_svg.mjs`; `invariants.sh`,
`type_check_b3.sh`, `leak_check.sh`. The earlier version's baseline (`DSRRoute`, `CTL6`) and its
scripts are kept there as a record.
