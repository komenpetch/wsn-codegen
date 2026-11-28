# Simulation harnesses

The OMNeT++/INET harnesses the generated modules are measured in. Every
simulation number quoted in the project record was produced by one of these, so
they are kept here rather than only beside the simulator, where nothing is
version-controlled.

## ⚠ These are copies, and the working copy is elsewhere

A harness has to sit beside `inet4.5` to build — `opp_makemake` resolves
`-KINET4_5_PROJ=../inet4.5` relative to the project directory, and the NED path
is `.;../inet4.5/src`. So the **working** copy lives at
`Simulation/<name>/`, outside this repo, and what is here is a snapshot.

**When you change one, change it there and copy it back.** They will drift
otherwise, and a drifted harness is worse than none: it makes a recorded number
unreproducible while looking reproducible.

## Why they are not in a repo of their own

`Proj/` is deliberately not a git repository (settled 2026-09-19), and that is
not being reopened. This directory is the mitigation: the artifacts that cannot
be regenerated get history and a backup, and the ones that can are left out.

## What is here, and what is not

Kept — none of it can be regenerated:

| file | what it is |
|---|---|
| `omnetpp.ini` | the configs, with each one's prediction and falsifier written in |
| `SensorScopeNetwork.ned` | the nine-node field: geometry, scale factor, and the link-margin reasoning |
| `MinNetwork.ned` | the minimal network |
| `build.sh` / `run.sh` | build and run, including the environment traps |
| `loop.sh` | the route-publication feedback loop (generator → stage → build → run → assert) |
| `probe_state.mjs` | instruments finish() with container sizes, for residues the battery cannot see |
| `invariants.sh` | the flood's conservation laws, as a pass/fail battery |
| `leak_check.sh` / `leak_probe.mjs` | no delivery left waiting > 2 s — the regression check for the 2026-09-27 delivery leak, red-capable (101 stuck on the pre-fix build), and it restores and rebuilds the module whatever the outcome |
| `type_check.sh` / `type_probe.mjs` / `type_analyse.mjs` | the flood's conservation laws **per packet type** (a per-type defect can hide inside `invariants.sh`'s sums) plus per-type reach; takes an optional module dir to stage instead of `loop.sh`'s, so it checks both the flooding and the AODV routing; red-capable (proven on a hand-broken `.sca`); restores and rebuilds whatever the outcome |

Deliberately **not** kept:

- `EbWsn.{h,cc,ned}` — generated (named `Pm3Wsn` before 2026-10-09). `npm run generate -- AppLayer <out> --v3`
  reproduces them byte-identically, and a stale copy here would invite someone
  to read it as the current output.
- `Makefile` — written by `opp_makemake`, and it bakes in the source list at
  generation time. Regenerate it whenever a file is added, removed or renamed.
- `out/`, `results*/` — build output and measurement data.

## v4_static — step 3f, the route-table run test (2026-10-12)

`design/NextHop_Extension_Draft.md` §7: structure 4 generated from `C0_project`
as it is, on `v3_flood`'s field with `v4_mintroute [Config V4]`'s settings, and a
hand-written Specific class `StaticRoutes` (`StaticRoutes.{h,cc,ned}`) that feeds
fixed route entries to the generated `addEntry` and records what happened as
`static:*` scalars. `[Config Plain]` is the generated module alone, as a control.
`derive_wrapper.mjs` writes `StaticRoutesNetworkLayer.ned` from the generated
`EbWsn.ned` at staging (exactly two renames, refused otherwise), so it is not
kept here. `loop.sh` gates conditions 1–4; `invariants.sh` restates v3's I9 for
separate timers. Measured results are in its own `README.md`.

## v4_mintroute — structure 4 against the MintRoute baseline (2026-10-12)

Step 2 of D16: the generated structure 4 (`[Config V4]`) and INET's MintRoute
port (`[Config Baseline]`, in libINET) on `v3_flood`'s field, radio and MAC, no
apps on either. One executable runs both. `compare.mjs` prints the per-node
control counters side by side and refuses a run whose config name or per-module
sensitivity is not what it is read as. Measured results and the three
differences (who beacons, how often, rebroadcast) are in its own `README.md`.

