# Compile gate

The project's automated success criterion is that the generated C++ compiles against the real
OMNeT++/INET 4.5 headers. This gate runs `clang -fsyntax-only` on each generated `.cc`. It does not
link, needs no simulation project, and takes seconds.

## Prerequisites

Set three variables for your machine. The compiler must be the **clang that ships with OMNeT++**
(its CLANG64 toolchain); INET's libraries are built against that compiler's C++ library.

| Variable | Meaning | Example (Windows) |
|---|---|---|
| `CLANG` | OMNeT++'s clang++ | `<omnetpp>/tools/win32.x86_64/clang64/bin/clang++.exe` |
| `INET_SRC` | INET's `src` folder | `<inet4.5>/src` |
| `OPP_INC` | OMNeT++'s include folder | `<omnetpp>/include` |

`<omnetpp>` and `<inet4.5>` are the folders you installed OMNeT++ 6.3.0 and INET 4.5 into. See the
[README](../README.md#2-install-the-simulator) for installing them.

## Run

```bash
# 1. Generate a module (any structure; --v2 is the default)
npm run generate -- tests/fixtures/example out

# 2. Syntax-check each generated .cc (exit 0 = pass)
for cc in out/*.cc; do
  "$CLANG" -fsyntax-only -std=c++17 -DINET_IMPORT -I out -I "$INET_SRC" -I "$OPP_INC" "$cc"
done
```

`-DINET_IMPORT` and `-I "$OPP_INC"` are mandatory. Without the OMNeT++ include path `omnetpp.h` is not
found, and without `-DINET_IMPORT` INET's export macros expand wrongly. `-I out` lets each `.cc` find its
own header.

Structures 2 to 4 are self-contained: the Event-B context and helper templates are inlined into the
header, so the gate passes with only the three generated files present. Structure 1 `#include`s two
fixture headers, `eb_helpers.h` and `eb_context.h`, which `npm run generate` copies next to its output.

## Other structures

```bash
npm run generate -- tests/fixtures/example out-v3 --v3   # network protocol module
```

Structure 4 and the routing options (`--v4 --routing aodv|dsr`) need a project whose contexts
declare a control-packet split; the public fixture does not, so use your own model.

## What a pass means

Exit code 0 on every `.cc` means the module compiles against INET 4.5. It does not mean the module
behaves correctly; that is shown by building and running it in a simulation (README, section 3).
