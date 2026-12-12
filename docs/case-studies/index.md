# Case studies

Four case studies show what the generator produces and where the hand-written part begins.
Every page follows the same order, so they can be read side by side: **what it is**, **input**,
**what is generated and what is pasted**, **how to run it**, **the expected result**, **how it
compares with its baseline**, and **what it does not show**.

| Case study | Structure | Baseline | Page |
|---|---|---|---|
| SensorApp (application layer) | 2 | INET's `SensorApp` | [SensorApp](sensorapp.md) |
| MintRoute (tree collection) | 4, flooding split | INET's MintRoute port | [MintRoute](mintroute.md) |
| AODV (on-demand routing) | 4, AODV split | INET's `Aodv` | [AODV](aodv.md) |
| DSR (source routing) | 4, DSR split | DSR-UU (`inetmanet-4.x`), ported to INET 4.5 with one route-cache fix | [DSR](dsr.md) |

## Results at a glance

Two kinds of figure appear in this project, and they are not interchangeable. The first
compares the generated code with a hand-written reference on the same function. The second
runs the module in a simulator and checks what it does. Every similarity figure is paired with
a run.

**Similarity**, by longest common subsequence over normalised statements, against each
baseline:

| Case study | Baseline | Functions scored | Precision | Recall | F-measure |
|---|---|---|---|---|---|
| SensorApp V2 | INET `SensorApp` | 15 of 15 | 100 % | 100 % | 100 % |
| MintRoute | INET's MintRoute port | 18 | 33.52 % | 43.21 % | 37.75 % |
| AODV | INET's `Aodv` | 21 | 33.44 % | 25.56 % | 28.97 % |
| DSR | DSR-UU, the modified copy | 25 | 40.65 % | 16.06 % | 23.03 % |

SensorApp V2 is the paper's figure, measured at commit `7ca40c2`. The MintRoute and AODV rows were
re-run on 2026-11-30 on the generator at `eb93321`, the version on `main`. Structure 4 took the
network layer's own `send_down`/`send_up` on 2026-11-19; that matched no new statement and lowered
MintRoute's precision, because the scored `handleLowerPacket` is the arrival. On 2026-11-21 the
arrival was split into one helper per job and is scored together with its helpers, in call order.
The complexity steps of 2026-11-23 to 24 moved statements into shared helpers and left MintRoute's
rows as they were; AODV's precision on the 21 rose from 31.89 to 33.44 % because statements left
`createRREQ`, while the 103 matched statements, and so the recall, did not change. These rows say
the functions have the baseline's names and part of its statements; they do not say the code moved
closer. **The DSR row was measured on 2026-11-28**, after DSR was rebuilt from DSR-UU; it replaces
the earlier figures against a baseline written for this project.

**Behaviour**, one line per case study:

| Case study | What the run checks | Result |
|---|---|---|
| SensorApp | packets sent and received over 60 s, against `SensorApp` | 59 / 60 / 60 sent and 6 received, identical to the baseline on every node |
| MintRoute | the parent tree on the nine-node field, against shortest paths and the baseline's own rules | all eight sensors choose a parent; every hop is the shortest path; 0 disagreements in 1,156 replayed decisions |
| AODV | every sensor holds a route to the sink, and rebuilds it when a node fails | green on five seeds and the failure runs; the baseline is plain INET AODV |
| DSR | every sensor caches a path to the sink through real links | green on all runs, every path shortest; against DSR-UU the same hop count in 39 of 40 sensor pairs |

How to read the similarity table:

- **The scored version is the generated code plus the protocol's own logic**, with the
  measurement support (tree drawing, node-failure switch, result scalars) removed. Behaviour
  was checked to be unchanged by that removal: the same event counts and the same routes.
- **The function sets are the functions the structure needs**, not every function the baseline
  has. MintRoute's 18 are its 25 functions minus the 7 that only the data path uses; AODV's 21
  are the functions the structure needs out of 51; DSR's 25 are DSR-UU's functions that run
  for route discovery with these settings. Each page lists them.
- **The figures are not a ranking across rows.** The baselines differ in kind: a module that
  shares `SensorApp`'s structure, a module that shares MintRoute's shell, a routing daemon over
  UDP and IP (AODV), and C-style code working on IP packets with real option headers (DSR-UU).
  Each page says what its baseline is. DSR's recall is low partly because DSR-UU is far larger
  than a port that keeps only what route discovery runs.

**Code complexity**, module against baseline, both as scored above (the module with
the measurement support removed):

