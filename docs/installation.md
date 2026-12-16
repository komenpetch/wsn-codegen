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

You need Windows 11 and these three downloads:

| Download | Where |
|---|---|
| OMNeT++ **6.3.0**, the Windows archive | [omnetpp.org](https://omnetpp.org/download/old) |
| INET **4.5.4** source (`inet-4.5.4-src.tgz`, about 21 MB) | [INET releases](https://github.com/inet-framework/inet/releases/tag/v4.5.4) |
| The example project | [shdecom-simulation.zip](downloads/shdecom-simulation.zip) |

Other operating systems were not tried.

---

## 1. Install OMNeT++

These steps follow the [OMNeT++ installation guide](https://doc.omnetpp.org/installguide/ch-windows-omnetpp).

1. Extract the OMNeT++ archive to a folder whose path has no spaces, for example `C:\omnetpp-6.3.0`.
2. In that folder, double-click `mingwenv.cmd`. A shell window opens.
3. In the shell, configure and build OMNeT++:

   ```bash
   ./configure
   make -j16
   ```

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

1. When the IDE asks for a workspace, choose a new folder without spaces, for example `C:\wsn`.
2. Close the **Welcome** screen. In the **First Steps** dialog, clear **Install INET Framework** and
   click **OK**. The IDE would install a different version.
3. In the OMNeT++ shell, extract INET into the workspace. Use the shell, not Windows' built-in
   extractor:

   ```bash
   cd /c/wsn
   tar xvfz /c/Users/<your name>/Downloads/inet-4.5.4-src.tgz
   ```

   A folder named `inet4.5` appears. `tar` reports about 40 `Cannot create symlink` errors and says it
   is exiting with a failure status. These are links to pictures in the showcases; the build does not
   need them.
4. In the IDE, choose **File > Import > General > Existing Projects into Workspace**. Select `C:\wsn`
   as the root folder and press **Refresh** if no project is listed. Leave **Copy projects into
   workspace** unchecked and click **Finish**. A project named `inet4.5` appears.
5. Right-click `inet4.5`, choose **Build Configurations > Set Active > release**. The default is debug.
6. Press **Ctrl+B**. The first build took about 40 minutes on the author's laptop. It is finished when
   the console ends without errors and `inet4.5/src` holds `libINET.dll`.

---

## 3. Run your first simulation

The example is one sink and three sensors, running a module generated from the public example project.

1. Unzip `shdecom-simulation.zip` into `C:\wsn`. A folder named `sensorapp` appears.
2. Choose **File > Import > General > Existing Projects into Workspace**, select `C:\wsn`, leave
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
| `./configure` or `make` is not found | you are not in the OMNeT++ shell; open `mingwenv.cmd` |
| errors from paths while building | move OMNeT++ or the workspace to a path without spaces |
| the example does not import, or shows a missing project | check that the INET project is named `inet4.5`; if not, set it under **Properties > Project References** |
| `unable to find library -lINET_dbg` | the project is set to debug; choose **Build Configurations > Set Active > release** |
| `Class "EbWsn" not found` | you ran another project; build and run the project that holds the generated files |
| exit 127 naming `liboppqtenv.dll` | the real cause is a missing `libINET.dll`; build INET in release mode |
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
npm run generate -- tests/fixtures/shdecom out
```

**Check that a module compiles**, without linking:

```bash
CLANG="<omnetpp>/tools/win32.x86_64/clang64/bin/clang++.exe"
for cc in out/*.cc; do
  "$CLANG" -fsyntax-only -std=c++17 -DINET_IMPORT -I out \
    -I "<inet>/src" -I "<omnetpp>/include" "$cc"
done
```

**Build and run without the IDE**, from the project folder in the OMNeT++ shell:

```bash
opp_makemake -f --deep -O out -o sim -KINET4_5_PROJ=<inet> -DINET_IMPORT \
  -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)'
make MODE=release
export PATH="<inet>/src:$PATH"
./sim.exe -u Cmdenv -n ".;<inet>/src"
```

Modules must be built with the compiler that OMNeT++ ships. INET's libraries are built against its C++
library, so a separately installed GCC cannot link against them.

## Next

- [Usage](usage.md): the tool's options
- [Case studies](case-studies/index.md): the protocol modules and their results