**Step 3g (2026-10-13), `[Config Parent]`:** MintRoute's Specific class on the
generated module, hand-written and ported from the baseline under its own names:
`MintRoute.{h,cc,ned}` (operations), `MintRouteTable.h` (ETX state, under
`PRouteTable` virtually), `MintRoutePkt.h` (the route fields, under the generated
`RoutePkt`). `derive_wrapper.mjs` writes `EbMintRouteNetworkLayer.ned` at
staging; `check_copy.mjs` refuses the build if MintRoute's copy of the generated
transmit, or of PPkt's fields, has drifted; `loop.sh` runs `V4`, the control
`ParentPlain` and `Parent`, then `tree.mjs` (the tree's gates) and
`invariants.sh`; `type_check.sh`, `leak_check.sh` and their probes default to
`Parent`. The measured tree and every check are in its own `README.md`.

**The baseline with DATA (2026-10-17), `[Config BaselineData]` /
`[Config BaselineDataAsIs]`:** `BaselineMintRoute.{h,cc,ned}` subclasses INET's
MintRoute (libINET untouched) and, with `restoreMiximOrder = true`, counts a
received DATA frame before the duplicate check, as MiXiM does; SensorApp runs as
MyWSN sets it. `baseline_tree.mjs` reports the baseline's tree from its `bl:*`
scalars, and `draw_trees.mjs` draws v4's or the baseline's trees. Results in its
own `README.md`.

**The faithful MiXiM port (2026-11-23), `[Config MiximPort]` / `[Config MiximPortData]`:**
`MiximMintRoutePkt.msg`, `MiximMintRoute.{h,cc,ned}`, `MiximMintRouteNetworkLayer.ned` and
the probe `MiximMintRouteProbe.{h,cc,ned}`: an INET 4.5 port of the thesis's MiXiM MintRoute,
written for the complexity and similarity measurement under the fixed rule in
`design/MintRoute_MiXiM_Port_Design.md`. Results and caveats in its own `README.md`.

## v4_aodv — structure 4 with the AODV split (2026-10-18/19)

`design/V4_AODV_Plan.md`: `--v4 --routing aodv` from `C0_project`, on the old
field at 250 kbps, with INET AODV's route discovery and repair pasted into the
generated files as measurement-test code (`[AODV test code]`, behind `aodv`).
The staged `EbWsn.{h,cc,ned}` are those edited files, made by
`scratch/v4_aodv_2026-10-19/paste_aodv/tools/make_paste_aodv.mjs`, so they are not
kept here. `BaselineAodv.{h,cc,ned}` subclasses INET's AODV to record its routes
(`[Config Baseline]`); `derive_baseline_net.mjs` writes
`SensorScopeAodvNetwork.ned` at staging. `route.mjs`, `fail.mjs`,
`baseline_route.mjs`, `compare_aodv.mjs` and `tree_svg.mjs` read the results;
`invariants.sh`, `type_check.sh` and `leak_check.sh` are restated for the test
code. `similarity_aodv.mjs` (2026-10-27) scores the ported functions against
INET's `Aodv.cc` by name (`--self` is the positive control). Results in its own
`README.md`.

## v4_dsr — structure 4 with the DSR split (2026-10-24, rebuilt 2026-11-28)

`design/V4_DSR_UU_Plan.md`: `--v4 --routing dsr` from `C0_project`, on the same old
field and settings as `v4_aodv`, with DSR's route discovery pasted into the
generated files as measurement-test code (`[DSR test code]`, behind `dsr`),
**ported from DSR-UU** (`DSR/inetmanet-4.x`), which is also the baseline. The
baseline runs in its own harness (`v4_dsruu_fix`); DSR-UU's sources are GPL and
are not copied here. The staged `EbWsn.{h,cc,ned}` are the edited files, made by
`scratch/v4_dsr_uu/paste_dsr_uu/tools/make_paste_dsr_uu.mjs`, so they are not
kept here either. `route.mjs` checks every cached path against the field's links,
computed from the `.ned` positions and the `.sca`'s radio parameters, the retry
times against DSR-UU's, and the model's and INET's routes against the chosen
path; `tree_svg.mjs` checks a route picture against its run; `invariants.sh`,
`leak_check.sh` and `type_check_b3.sh` (with `type_probe_b3.mjs`) are the
conservation checks, restated for DSR-UU's retries.

The earlier version (until 2026-11-28) was written from the thesis and the Final
Report and compared with a baseline written for this project
(`DSRRoute.{h,cc,ned}`, `CTL6.{h,cc}`, `DSRPkt.msg`, `baseline_dsr.mjs`,
`similarity_dsr.mjs`, `compare_dsr.mjs`; ⚠ not independent of its test code).
Those files are kept as that record. Results in its own `README.md`.

## v3_aodv and v3_flood — one folder per routing (2026-09-27)

Both folders generate from **`Update_wsn/C0_project` as it is** — read in place,
never copied, never edited, nothing added: both routings come from the pattern the
tool ships. The scripts are identical; the ONLY difference is the `ROUTING` file
(`aodv` / `flooding`), which `loop.sh` passes to the generator as `--routing` to
choose the pattern's control split (flooding ROUTE/BEACON, AODV RREQ/RREP/RRER).
`loop.sh` **refuses (exit 3) when the generator produced the other routing** —
proven by making the generator ignore `--routing`. Each folder has its own
`README.md`. Every script derives the folder and the executable name from where it
lives, so nothing in either points at `v3_net`.

**v3_net stays as it is**: every measurement recorded before these two existed
was made there.

## v3_net

Structure 3 as a `NetworkProtocolBase`, on the nine-node SensorScope field.
Two configs: `Sink` (the flood, with the sink as a destination) and
`SinkBeacon` (sink-originated, one hop — ⚠ a broadcast, not a sink-seeded
flood; `Dests` does double duty, so a node that consumes is a node that does
not forward).

Both scripts run from the OMNeT++ MSYS2 CLANG64 shell:

```bash
MSYSTEM=CLANG64 CHERE_INVOKING=1 \
  <omnetpp>/tools/win32.x86_64/usr/bin/bash.exe -lc \
  '/c/Users/Komen/Desktop/Proj/Simulation/v3_net/loop.sh'
```

⚠ Not from plain Git Bash: `source setenv` there does not add
`tools/win32.x86_64/clang64/bin`, and the run then dies with a missing-DLL
error naming the wrong library (`liboppqtenv.dll` when the absent one is
`libINET.dll`).

## Not yet mirrored

`Simulation/v3_bundled/` (the app-shell structure 3) and
`Simulation/inet4.5/codegen_results/` (the network-layer harness for `M4Wsn`
and the RTMCS configs) are still unversioned. They hold recorded measurements
too and have the same exposure.
