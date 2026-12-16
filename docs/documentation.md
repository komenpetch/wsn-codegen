# Documentation

## User guide

- [Installation](installation.md): the tool, OMNeT++ and INET, compiling and running a module, and
  what to do when it fails.
- [Usage](usage.md): generating a module in the browser or from the command line.

## Case studies

Each case study gives its input, what is generated and what is pasted in, how it is run, and what was
measured. The [overview](case-studies/index.md) has the results side by side.

### SensorApp (application layer)

- [Case study document](case-studies/sensorapp.md)
- [Runnable example simulation](downloads/shdecom-simulation.zip) (see [Installation](installation.md#4-run-a-module-in-a-simulation))
- Example input and generated files: [project](downloads/shdecom-project.zip),
  [structure 2](downloads/shdecom-generated-structure2.zip),
  [structure 3](downloads/shdecom-generated-structure3.zip). These come from the repository's own
  public example, not from the case study's model.

### MintRoute

- [Case study document](case-studies/mintroute.md)
- Input model and generated files: not published yet (see [About](about.md#availability)).

### AODV

- [Case study document](case-studies/aodv.md)
- Input model and generated files: not published yet.

### DSR

- [Case study document](case-studies/dsr.md)
- Input model and generated files: not published yet.

## Reference

| Page | What it holds |
|---|---|
| [How it works](how-it-works.md) | the pipeline, the Rodin input, encoding selection, translation, the output contract and the four structures |
| [Translation rules](TRANSLATION_RULES.md) | the complete 39-rule catalog: the Event-B shape, the C++ produced, the storage form assumed, the evidence |
| [Rule map](rule-map.md) | which source rule implements which catalog rule |
| [Interface mapping](INTERFACE_MAPPING.md) | the per-interface Event-B to C++ mapping the catalog was induced from |
