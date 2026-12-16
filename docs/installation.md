# Installation

To **generate** code you only need a browser. To **compile and run** the generated module you need
OMNeT++ and INET.

---

## 1. The tool

**In the browser:** open <https://komenpetch.github.io/wsn-codegen/>. There is nothing to install.

**On the command line:** you need Node.js 20 or later (tested on Node 22).

```bash
git clone https://github.com/komenpetch/wsn-codegen
cd wsn-codegen
npm install
npm run generate -- tests/fixtures/shdecom out
```

This writes `EbWsn.h`, `EbWsn.cc` and `EbWsn.ned` into `out/`. The options are on the
[Usage](usage.md) page.

---

## 2. OMNeT++ and INET

Every result on these pages was produced with these versions. Other operating systems were not tried.

| Component | Version |
|---|---|
| Operating system | Windows 11 |
| OMNeT++ | 6.3.0, with its bundled clang 20.1.5 (CLANG64 toolchain) |
| INET | 4.5.4 |

1. Install **OMNeT++ 6.3.0** from <https://omnetpp.org/>, in a path without spaces. Open its MSYS2
   CLANG64 shell (`mingwenv.cmd`).
2. Unpack **INET 4.5** and build it in release mode from that shell:

   ```bash
   cd <inet4.5>
   source setenv
   make makefiles
   make -j4 MODE=release
   ```

   This produces `libINET.dll` in `<inet4.5>/src`.
3. Use OMNeT++'s own compiler. INET's libraries are built against its C++ library, so a module must
   be built with it too; a separately installed GCC cannot link against them.

---

## 3. Check that a module compiles

A syntax check against the real INET headers needs no linking and takes seconds:

```bash
CLANG="<omnetpp>/tools/win32.x86_64/clang64/bin/clang++.exe"
for cc in out/*.cc; do
  "$CLANG" -fsyntax-only -std=c++17 -DINET_IMPORT -I out \
    -I "<inet4.5>/src" -I "<omnetpp>/include" "$cc"
done
```

Both `-DINET_IMPORT` and the OMNeT++ include path are required. Exit code 0 is the pass.

---

## 4. Run a module in a simulation

**Try the example first.** [shdecom-simulation.zip](downloads/shdecom-simulation.zip) holds a network
of one sink and three sensors, its `omnetpp.ini` and the generated files. Unpack it into a new folder,
then follow steps 2 and 4 below, adding `-o sim` to the makefile command and running `./sim.exe`. It
uses only stock INET modules. In 60 s the sensors send 59, 60 and 60 packets and the sink receives 179.

For your own module:

1. Create an OMNeT++ project that references `inet4.5`, and put the three files in it. The generated
   `.ned` declares no package, so the project folder must be package-less too.
2. Generate the makefile and build in release mode:

   ```bash
   opp_makemake -f --deep -O out -KINET4_5_PROJ=<path to inet4.5> -DINET_IMPORT \
     -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)'
   make MODE=release
   ```

   Run `opp_makemake` again whenever a file is added, removed or renamed.
3. Point the nodes at the module in `omnetpp.ini`.

   An **application** module (structures 1 and 2):

   ```ini
   *.sensor[*].app[0].typename = "EbWsn"
   ```

   A **network-layer** module (structures 3 and 4) sits directly above the MAC, so the node needs no
   IPv4 and no application:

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

   The case-study measurements also used the `Smac` MAC, which is not part of the repository. Use any
   MAC your INET build has.
4. Run from the CLANG64 shell, with `libINET.dll` on the `PATH`:

   ```bash
   export PATH="<inet4.5>/src:$PATH"
   ./<project>.exe -u Cmdenv -c <Config> -n ".;<inet4.5>/src" --sim-time-limit=60s
   ```

For headless runs, disable the OSG visualizer (`*.visualizer.osgVisualizer.typename = ""`).

---

## 5. If something does not work

| Symptom | Likely cause |
|---|---|
| `Class "EbWsn" not found` | the simulation was launched from another project's executable; build and run the project that holds the generated files |
| exit 127 naming `liboppqtenv.dll` | the real cause is a missing `libINET.dll`: use the CLANG64 shell, run `source setenv`, and put `<inet4.5>/src` on `PATH` |
| `make` asks for a source file that is gone | the makefile bakes in its source list; regenerate it |
| a debug build fails at run time on a missing MAC | a debug INET library may not contain the MAC the run names; build in release mode |
| an action from the model is missing | the model may spell relational override with a printable glyph rather than Rodin's U+E103; see [How it works](how-it-works.md#2-input-the-rodin-project) |
| `// UNTRANSLATED` in the output | no rule covers that clause. The event returns `false` so it cannot report a transition that did not happen |
| the module runs but sends nothing | you generated with `--v1`, which sends nothing by design |
| a multi-hop run behaves like one hop | read `attr configname` and the per-module `sensitivity` in the `.sca`; a radio setting that does not move with the network turns the field into a full mesh |
| the pasted test code is not running | a forgotten paste is silent: no result scalars appear and the event count differs from the case study's. Check that `mintRoute`, `aodv` or `dsr` is set and that every paste step was applied |

To report a problem, open an issue in the
[repository](https://github.com/komenpetch/wsn-codegen/issues). Name the structure you generated, say
whether the three files compile, and give the `attr configname` line and the event number the run ended
at.
