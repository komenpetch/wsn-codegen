# Case study: SensorApp (application layer)

The first case study and the one the paper describes in full. It asks one question: can a
module generated from an Event-B model do what INET's hand-written `SensorApp` does?

## Input

**WSN-App**, the application-layer chain of the pattern: three machines (`pM1`, `uM2`,
`pM3`), 14 events, 101 clauses, 36.2 kB of Rodin XML. It holds the CommPattern: sensing,
packet creation, the neighbour and destination buffers, and the `send_down` / `send_up` pair.

The repository ships an earlier copy of this chain, `tests/fixtures/example`, which generates
structures 1 to 3 (not 4). It is available here as a download:
[example-project.zip](../downloads/example-project.zip). Its output is
[structure 2](../downloads/example-generated-structure2.zip) (this case study) and
[structure 3](../downloads/example-generated-structure3.zip). The figures below were measured on the
advisor's working copy ([`C0_project`](../../tests/fixtures/C0_project), 36.2 kB); the shipped fixture is an earlier copy and
generates 597 lines at structure 2, with no untranslated clause.

## Generated and pasted

Everything. The module is `ApplicationBase` shaped like `SensorApp`: a sensing timer, a socket,
`sendSensorPacket()` and `socketDataArrived()`, `openSocket()` with its IPv4, IPv6 and
address-type fallback, the counters and the log strings. The model's own events are emitted as
guarded methods beside the shell.

Nothing is pasted. The model's own `send_down` and `send_up` overloads
(`sendSensorPacket(Node, PktId)` and `socketDataArrived(Node, PktId, set<Node>)`) are emitted
with their guards and are deliberately not wired into the timer; the shell's own transmit
path produces the traffic.

## Run it

Setting up OMNeT++ and INET is described on the [Installation](../installation.md) page.

```bash
npm run generate -- tests/fixtures/example out        # structure 2, the default
```

Put the three files in an OMNeT++ project that references INET 4.5 and point the node's
application at the class:

```ini
*.sensor[*].app[0].typename = "EbWsn"
```

To run the generated module yourself, use the [example simulation](../downloads/example-simulation.zip)
(see [Installation](../installation.md#3-run-your-first-simulation)); it uses stock INET parts, so its
counts differ from the ones below. The figures below were measured on one sink and three sensors within
about 130 m of each other, on INET's ApSK
radio, SMAC and WiseRoute, for 60 simulated seconds. Both runs use the same node wiring, with
only the application's type name changed. That keeps the comparison to the module and nothing
else.

## Expected result

**Packets over 60 s** (one sink and three sensors; "sent" lists the three sensors, "received" is
the run's total):

| | sent | received |
|---|---|---|
| `SensorApp` (reference) | 59 / 60 / 60 | 6 |
| V1 (`--v1`) | 0 / 0 / 0 | 0 |
| V2 (`--v2`) | 59 / 60 / 60 | 6 |

V1 compiled, ran to the end and exited normally, and sent nothing. The transmit call sat behind
an extension point nobody had bound. Nothing in the build or the log said so; only the packet
count did. That is why every similarity figure in this project is paired with a run.

**Similarity to `SensorApp`**, by longest common subsequence over normalised statements:

| Scope | V1 | V2 |
|---|---|---|
| shell functions (15): precision / recall / F | 79.52 / 65.35 / 71.74 % | 100 / 100 / 100 % |
| shell functions statement-identical | 10 of 15 | 15 of 15 |
| all three files, recall (the paper's coverage figure) | 67.3 % | 93.9 % |

Today's V2 output measures 156 of 165 statements, 94.5 %. The paper's 93.9 % was taken before
the generated code was wrapped in a C++ namespace. The extra match is the namespace's closing
brace, which strips to the same text as `SensorApp.cc`'s own; no behaviour changed.

**Which version the paper measured.** The paper's accuracy figures and runs were taken with the
generator at commit `7ca40c2` (2026-07-21). The module was then named `Pm3App`, which is the
name the paper prints; the generator has since named every module `EbWsn`. The runs used
OMNeT++ 6.3.0, INET 4.5.4 and OMNeT++'s own compiler, clang 20.1.5.

On three files, the V2 row of the paper's accuracy table is precision 37.26 %, recall 93.94 %,
F 53.36 %. Precision is low because the generated files hold the whole Event-B model in
addition to `SensorApp`'s shell, and `SensorApp` has no counterpart for the model's events.

**Rule coverage.** In the paper, 2 of 101 clauses are unmatched (98.0 %), both in `PActivate`, the
actuation component: `emergencyAlert ≔ ND × {FALSE}` and `data ≥ safetyThreshold`. Since
2026-11-17 both translate (CMP2's `D × {c}` form and CMP3), and the tool supplies the declaration
of `safetyThreshold` that the model lacks, so today's output leaves none of the 101 unmatched. The
shell and its similarity to `SensorApp` did not change. `activate` is still never called in a run,
so no packet count moves.

## Code complexity

Today's V2 output (`--v2`, generator at `b162770`) against `SensorApp.h` and `SensorApp.cc`, one
or more indicators for each of the six keys for a reliable program (the method is on the
[case studies](index.md) page). Every function in the module is generated; nothing is pasted.

| Key | Indicator | V2 | `SensorApp.cc` |
|---|---|---|---|
| | functions | 32 | 16 |
| control structure | CCN total / average | 133 / 4.16 | 43 / 2.69 |
| | functions above CCN 10 / above 20 | 2 / 0 | 0 / 0 |
| | highest CCN | `creatingDataPacket` 14, `creatingControlPacket` 11, `openSocket` 10 | `openSocket` 10, `scheduleNextSensing` 5, `initialize` 4 |
| | deepest brace nesting; `goto` | 2; 0 | 2; 0 |
| execution time | deepest loop nesting; functions with nested loops | 1; 0 | 0; 0 |
| exception handling | divisions with an unchecked divisor | 0 | 0 |
| | `map::at` calls / with no lookup before them | 11 / 5 | 0 / 0 |
| | `throw`; `ASSERT`; `try`/`catch` | 2; 1; 0 | 2; 1; 0 |
| meaningful variable | names of one or two characters | 9 of 28 (32.1 %) | 0 of 13 |
| program structure | lines of code in functions, average per function | 349, 10.9 | 139, 8.7 |
| | functions above 50 lines | 0 | 0 |
| program description | comment lines; functions with a header comment | 16.3 %; 18.8 % | 21.1 %; 6.3 % |

- **The shell is `SensorApp`'s own, so the difference is the model's events.** `openSocket` scores
  10 in both, and the 15 shell functions are statement-identical to the baseline. The two
  functions above 10 are the creating events, whose guards each become one `if`.
- **The five `at()` calls with no lookup before them would throw if they ran, and they never run.**
  They read `initialSrcAddr` and `type` in the two creating events and `emergencyAlert` in
  `activate`. These maps are empty in structure 2, which binds no node or packet identity, and no
  code in the module calls these three events: in structure 2 the shell's transmit path makes the
  traffic. In the network-layer structures the same reads go to the packet's own fields or to
  state the node-identity binding fills at start-up.
- **The short names are the model's** (`x`, `y`, `p`, `nb`, `sf`), kept so that each line can be
  traced to its Event-B clause.

## What it does not show

- **One model.** The figures come from one project. The nine-node runs of the network case
  studies are the check that the same shell carries a different model.
- **Equivalence is demonstrated, not proved.** The same packet counts on every node are strong
  evidence and not a refinement argument.
- **In structure 2 the model's events are emitted but do not drive the module.** The shell's
  transmit path produces the traffic. The network-layer structures are where the model's own
  events drive it.
