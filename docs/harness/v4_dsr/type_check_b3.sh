#!/bin/bash
# PER-TYPE check, STAGE-3 ADAPTATION (type_check_b3.sh). The same per-type conservation laws, counters and analysis as
# type_check.sh (type_analyse.mjs is shared and unchanged); two differences, both about HOW it is run:
#  1. it instruments with type_probe_b3.mjs, which finds a per-type event whether the binder counts it as
#     `firedCount["e"]++;` (modules up to phase 6 stage 2) or ends in `return fired("e", call);` (stage 3, B3);
#     PROBE=type_probe.mjs runs the ORIGINAL probe instead (it works on a stage-2 module only, and refuses a stage-3 one);
#  2. it works on a SCRATCH COPY of this folder with the given module swapped in, so it needs no loop.sh generation, never
#     touches the staged module or results/, and can measure any generation (stage 2 or stage 3) side by side.
# type_check.sh and its recorded results (.type_*) are kept unchanged as historical evidence.
#
#   [PROBE=type_probe.mjs] [WORK_ROOT=<dir>] type_check_b3.sh <module-dir> <label> [sim-time] [config] [run]
#   defaults: 360s Route360 0
#
# <module-dir> holds EbWsn.{h,cc,ned}. Output: $WORK_ROOT/<label>/{build.log,run.log,res/,instrument.log,analysis.txt}.
# Run from the OMNeT++ MSYS2 CLANG64 shell, node on PATH.
# EXIT: 0 every per-type law holds, 1 a violation, 3 instrument/build/run failed.
NET="$(cd "$(dirname "$0")" && pwd)"
MOD=${1:?module dir}; LABEL=${2:?label}; T=${3:-360s}; CFG=${4:-Route360}; RUN=${5:-0}
PROBE=${PROBE:-type_probe_b3.mjs}
WORK_ROOT=${WORK_ROOT:-$NET/.type_b3}
export PATH="/c/Program Files/nodejs:$PATH"
source /c/Users/Komen/Desktop/omnetpp-6.3.0/setenv -q > /dev/null
INETP=/c/Users/Komen/Desktop/Proj/Simulation/inet4.5
export PATH="$INETP/src:$PATH"
W=$WORK_ROOT/$LABEL
rm -rf "$W"; mkdir -p "$W/b"
find "$NET" -maxdepth 1 -type f \( -name '*.cc' -o -name '*.h' -o -name '*.ned' -o -name '*.ini' -o -name '*.msg' \) -exec cp {} "$W/b/" \;
cp "$MOD"/EbWsn.h "$MOD"/EbWsn.cc "$MOD"/EbWsn.ned "$W/b/"
md5sum "$W/b"/EbWsn.* > "$W/module.md5"
cd "$W/b"
node "$NET/$PROBE" "$W/b" > "$W/instrument.log" 2>&1 || { echo "BROKEN: instrument failed"; tail -5 "$W/instrument.log"; exit 3; }
cat "$W/instrument.log"
(opp_makemake -f --deep -O out -KINET4_5_PROJ=$INETP -DINET_IMPORT -I. '-I$(INET4_5_PROJ)/src' '-L$(INET4_5_PROJ)/src' '-lINET$(D)' \
  && make MODE=release) > "$W/build.log" 2>&1 || { echo "BROKEN: build failed"; tail -20 "$W/build.log"; exit 3; }
echo "build: warnings=$(grep -c 'warning:' "$W/build.log") errors=$(grep -cE ': error:' "$W/build.log")"
EXE=$(ls out/clang-release/*.exe | head -1)
"./$EXE" -u Cmdenv -c "$CFG" -r "$RUN" -n ".;$(cygpath -m $INETP/src)" --sim-time-limit="$T" --result-dir="$(cygpath -m "$W/res")" > "$W/run.log" 2>&1 \
  || { echo "BROKEN: run failed"; tail -10 "$W/run.log"; exit 3; }
echo "run: $(grep -o 'event #[0-9]*' "$W/run.log" | tail -1)"
node "$NET/type_analyse.mjs" "$(ls "$W"/res/*.sca | head -1)" | tee "$W/analysis.txt"
exit ${PIPESTATUS[0]}
