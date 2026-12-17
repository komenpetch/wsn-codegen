# Installation

This page takes you from nothing to a simulation running in the OMNeT++ IDE. If you only want to
**generate** code, open the [tool](https://komenpetch.github.io/wsn-codegen/) in your browser; there is
nothing to install.

On this page: [Before you start](#before-you-start) · [Install OMNeT++](#1-install-omnet) ·
[Install INET](#2-install-inet) · [Run your first simulation](#3-run-your-first-simulation) ·
[Use your own model](#4-use-your-own-model) · [Problems](#if-something-fails) ·
[Command line](#optional-the-command-line)

---

## Before you start

OMNeT++ runs on Windows, Linux and macOS. You need these downloads:

| Download | Where |
|---|---|
| OMNeT++ **6.3.0**, the archive for your operating system | [omnetpp.org](https://omnetpp.org/download/old) |
| INET **4.5.4** source (`inet-4.5.4-src.tgz`), only if the IDE cannot download it | [INET releases](https://github.com/inet-framework/inet/releases/tag/v4.5.4) |
| The example project | [example-simulation.zip](downloads/example-simulation.zip) |

The example's expected result and the problems listed below were checked on Windows. The Linux and
macOS commands follow the usual OMNeT++ procedure and were not run for this page.

Two placeholders are used below. Neither path may contain spaces.

- `<omnetpp>`: the folder you extract OMNeT++ into.
- `<workspace>`: a new folder for your IDE projects.

---

## 1. Install OMNeT++

The [OMNeT++ installation guide](https://doc.omnetpp.org/installguide/) is the full reference and
lists what each operating system needs first. It describes the newest release, so some file names
differ from 6.3.0.

1. Extract the archive. This gives `<omnetpp>`.
2. Open the OMNeT++ shell.

   - **Windows:** double-click `mingwenv.cmd` in `<omnetpp>`.
   - **Linux and macOS:** install the packages the guide lists, open a terminal and run:

     ```bash
     cd <omnetpp>
     source setenv
     ```

3. Configure and build. `-j` sets how many compile jobs run at once; use your number of processor
   cores.

   ```bash
   ./configure
   make -j$(nproc)
   ```

   On macOS, write `make -j$(sysctl -n hw.ncpu)`.

4. Check the build. Run the `aloha` sample:

   ```bash
   cd samples/aloha
   ./aloha
   ```

   A simulation window opens. Close it.
5. In the same shell, start the IDE:

   ```bash
   omnetpp
   ```

---

## 2. Install INET

The IDE can download and install INET **4.5.4** for you. This needs an internet connection.

1. When the IDE asks for a workspace, choose `<workspace>`.
2. Close the **Welcome** screen. In the **First Steps** window, keep **Install INET Framework**
   ticked and click **OK**. If the window does not appear, open **Help > Install Simulation Models**
   and choose INET. A project named `inet4.5` appears.
3. The IDE starts building INET in debug mode. Stop that build with the red square button above the
   **Console**.
4. Right-click `inet4.5` and choose **Build Configurations > Set Active > release**.
5. Press **Ctrl+B** (**Cmd+B** on macOS). The first build takes a long time. It is finished when
   the console ends without errors and `inet4.5/src` holds the INET library: `libINET.dll` on
   Windows, `libINET.so` on Linux, `libINET.dylib` on macOS.

### Without an internet connection in the IDE

Clear **Install INET Framework**, then:

1. In the OMNeT++ shell, extract the INET source you downloaded into the workspace. On Windows, use
   the shell and not the built-in extractor:

   ```bash
   cd <workspace>
   tar xvfz <download folder>/inet-4.5.4-src.tgz
   ```

   A folder named `inet4.5` appears. The Windows shell writes `C:\...` paths as `/c/...`, and there
   `tar` may report `Cannot create symlink` errors and exit with a failure status. These are links
   to pictures in the showcases; the build does not need them.
2. In the IDE, choose **File > Import > General > Existing Projects into Workspace**. Select
   `<workspace>` as the root folder and press **Refresh** if no project is listed. Leave **Copy
   projects into workspace** unchecked and click **Finish**.
3. Continue with steps 4 and 5 above.

---

## 3. Run your first simulation

The example is one sink and three sensors, running a module generated from the public example project.

1. Unzip `example-simulation.zip` into `<workspace>`. A folder named `sensorapp` appears.
2. Choose **File > Import > General > Existing Projects into Workspace**, select `<workspace>`, leave
   **Copy projects into workspace** unchecked, and click **Finish**.
3. Right-click `sensorapp`, choose **Build Configurations > Set Active > release**.
4. Right-click `sensorapp` and choose **Build Project**.
5. Expand `sensorapp`, right-click `omnetpp.ini` and choose **Run As > OMNeT++ Simulation**. If a
   **Launch Configuration Created** message appears, click **OK**.
6. In the simulation window, press **Fast run** and wait. When **Simulation time limit reached**
   appears (at 60 s), click **OK** and close the window.
7. Open `sensorapp/results/General-#0.sca` and search for `packetReceived:count`. The sink shows **179**.
   The three sensors' `packetSent:count` values are 59, 60 and 60.

---

## 4. Use your own model

1. In the [tool](https://komenpetch.github.io/wsn-codegen/), load your Rodin project and press
   **Generate**. You get `EbWsn.h`, `EbWsn.cc` and `EbWsn.ned`.
2. In the IDE, choose **File > New > OMNeT++ Project** and create an empty project.
3. Right-click it, choose **Properties > Project References**, and check `inet4.5`.
4. Copy the three files into the project. The generated `.ned` declares no package, so keep the files
   in the project's top folder and remove any `package.ned` there.
5. Add a network and an `omnetpp.ini`. The example's `SensorNetwork.ned` and `omnetpp.ini` are a
   starting point.
6. Point the nodes at the module in `omnetpp.ini`.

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
   ```

7. Set the release configuration, build and run as in section 3.

---

## If something fails

| What you see | What to do |
|---|---|
| `./configure` or `make` is not found | you are not in the OMNeT++ shell; open it as in [section 1](#1-install-omnet), step 2 |
| errors from paths while building | move OMNeT++ or the workspace to a path without spaces |
| the example does not import, or shows a missing project | check that the INET project is named `inet4.5`; if not, set it under **Properties > Project References** |
| `unable to find library -lINET_dbg` | the project is set to debug; choose **Build Configurations > Set Active > release** |
| `Class "EbWsn" not found` | you ran another project; build and run the project that holds the generated files |
| Windows: exit 127 naming `liboppqtenv.dll` | the real cause is a missing `libINET.dll`; build INET in release mode |
| `make` asks for a source file that is gone | choose **Project > Clean**, then build again |
| a run fails on a missing MAC or module in a debug build | build and run the release configuration |
| the module runs but sends nothing | you generated with `--v1`, which sends nothing by design |
| `// UNTRANSLATED` in the output | no rule covers that clause; the event returns `false` |

For anything else, open an issue in the
[repository](https://github.com/komenpetch/wsn-codegen/issues) with the error text and the
`attr configname` line from the `.sca` file.

---

## Optional: the command line

**Generate without the browser** (Node.js 20 or later):

```bash
git clone https://github.com/komenpetch/wsn-codegen
cd wsn-codegen
npm install
npm run generate -- tests/fixtures/example out
```

**Check that a module compiles**, without linking. Run this in the OMNeT++ shell, where `clang++`
is on the path; if your OMNeT++ was configured with GCC, use `g++`:

```bash
for cc in out/*.cc; do
  clang++ -fsyntax-only -std=c++17 -DINET_IMPORT -I out \
    -I "<inet>/src" -I "<omnetpp>/include" "$cc"
done
```

**Build and run without the IDE**, from the project folder in the OMNeT++ shell:

```bash
opp_makemake -f --deep -O out -o sim -KINET4_5_PROJ=<inet> -DINET_IMPORT \
  -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)'
make MODE=release
./sim -u Cmdenv -n ".;<inet>/src"
```

The program must find the INET library. Before running it, add `<inet>/src` to `PATH` on Windows,
`LD_LIBRARY_PATH` on Linux or `DYLD_LIBRARY_PATH` on macOS.

Build modules with the same compiler as OMNeT++ and INET. On Windows that is the compiler OMNeT++
ships: a separately installed GCC cannot link against INET's libraries there.

## Next

- [Usage](usage.md): the tool's options
- [Case studies](case-studies/index.md): the protocol modules and their results