| Case study | Functions | Total CCN | Average CCN | Functions above CCN 10 | Highest CCN |
|---|---|---|---|---|---|
| SensorApp V2 | 32 / 16 | 133 / 43 | 4.16 / 2.69 | 2 / 0 | 14 / 10 |
| MintRoute | 137 / 31 | 469 / 114 | 3.42 / 3.68 | 7 / 2 | 19 / 17 |
| AODV | 182 / 58 | 583 / 264 | 3.20 / 4.55 | 9 / 7 | 18 / 25 |
| DSR (against DSR-UU) | 167 / 318 | 595 / 1,397 | 3.56 / 4.39 | 10 / 33 | 16 / 43 |

Each cell is *module / baseline*. CCN is McCabe's cyclomatic complexity of one
function: 1 plus each `if`, `for`, `while`, `case`, `catch`, `&&`, `||` and `?`. The MintRoute and
AODV rows were measured on 2026-11-30 on the generator at `eb93321`, after the network pair, the
arrival split and the five complexity steps of 2026-11-23 to 24; SensorApp V2 (2026-11-17,
generator `b162770`) is that day's `--v2` output, not the paper's `7ca40c2` one, and none of these
changes touches structure 2. **The DSR row was measured on 2026-11-28** on the module rebuilt from
DSR-UU, against DSR-UU's modified copy (adapted to this simulator, test logging removed; the
unmodified source gives the same CCN figures); see the [DSR page](dsr.md).

As scored, every protocol module's average is below its baseline's: MintRoute 3.42 against 3.68,
AODV 3.20 against 4.55, DSR 3.56 against 4.39. Three things limit that reading. The totals are not
below (MintRoute 469 against 114, AODV 583 against 264), because the module carries the whole
Event-B model. About a quarter of the fall in MintRoute's average since 4.35 is the nine helper
functions the changes added, and 13 CCN per module come from writing an accumulation as `|=`,
which the count does not see. And it depends on what is counted: with the baseline's generated
message class counted, INET's MintRoute (158 functions, 2.75) and INET's AODV (400 functions, 2.85)
are below the module, and on function definitions in `.cc` files alone MintRoute is 4.66 against
4.32 and AODV 4.65 against 5.11. Behaviour is a separate question from complexity: the runs are
unchanged by these changes, which says the modules behave as before in the tested scenarios, not
that the complexity is lower than the baseline's.

How to read the complexity table:

- **The method follows the six keys for a reliable program**: control structure, execution time,
  exception handling, meaningful variable names, program structure, and the program's description.
  The keys say what to look at, not how to count it, so each key gets one or more indicators. CCN
  is the first key's; each case-study page has a table with all six.
- **The totals are not comparable; the averages are.** The generated module holds the whole Event-B
  model, so in MintRoute and AODV it has two to four times as many functions as the baseline and
  its total grows with them. DSR-UU is a full DSR with data and maintenance code, so there the
  baseline is the larger.
