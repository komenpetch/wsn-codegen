# Example simulation: one sink, three sensors

A small network that runs the module generated from the repository's public example project
(`tests/fixtures/example`), on stock INET modules.

1. Generate the three files into this folder, from the repository root:

   ```bash
   npm run generate -- tests/fixtures/example examples/sensorapp
   ```

2. Build and run it from the OMNeT++ shell, with INET built as described in the
   [installation page](../../docs/installation.md):

   ```bash
   cd examples/sensorapp
   opp_makemake -f --deep -O out -o sim -KINET4_5_PROJ=<path to inet4.5> -DINET_IMPORT \
     -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)'
   make MODE=release
   export PATH="<inet4.5>/src:$PATH"   # Linux: LD_LIBRARY_PATH, macOS: DYLD_LIBRARY_PATH
   ./sim -u Cmdenv -n ".;<inet4.5>/src"
   ```

**Expected result** (OMNeT++ 6.3.0, INET 4.5.4, 60 s of simulated time): the three sensors send 59,
60 and 60 packets and the sink receives 179. Read `packetSent:count` and `packetReceived:count` in
`results/*.sca`.
