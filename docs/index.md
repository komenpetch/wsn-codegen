# WSN-CodeGen

WSN-CodeGen is a free web application that generates compilable **OMNeT++/INET** C++ from a
pattern-based Rodin Event-B model of a wireless sensor network. It runs entirely in your browser:
nothing is uploaded.

WSN-CodeGen is available now, {{version}}.

<p class="buttons"><a href="https://komenpetch.github.io/wsn-codegen/">Open the tool</a> <a href="downloads/shdecom-project.zip">Download the example project</a></p>

## Highlights

- **One project in, one module out.** A Rodin project (`.bum` machines and `.buc` contexts, with no
  annotation added) becomes three self-contained files, `EbWsn.h`, `EbWsn.cc` and `EbWsn.ned`, ready
  for an OMNeT++/INET 4.5 simulation.
- **Set-theoretic guards are translated, not rewritten by hand.** Relational image, domain
  restriction and membership over relations are covered by a [39-rule catalog](TRANSLATION_RULES.md)
  taken from the WSN event component patterns themselves.
- **Nothing is dropped silently.** A clause no rule matches is emitted as a `// UNTRANSLATED` comment,
  and its event refuses to fire. Every published result is also checked by running the module.

| Framework | Class architecture | Route tree |
|---|---|---|
| [![Overview: an Event-B model is parsed and flattened, mapped by rules and generated as three files](assets/paper-overview.png)](assets/paper-overview.png) | [![Class architecture: interface, base, pattern and specific classes in four groups](assets/class-architecture.png)](assets/class-architecture.png) | [![A route tree on the nine-node field: each sensor's arrow points to its parent](assets/mintroute-tree.svg)](assets/mintroute-tree.svg) |

*Click a figure to open it. The framework figure is from the paper, which counts 38 rules; the catalog has
39 since `PActivate` was added.*

## What is generated and what is not

The generated part is the common part of a WSN node: sensing, packet creation, the neighbour and
destination buffers, the send and receive path, the packet type classes (`PPkt`) and the neighbour table
(`PRouteTable`). The protocol-specific part (MintRoute's parent selection, AODV's route discovery, DSR's
path handling) is hand-written test code, pasted into the generated module and marked line by line.

Start with the [Documentation](documentation.md), then [Usage](usage.md).
