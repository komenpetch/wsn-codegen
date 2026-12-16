// The generation CLI — one command for both layers.
//
// Parse a folder of Event-B .bum/.buc files, MERGE the whole refinement chain
// into one module (the most-refined machine, flattened, unless --machine names
// another), and write exactly three files. If the target machine has a network
// layer, the same run emits it inside the same module: the packet classes, the
// per-type transmit methods (sendBeaconBroadcast / sendRouteBroadcast / …), the
// flooding scheduler and the medium binding. Nothing selects that — the model
// does (see engine/netPipeline.ts).
//
//   npm run generate                              # tests/fixtures/example → out/
//   npm run generate -- <dir|project> <outDir>
//   npm run generate -- MintRoute out-m4 --machine M4
//   npm run generate -- AppLayer out-v3 --v3          # + the bundled pattern extension
//   npm run generate -- AppLayer out-v3 --v3 --routing aodv   # choose the bundled split
//   npm run generate -- AppLayer out-v4 --v4          # structure 3 + the next-hop design
//   npm run generate -- AppLayer out-dsr --v4 --routing dsr   # DSR's split and names (structure 4)
//   npm run generate -- <dir|project> <outDir> --v1     # emitted-structure version
//
// Structure 4 adds the routing decisions stored for the routing the model names
// (a sink: MintRoute; a destination set: AODV) or the one --routing asks for (the
// only way to DSR). A model naming no destination gets none, and --no-logic leaves
// only what is translated in every case.
//
// <dir|project> is a path, or one of the labels in scripts/projects.ts
// (MintRoute, RTMCS, AppLayer). Machine names are not fixed — any chain
// (pM1/uM2/pM3/uM4/M0…M6/…) works.
//
// --v1/--v2/--v3/--v4 selects the emitted structure for the report's compare
// table (1 = SensorApp shell with the transmit behind an extension point, 2 = the
// default, SensorApp behavioural parity). Structure 3 is 2's shell carrying the
// pattern extension -- PPkt and PRouteTable -- which ships INSIDE the tool, so
// it needs no second project: one project in, one module out. Structure 4 is 3
// plus the next-hop design (design/NextHop_Extension_Draft.md).
//
// Run via vite-node so TS + engine imports resolve without a build step.
import { writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { generate, generateMerged, machineNames, leafMachine, MODULE_NAME } from "../src/engine/pipeline";
import { loadProject, resolveInput } from "./projects";
import { carriesPattern, type EmitVersion } from "../src/engine/codeEmitter";
import { CLI_ROUTINGS, routingFromCli, routingProfile, checkRoutingStructure } from "../src/engine/routing";

const argv = process.argv.slice(2);
const flag = argv.find((a) => /^--v[1234]$/.test(a));
const version = (flag ? Number(flag.slice(3)) : 2) as EmitVersion;
// Drain the non-creating events to a bounded fixpoint each pass (structure 3).
//
// ON by default since 2026-09-27 (user decision). It was off so the recorded
// measurements stayed reproducible; the delivery-leak fix of the same day moved
// every one of them anyway, so both were re-baselined in one round. `--no-drain`
// turns it off, to reproduce the per-pass backlog it fixes; `--drain` is
// accepted and changes nothing.
const noDrain = argv.includes("--no-drain");
const noLogic = argv.includes("--no-logic");
const drain = !noDrain;
const mIdx = argv.indexOf("--machine");
const machine = mIdx >= 0 ? argv[mIdx + 1] : undefined;
// Which of the pattern's control splits structures 3 and 4 apply: mintroute
// (MintRoute's ROUTE/BEACON), aodv (RTMCS's RREQ/RREP/RRER) or dsr. Without it the
// tool reads the project's shape, and a project that names no sink floods. The
// input is never edited to choose (user, 2026-09-27) -- the choice is made here.
const rIdx = argv.indexOf("--routing");
const routingArg = rIdx >= 0 ? argv[rIdx + 1] : undefined;
// `dsr` (structure 4 only) is the AODV split under DSR's own context and DSR's
// baseline names (design/V4_DSR_Plan.md). The names are routing.ts's.
const parsedRouting = routingFromCli(routingArg);
if (rIdx >= 0 && parsedRouting === null) {
  const list = `${CLI_ROUTINGS.slice(0, -1).join(", ")} or ${CLI_ROUTINGS[CLI_ROUTINGS.length - 1]}`;
  console.error(`\n--routing takes ${list}, got ${routingArg ?? "nothing"}.\n`);
  process.exit(2);
}
const routing = parsedRouting ?? undefined;
// `mIdx + 1` is only a real index to skip when --machine was actually given.
// Without that guard mIdx is -1, mIdx + 1 is 0, and the FIRST positional
// argument silently disappears.
const named = new Set(["--machine", "--routing"]);
const valueAt = new Set([mIdx, rIdx].filter((i) => i >= 0).map((i) => i + 1));
// ⚠ REFUSED rather than silently ignored. Draining is wired into structure 3's
// scheduler only; accepting either flag elsewhere would report success and emit
// a module the flag never touched, which is the "flag that does nothing"
// failure this project has paid for before.
const drainFlag = argv.find((a) => a === "--drain" || a === "--no-drain");
// Same reason: a routing chooses the pattern's split, which only structures 3
// and 4 carry, and its profile may narrow that (dsr: structure 4 only). The
// rule is the profile's (routing.ts); the advice names what it allows.
if (routing) {
  try {
    checkRoutingStructure(routing, version);
  } catch (e) {
    const allowed = routingProfile(routing).structures.map((v) => `--v${v}`).join(" or ");
    console.error(`\n${(e as Error).message} Re-run with ${allowed}, or drop --routing.\n`);
    process.exit(2);
  }
}
if (drainFlag && !carriesPattern(version)) {
  console.error(`\n${drainFlag} applies to structures 3 and 4 (--v3, --v4); it is not wired `
    + `into the other structures. Re-run with --v3 or --v4, or drop ${drainFlag}.\n`);
  process.exit(2);
}
// The stored protocol logic is written for structure 4's module only.
const logic = version === 4 && !noLogic;
if (noLogic && version !== 4) {
  console.error("\n--no-logic applies to structure 4 (--v4); the other structures carry no protocol logic.\n");
  process.exit(2);
}
// ⚠ Both drain flags have to be excluded here too, or one is taken as the
// INPUT directory: the filter drops only the version flags and the named pairs,
// so an unlisted flag silently becomes positional[0].
const positional = argv.filter((a, i) =>
  !/^--v[12345]$/.test(a) && a !== "--drain" && a !== "--no-drain" && a !== "--no-logic"
  && !named.has(a) && !valueAt.has(i));

const input = positional[0] ?? "tests/fixtures/example";
const outDir = positional[1] ?? "out";


// A model the engine refuses is a normal outcome, not a crash: an incomplete refinement
// chain, a refinement cycle, an empty folder. The engine states the problem in the
// message, so print that and stop. Letting it escape buried it under twenty lines of
// vite-node stack frames, which is how the useful sentence gets missed.
function refuse(e: unknown): never {
  console.error(`\nCannot generate from ${input}\n  ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
}

// `input` is reported as whichever the user typed, so the message names what
// they asked for; resolveInput turns it into a directory and checks it exists.
let files;
try { files = loadProject(resolveInput(input)); } catch (e) { refuse(e); }

mkdirSync(outDir, { recursive: true });
let tree;
try {
  // ⚠ No packet-source flag any more. Structure 3 carries the pattern
  // extension -- PPkt and PRouteTable -- and that extension ships INSIDE the
  // tool (src/assets/pattern-extension), the way the rule catalog does. It used
  // to be `--ppkt-from <project>`, which made the pattern an INPUT the user had
  // to supply: two projects in, and a generator that knew nothing about the
  // pattern it is meant to embody.
  tree = machine
    ? generate(files, machine, MODULE_NAME, version, undefined, drain, routing, logic)
    : generateMerged(files, undefined, version, undefined, drain, routing, logic);
} catch (e) { refuse(e); }
for (const f of tree) writeFileSync(resolve(outDir, f.path), f.content, "utf8");

// Structure 1 #includes the shared fixtures, so stage them next to the
// generated code for the compile gate. Structures 2 and 3 inline that content
// into their own header — staging nothing is what makes their output exactly
// the three contracted files.
//
// ⚠ This read `version < 4` and survived the 2026-09-13 renumber unnoticed,
// because with `EmitVersion = 1 | 2 | 3` it is true of EVERY structure: the CLI
// was staging fixture headers beside self-contained output and reporting
// "+ shared headers" for all three. Harmless to the compile gate and a direct
// contradiction of the three-file contract the output claims to satisfy.
if (version < 2) {
  copyFileSync("src/assets/eb_helpers.h", resolve(outDir, "eb_helpers.h"));
  copyFileSync("src/assets/eb_context.h", resolve(outDir, "eb_context.h"));
}

// Whether the network layer is in there is a FACT ABOUT THE OUTPUT, so it is
// read back off the emitted text rather than predicted from a flag. A run that
// silently emitted an app-layer module for a network-layer model would
// otherwise look identical to one that worked.
const all = tree.map((f) => f.content).join("\n");
const hasNet = all.includes(": public NetworkProtocolBase");
const hasPPkt = all.includes("class PPkt : public inet::FieldsChunk");
const untranslated = (all.match(/UNTRANSLATED/g) ?? []).length;

console.log(`Machines (${input}): ${machineNames(files).join(", ")} → ${machine ?? `merged into ${leafMachine(files)}`}`);
console.log(
  `Generated ${tree.length} files (structure v${version}, ` +
    `${hasNet ? "app + network layer" : hasPPkt ? "app layer + PPkt" : "app layer only — this model has no medium"})` +
    (version < 2 ? " + shared headers" : " — self-contained, no shared headers") +
    ` → ${outDir}/  (${untranslated} untranslated)`,
);