- **Where the complexity is.** Every guard of an Event-B event is one `if`, so an event with many
  guards scores high. The generator now writes once the guards a binder has already made true, and
  the guard runs that related events share as one function each, so no generated function is above
  13 in MintRoute, AODV or DSR. The highest in each module is a function with test code in it
  (`chooseParent` 19, `handleRREQ` 18, `dsr_srt_split_both` 16). By origin the generated functions
  average 3.31 to 3.38, the hand-written test code 2.19 to 3.60 (DSR's is the ported DSR-UU code),
  and the few generated functions the test code edits 6.63 to 9.00.
- **The counter is a small C++ scanner, not a compiler.** Its CCN figures were checked against a
  second, separately written counter, which gives the same highest functions and the same counts
  above 10.
- **No module uses `goto`, and no module or baseline uses `try`/`catch`.** DSR-UU, the DSR
  baseline, has 31 `goto`s.

## What the case studies do not show

Stated plainly, because a generator that overstates its reach is worse than one that does less.

- **The protocol-specific logic is not generated.** MintRoute's parent choice, AODV's route
  discovery and DSR's route discovery are hand-written test code, ported from the baselines and
  pasted into the generated module. The generator supplies the common part around them.
- **The three protocols run from one pattern project, not from their own models.** Structure 4
  refuses the MintRoute and RTMCS projects (neither declares the packet state the extension
  builds on), and no DSR Event-B model exists beyond an abstract stub. These runs show the
  pattern layer carrying three different protocols, not three protocol models being translated.
- **No case study sends data.** The sensed value belongs to the environment, so the model's
  data path has no binding. Routes are built and checked; data forwarding is not exercised.
- **The catalog matches shapes and does not nest relational forms.** The DSR reverse-path guard
  is untranslated.
- **A scalar assignment inside an event has no rule.** Initialisation is handled; an event that
  sets a flag is not.
- **The bundled extension files have not been opened in Rodin.** They follow Event-B's
  refinement rules and have not been machine-checked by Rodin's provers.
- **Behavioural equivalence is demonstrated, not proved.** Identical counters and routes are
  evidence of equivalent behaviour, not a refinement argument relating the generated C++ to the
  Event-B model.

## What the three network case studies share

**One input.** All three are generated from the same pattern project; only the routing option
and the pasted test code differ.

**The network layer's own send and receive.** Since 2026-11-19 structure 4's `sendDown` and
`handleLowerPacket` are the case studies' network-layer `send_down`/`send_up`: a medium, wire
copies of the packet's forwarder and data, and delivery to the nodes in range, which the radio
decides. The pair is copy only. The case studies also delete the sender's own fields on send and
restore them on receive; that version was built, measured and reverted, because in a module that
runs one node it refused every further copy of a packet the node already held (accepted
receptions 3472 to 1792 on MintRoute's field). With the copy-only pair every recorded event count
and route is unchanged; only the module's "packets received" count halved, because the old model
method counted each frame a second time.

**The same shape of experiment.**

1. Generate the module (`--v4 --routing mintroute|aodv|dsr`).
2. Paste the protocol's test code into it. Every pasted line is marked and switched by a NED
   parameter.
3. Run it on a nine-node field with a fixed seed, and check the result against what the field
   allows (shortest paths, heard links, the route the simulator's own table holds).
4. Run the baseline on the same field and compare.
5. Break the field (a node fails) and check that routes recover.

**Predictions first.** Every configuration in the harness inis carries its prediction and what
would falsify it, written before the first run. Where a prediction failed, the ini and the page
say so.

## The nine-node field

One sink and eight sensors, with positions taken from the network figure in the paper (itself
drawn after the SensorScope deployment) and scaled by 136 m per figure unit. Free-space
propagation at 2.45 GHz and 2.24 mW gives a range of 259 m at the −85 dBm sensitivity.

- **Links:** 16. The sink has exactly one neighbour, sensor6.
- **Shortest hops to the sink:** sensor6 1; sensor3, sensor5, sensor8 2; sensor2, sensor4,
  sensor7 3; sensor1 4.
- **Link margin:** the longest link is 245.8 m (sensor2 to sensor7) and the closest pair that is
  not a link is 273.7 m (sink to sensor8). Against the 259.2 m range that leaves a margin of 13
  to 15 m on each side, which is safe only because the free-space model is deterministic.
- **Three links the paper's figure does not draw** (sensor3 to sensor5, sensor1 to sensor4,
  sensor2 to sensor7) and one it does draw that falls just outside the range (sink to sensor8).
  A second field, `SensorScopeFigureNetwork`, moves each node by 17 to 54 m so that the links are
  exactly the figure's 14. MintRoute was also run on it.

| Setting | MintRoute harness | AODV and DSR harnesses |
|---|---|---|
| link rate (radio and SMAC) | 19.2 kbps | 250 kbps |
| MAC | SMAC, 0.3 s listen | SMAC, 0.3 s listen |
| queue | drop-tail, 20 frames | drop-tail, 20 frames |
| control frame | 10 bytes | 10 bytes (DSR adds 4 bytes per path entry) |

AODV and DSR run at 250 kbps because INET's own AODV frames are 52 bytes against 10, and at
19.2 kbps the baseline collapses on this field and leaves almost no routes to compare.

## How to read a result

- **An event number** such as `#35308` is the index of the last event of the run. It is a
  fingerprint: a run that ends at a different event is a different run. Two runs with the same
  event number and the same scalars are the same run.
- **`fired:<event>` scalars** count how often each Event-B event fired on each node. They are
  how the model's behaviour is checked, since a run that executes no model event looks the same
  in the log as one that does.
- **GREEN** is a checker verdict. The checker either passes the run, fails it with the failing
  condition, or refuses it when the run is not what it is being read as (wrong configuration,
  wrong sensitivity, wrong link rate).
- **Red-capable** means the checker was shown to fail on a deliberately broken copy. A checker
  that cannot go red proves nothing.

The harness sources for each case study are under [`harness/`](../harness/README.md): the
configurations, the field, the build and run scripts, the checkers, and the readme with each
measured result in full. Which inputs and generated files are published is on the
[About](../about.md#availability) page.
