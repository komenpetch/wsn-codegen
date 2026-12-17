# wsn-codegen

Generates compilable **OMNeT++ / INET 4.5** C++ from a pattern-based **Rodin Event-B** model of a
wireless sensor network (WSN).

Load a Rodin project (any refinement chain; machine names are not fixed) and the tool merges the
whole chain into **one module** and writes exactly three files: `EbWsn.h`, `EbWsn.cc` and
`EbWsn.ned`. Depending on the model, the module is an application (shaped like INET's `SensorApp`)
or a network protocol (shaped like INET's `MintRoute`) for MintRoute, AODV or DSR.

- **Live tool:** <https://komenpetch.github.io/wsn-codegen/>
- **Documentation:** <https://komenpetch.github.io/wsn-codegen/docs/>

The tool runs entirely in the browser (TypeScript, React, Vite); nothing is uploaded. A command-line
interface does the same job for scripts.

> This is the tool of an undergraduate project, *Automatic Code Generation Framework from Event-B
> Models for Wireless Sensor Networks*, extending the pattern-based modelling work of Intana et al.
> (ECTI-CON 2020). Its success criterion is that the generated C++ **compiles and runs** in the
> OMNeT++/INET simulator.

---

## What is in the output

| | Model has no medium (application layer) | Model has a medium (network layer) |
|---|---|---|
| `EbWsn.h`, `EbWsn.cc` | `inet::ApplicationBase` subclass shaped like INET's `SensorApp` | `NetworkProtocolBase` + `INetworkProtocol` subclass shaped like INET's `MintRoute`, with the packet classes, one send method per packet type, an event scheduler and the medium binding |
| `EbWsn.ned` | `simple EbWsn like IApp` | `simple EbWsn like INetworkProtocol` plus an `EbWsnNetworkLayer` compound module |

Every Event-B event becomes one guarded `bool` method. The Event-B context and the helper
templates are inlined into the header, so the three files compile on their own. Each module sits in
its own C++ namespace, so two generated modules can be linked into one executable.

Which of the two you get is read from the model, never asked for. Clauses the 39-rule catalog
cannot translate are emitted as `// UNTRANSLATED` comments and the event refuses to fire; nothing
is dropped silently.

---

## 1. Install the tool

Requires **Node.js 20 or later** (tested on Node 22) and npm.

```bash
git clone https://github.com/komenpetch/wsn-codegen
cd wsn-codegen
npm install
```

Run the web app locally:

```bash
npm run dev          # open http://localhost:5173/wsn-codegen/  (note the base path)
```

Or use the command line. The repository ships a small example, `tests/fixtures/example`, and the pattern project the three
protocols are generated from, `tests/fixtures/C0_project` (use it with `--v4 --routing mintroute|aodv|dsr`):

```bash
npm run generate -- tests/fixtures/example out
```

This writes `EbWsn.h`, `EbWsn.cc` and `EbWsn.ned` into `out/`.

### Choosing the emitted structure

| Flag | Structure |
|---|---|
| `--v1` | `SensorApp`-shaped shell, transmit not bound. Sends nothing, by design; kept for the paper's before/after comparison |
| `--v2` | the same shell with the transmit bound (**default**) |
| `--v3` | a network protocol module with the bundled `PPkt` and `PRouteTable` extension |
| `--v4` | structure 3 plus next-hop routing, and the stored protocol logic for the chosen routing |

Related options: `--routing mintroute|aodv|dsr` picks the control-packet split for structures 3 and 4
(`dsr` is structure 4 only), `--machine <name>` generates from a named machine instead of the
most-refined one, `--no-logic` leaves out the stored protocol logic, and `--no-drain` turns off the
bounded repeat of non-creating events in each scheduler pass.

The web app always reads the module kind from the project; the options above are CLI-only.

---

## 2. Install the simulator

Step by step, with the OMNeT++ IDE: the [installation page](https://komenpetch.github.io/wsn-codegen/docs/installation.html).

OMNeT++ runs on Windows, Linux and macOS. The versions to use are **OMNeT++ 6.3.0** and
**INET 4.5.4**. The results in this repository were measured on Windows with OMNeT++'s bundled clang
20.1.5; the Linux and macOS commands were not run for this project.

1. **Install OMNeT++ 6.3.0** from <https://omnetpp.org/> and unpack it somewhere without spaces in
   the path. Open its shell: on Windows double-click `mingwenv.cmd`; on Linux and macOS install the
   packages its installation guide lists, then run `source setenv` in the OMNeT++ folder. Build it:

   ```bash
   ./configure
   make -j$(nproc)    # macOS: make -j$(sysctl -n hw.ncpu)
   ```

2. **Install INET 4.5** into a folder of its own and build it in release mode from the same shell:

   ```bash
   cd <inet4.5>
   source setenv
   make makefiles
   make -j$(nproc) MODE=release
   ```

   This produces the INET library in `<inet4.5>/src`: `libINET.dll` on Windows, `libINET.so` on
   Linux, `libINET.dylib` on macOS.
3. **Use the same compiler as OMNeT++ and INET.** On Windows that is the compiler OMNeT++ ships: a
   separately installed GCC cannot link against INET's libraries there.

### Check that a generated module compiles

A syntax check against the real INET headers needs no linking and takes seconds. Run it in the
OMNeT++ shell; if your OMNeT++ was configured with GCC, use `g++`:

```bash
for cc in out/*.cc; do
  clang++ -fsyntax-only -std=c++17 -DINET_IMPORT -I out \
    -I "<inet4.5>/src" -I "<omnetpp>/include" "$cc"
done
```

`-DINET_IMPORT` and the OMNeT++ include path are both required. Exit code 0 is the project's
automated success criterion. More detail is in [`scripts/compile-gate.md`](scripts/compile-gate.md).

---

## 3. Run a generated module in a simulation

A ready example is in [`examples/sensorapp`](examples/sensorapp/README.md): one sink and three
sensors on stock INET modules.

1. Create an OMNeT++ project that **references `inet4.5`** and put `EbWsn.h`, `EbWsn.cc` and
   `EbWsn.ned` in it. The generated `.ned` declares no package, so the project directory must be
   package-less too.
2. Generate the makefile and build the **release** configuration (INET's debug library in a
   typical tree is not built):

   ```bash
   opp_makemake -f --deep -O out -KINET4_5_PROJ=<path to inet4.5> -DINET_IMPORT \
     -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)'
   make MODE=release
   ```

   Regenerate the makefile whenever a file is added, removed or renamed.
3. Point the nodes at the module in `omnetpp.ini`.

   Structures 1 and 2 (application):

   ```ini
   *.sensor[*].app[0].typename = "EbWsn"
   ```

   Structures 3 and 4 (network protocol, directly above the MAC; no IPv4, no application):

   ```ini
   **.hasIpv4 = false
   **.hasGn   = true
   *.sensor*.numApps = 0
   *.sink.numApps    = 0
   *.sink.generic.typename    = "EbWsnNetworkLayer"
   *.sensor*.generic.typename = "EbWsnNetworkLayer"
   *.sink.generic.np.sinkAddress    = "sink"
   *.sensor*.generic.np.sinkAddress = "sink"
   **.wlan[*].typename       = "WirelessInterface"
   **.wlan[*].radio.typename = "ApskScalarRadio"
   ```

   The case-study measurements also used the `Smac` MAC (`**.wlan[*].mac.typename = "Smac"`), which
   is not part of this repository; any INET MAC works for your own runs.
4. Run from the OMNeT++ shell. The program must find the INET library: put `<inet4.5>/src` on
   `PATH` on Windows, `LD_LIBRARY_PATH` on Linux or `DYLD_LIBRARY_PATH` on macOS.

   ```bash
   export PATH="<inet4.5>/src:$PATH"
   ./<project> -u Cmdenv -c <Config> -n ".;<inet4.5>/src" --sim-time-limit=60s
   ```

For headless runs, disable the OSG visualizer (`*.visualizer.osgVisualizer.typename = ""`).

### If it fails

| Symptom | Likely cause |
|---|---|
| Windows: exit 127 naming `liboppqtenv.dll` | the real cause is a missing `libINET.dll`: use the OMNeT++ shell, run `source setenv`, and put `<inet4.5>/src` on `PATH` |
| `Class "EbWsn" not found` | the simulation was launched from another project's executable |
| `make` wants a source file that no longer exists | the makefile bakes in its source list; regenerate it |
| the run ends but nothing was sent | check you did not generate with `--v1` |
| a multi-hop run behaves like one hop | read `attr configname` and the per-module `sensitivity` in the `.sca`; a radio setting that does not move with the network can turn the field into a full mesh |

The [usage page](docs/usage.md) lists more.

---

## Protocol case studies

The network-layer modules for **MintRoute**, **AODV** and **DSR** carry the translated model plus
protocol logic ported from existing implementations (see [License](#license)). Each case-study page
gives the input shape, what is generated and what is pasted in, the configurations, and the measured
results:
[MintRoute](docs/case-studies/mintroute.md) · [AODV](docs/case-studies/aodv.md) ·
[DSR](docs/case-studies/dsr.md) · [overview](docs/case-studies/index.md).

The pattern project the three protocols are generated from is in `tests/fixtures/C0_project`. The
other Event-B case-study models and the simulation harnesses are not part of this repository.

---

## Documentation

`docs/` is the source of the documentation site. Start at [docs/index.md](docs/index.md).

| Page | For |
|---|---|
| [index.md](docs/index.md) | what the tool is, what it produces, its scope |
| [documentation.md](docs/documentation.md) | the index: user guide, case studies, reference |
| [installation.md](docs/installation.md) | the tool, OMNeT++ and INET, compiling and running a module |
| [how-it-works.md](docs/how-it-works.md) | the pipeline, the Rodin input, encoding selection, the output contract |
| [usage.md](docs/usage.md) | running the tool and placing the module in an OMNeT++ project |
| [TRANSLATION_RULES.md](docs/TRANSLATION_RULES.md) | the 39-rule catalog |
| [rule-map.md](docs/rule-map.md) | which source rule implements which catalog rule (generated by `node scripts/gen-rule-map.mjs`) |
| [about.md](docs/about.md) | the project, the people, availability |

---

## Development

```bash
npm test                    # vitest suite (engine, snapshots, docs site)
npm run typecheck           # tsc -b over src, scripts and tests
npm run lint                # ESLint
npm run build               # typecheck, production build, and the docs site into dist/
npm run check:output -- <reference>   # byte-compare every output with a saved reference
```

A few tests compile and run C++ and need OMNeT++'s clang on the `PATH`; and tests that read the
advisor's Event-B models are skipped when those folders are absent, as on a fresh clone.

| Command | What it does |
|---|---|
| `npm run generate` | merge a project into one module |
| `npm run scan` | untranslated-clause counts per machine |
| `npm run shapes` | the same gap grouped by clause shape |
| `npm run event` | print one event's flattened guards and actions |

```
src/engine/    the pipeline: parser → flattener → encoding → rules → emitter, plus the
               network-layer passes (packet classes, scheduler, medium binding, shell)
src/assets/    helper headers, the bundled pattern extension and the stored protocol logic
src/io/        folder read, folder and zip write
src/App.tsx    the web page
scripts/       CLI, docs build, measurement and benchmark scripts
tests/         unit tests, fixtures and generation snapshots
docs/          the documentation site sources
```

Pushing to `main` runs the tests and the build, then deploys to GitHub Pages
(`.github/workflows/deploy.yml`).

---

## License

The tool is under the **MIT** licence ([LICENSE](LICENSE)), with one exception: the protocol logic it
adds to network modules is ported from other software and keeps that software's licence
(LGPL-3.0-or-later for MintRoute and AODV, GPL-2.0-or-later for DSR). A generated module that
contains it carries the same licence. Details: [`src/assets/protocol-logic/LICENSE.md`](src/assets/protocol-logic/LICENSE.md).
