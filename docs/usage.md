# Usage

Two ways to run WSN-CodeGen: the web application, and a headless command-line interface.
Both use the same engine and produce the same three files.

---

## In the browser

<https://komenpetch.github.io/wsn-codegen/>

Nothing to install. Parsing and generation execute locally in the browser, so the model is
never uploaded.

1. **Load the project.** Choose a Rodin project *folder*, or a *zip* archive of one. It
   needs the `.bum` machines and the `.buc` contexts they see.
2. **Check what was found.** The tool lists the machines in refinement order and names the
   module they merge into. If the chain shown is not the one you expected, the project is
   probably missing a `refinesMachine` link.
3. **Generate**, then save. Where the browser supports the File System Access API you can
   write the three files straight into a directory; otherwise they download as an archive.

The page reads which module to generate from the project and asks nothing:

| What the contexts declare | Module |
|---|---|
| no node named as a sink or destination | the application-layer module (structure 2) |
| a sink in `ND` | the network-layer module (structure 4) for MintRoute |
| a sink in a set of destinations | the network-layer module for AODV |
| a sink, and a route of nodes for each packet (`X ∈ PKT → (ℕ ⇸ ND)` or `PKT ↔ (ℕ × ND)`) | the network-layer module for DSR |

The route declaration is this tool's own convention for marking DSR; it only selects the
module and adds nothing to it. A network-layer module holds what the bundled patterns
translate to, plus the protocol's route decisions. Those decisions are not translated from the
model: the tool stores them, ported from existing implementations, and they keep
[their source's licence](how-it-works.md#7-translated-and-stored) (LGPL for MintRoute and
AODV, GPL for DSR).

Everything comes from the project's most-refined machine. A project that names a sink but that
the network-layer extension does not fit is refused with a message that names the missing state
and points to the command line (`--v2`); it is not given a different structure silently. An
archive that holds two different files with the same name (two copies of one project, zipped
from their parent folder) is refused as well, and the message names both paths.

---

## From the command line

Requires Node.js 20 or later. The engine is tested on Node 22.

```bash
git clone https://github.com/komenpetch/wsn-codegen
cd wsn-codegen
npm install
npm run generate -- <inputDir> <outDir>
```

`<inputDir>` is the Rodin project directory; `<outDir>` receives `EbWsn.h`, `EbWsn.cc`
and `EbWsn.ned`. For example, with the fixture shipped in the repository:

```bash
npm run generate -- tests/fixtures/example ./out
```

### Selecting the emitted structure

| Flag | Structure | Use it for |
|---|---|---|
| `--v1` | 1 | the paper's V1: `SensorApp`-shaped, transmit not bound. Five files; it sends nothing, by design, and is kept so the before-and-after comparison can be reproduced |
| `--v2` | 2 | the paper's V2: the same shell with the transmit bound. **The default** |
| `--v3` | 3 | the network protocol module with the bundled `PPkt` and `PRouteTable` extension |
| `--v4` | 4 | structure 3 plus the next-hop design; needs a project whose contexts split the control packet type |

```bash
npm run generate -- <inputDir> <outDir> --v3
npm run generate -- <inputDir> <outDir> --v4 --routing aodv
```

`--routing mintroute|aodv|dsr` chooses which control-packet split the bundled extension
applies in structures 3 and 4. Without it the tool reads the project's shape: a project that
declares a sink inside `ND` floods, a project that declares one among several destinations
reads as AODV, and a project that names no sink floods. The input is never edited to choose.
`dsr` is structure 4 only.

`--v4` adds the stored route decisions of the routing in use; `--no-logic` leaves them out,
which gives only what is translated from the model and the patterns.

Two more options: `--machine <name>` generates from a named machine instead of the
most-refined one, and `--no-drain` turns off the bounded repeat of the non-creating events
in each scheduler pass (structures 3 and 4; it is on by default).

The fixture in the repository generates structures 1 to 3. Structure 4 refuses it, because
the fixture's contexts declare no control split. Use `tests/fixtures/C0_project` for structure 4.

### What you need for each module

| What you want to do | What you need |
|---|---|
| Run a MintRoute, AODV or DSR simulation | only its *Generated Model* from the [documentation page](documentation.md); no Event-B model |
| Generate the application module or the plain network module | any project that fits, such as the public example |
| Generate MintRoute, AODV or DSR with their logic | a project built on the same pattern, with the packet state and a split of the control packet type |

The pattern project used for the three protocols is in the repository, `tests/fixtures/C0_project`.
The public example has no control split, so `--v4` refuses it.

```bash
npm run generate -- tests/fixtures/C0_project out --v4 --routing mintroute
npm run generate -- tests/fixtures/C0_project out --v4 --routing aodv
npm run generate -- tests/fixtures/C0_project out --v4 --routing dsr
```

### Other commands

```bash
npm test                              # the test suite
npm run dev                           # run the web app locally
npm run build                         # production build
npm run check:output -- <reference>   # byte-compare every output with a saved reference
node scripts/gen-rule-map.mjs         # regenerate docs/rule-map.md from the rule source
node scripts/gen-rule-map.mjs --check # fail if that file is stale
```

---

## Putting the module into OMNeT++

Compiling the module, running it in a simulation and fixing common failures are on the
[Installation](installation.md) page.
