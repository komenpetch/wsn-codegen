# Documentation

## User Guide Document

- [Installation Guide Document](installation.md): the tool, OMNeT++ and INET, compiling and running
  a module, and what to do when it fails
- [User Guide Document](usage.md): generating a module in the browser or from the command line

## Case Study Documentation

The [overview](case-studies/index.md) has the results side by side.

### SensorApp (application layer)

- [SensorApp Case Study Document](case-studies/sensorapp.md)
- [Example Simulation](downloads/example-simulation.zip): ready to run, see
  [Installation](installation.md#3-run-your-first-simulation)
- [Example Model](downloads/example-project.zip), with its
  [structure 2](downloads/example-generated-structure2.zip) and
  [structure 3](downloads/example-generated-structure3.zip) output. These come from the repository's
  own public example, not from the case study's model.

### MintRoute

- [MintRoute Case Study Document](case-studies/mintroute.md)
- [Benchmark Model](downloads/mintroute-benchmark.zip): the hand-written MintRoute for INET
- [Generated Model](downloads/mintroute-generated.zip): the module the tool makes, ready to import into the OMNeT++ IDE with standard INET 4.5.4

### AODV

- [AODV Case Study Document](case-studies/aodv.md)
- [Benchmark Model](downloads/aodv-benchmark.zip): INET's hand-written AODV
- [Generated Model](downloads/aodv-generated.zip): the module the tool makes, ready to import into the OMNeT++ IDE with standard INET 4.5.4

### DSR

- [DSR Case Study Document](case-studies/dsr.md)
- [Benchmark Model](downloads/dsr-benchmark.zip): DSR-UU, the hand-written implementation
- [Generated Model](downloads/dsr-generated.zip): the module the tool makes, ready to import into the OMNeT++ IDE with standard INET 4.5.4

The input model of MintRoute, AODV and DSR is not published. Each Generated Model is what the tool
makes today; the figures on the case-study pages were measured earlier, with the protocol code pasted
in by hand. The Benchmark Models are not runnable on standard INET: each has a README saying what it
needs. The licence of each download is in its `licences` folder.

## Reference

| Page | What it holds |
|---|---|
| [How it works](how-it-works.md) | the pipeline, the Rodin input, encoding selection, translation, the output contract and the four structures |
| [Translation rules](TRANSLATION_RULES.md) | the complete 39-rule catalog: the Event-B shape, the C++ produced, the storage form assumed, the evidence |
| [Rule map](rule-map.md) | which source rule implements which catalog rule |
| [Interface mapping](INTERFACE_MAPPING.md) | the per-interface Event-B to C++ mapping the catalog was induced from |
