// Mechanical guard against the bug fixed in this file's sibling change: a
// rule whose `evidence` array names events that do not actually exercise it.
// packetRules.test.ts pins BEHAVIOUR against a two-field hand-written fixture;
// this file pins TRUTH against the real corpora -- every citation in
// PACKET_EVIDENCE must contain a clause its rule's own `match()` accepts. A
// citation that is wrong, or names an event, project or field that does not
// exist, fails here by construction.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseModel } from "../src/engine/parser";
import { flatten } from "../src/engine/flattener";
import { resolveEncodings } from "../src/engine/encodingResolver";
import { splitConjuncts } from "../src/engine/ruleEngine";
import type { EncodedMachine } from "../src/engine/types";
import { packetTypeLattice } from "../src/engine/packetTypes";
import { packetModel, type PacketField } from "../src/engine/packetModel";
import { PACKET_EVIDENCE, type PacketRuleKind } from "../src/engine/packetEvidence";
import { translateClause } from "../src/engine/ruleEngine";
import { OVERRIDE_OR_UNION_GLYPHS } from "../src/engine/text";
import { mediumRules } from "../src/engine/mediumRules";
import { patternExtensionFor } from "../src/engine/patternExtension";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// A citation may name any of these corpora, whichever model the rules are later
// generated from.
const PROJECT_DIRS: Record<string, [string, string]> = {
  MintRoute: ["EventB_model/WSN_MintRoute_3_2_5_9/MintRoute_3_2_5_9_complete_amiCheck", "M5"],
  RTMCS: ["EventB_model/RTMCS_7_4_proof", "M6"],
  // ⚠ AN EVIDENCE CORPUS, NOT AN AUDITED PROJECT -- see AUDITED below. The
  // CommPattern chain the tool is built around, and the only corpus that
  // spells a packet-field read as a relational image (`des = ran({pkt} ◁
  // finalDestAddr)`); the two case studies spell the same read
  // `des = finalDestAddr(pkt)`. Without it PKT-IMG could cite no real clause,
  // and this catalog does not carry rules on fabricated evidence.
  AppLayer: ["Update_wsn/C0_project", "pM3"],
};

function loadFiles(rel: string) {
  const dir = resolve(ROOT, rel);
  return readdirSync(dir).filter((f) => /\.(bum|buc)$/.test(f))
    .map((f) => ({ name: f, xml: readFileSync(resolve(dir, f), "utf8") }));
}
const loadRaw = (rel: string) => parseModel(loadFiles(rel));

const MACHINES: Record<string, EncodedMachine> = {};
for (const [proj, [rel, leaf]] of Object.entries(PROJECT_DIRS))
  MACHINES[proj] = resolveEncodings(flatten(loadRaw(rel), leaf));

// ⚠ THE TOOL'S OWN BUNDLE, AS A CORPUS (decision O2, user 2026-10-09): the shipped
// structure-4 machines, instantiated on the AppLayer chain exactly as the pipeline
// instantiates them, so `Bundle.<event>` resolves against uM6's flattened events.
// It exists for the fields neither case study has by name (`pktNextHop`).
const BUNDLE = patternExtensionFor(loadFiles(PROJECT_DIRS.AppLayer[0]), PROJECT_DIRS.AppLayer[1],
  undefined, true);
const BUNDLE_RAW = parseModel(BUNDLE.files);
MACHINES.Bundle = resolveEncodings(flatten(BUNDLE_RAW, BUNDLE.machine));

// Every guard and action of one named event, split into top-level conjuncts
// -- exactly the granularity the real rule engine matches at (ruleEngine's
// own translateEvent runs splitConjuncts before trying each rule). Returns
// undefined (not an empty array) when "Project" or "eventLabel" itself is not
// recognised, so the caller can report THAT distinctly from "recognised
// event, but no clause of it matches" -- both are evidence bugs, but a typo'd
// event name and a wrong-but-real one are different mistakes to report.
function clausesOf(evidenceRef: string): string[] | undefined {
  const [proj, label] = evidenceRef.split(".");
  const machine = MACHINES[proj];
  const event = machine?.events.find((e) => e.label === label);
  if (!event) return undefined;
  return [...event.guards.flatMap(splitConjuncts), ...event.actions.flatMap(splitConjuncts)]
    .map((c) => c.trim());
}

// Every citation is checked: "Project.event:field" must be a clause of that event
// which has the kind's shape on that field, and which the catalogue writes onto
// the chunk -- not into a map of the field's name.
const SHAPE: Record<PacketRuleKind, (F: string) => string> = {
  GET: (F) => `^\\w+\\s*(=|≠)\\s*${F}\\(\\s*\\w+\\s*\\)$`,
  IMG: (F) => `^\\w+\\s*=\\s*ran\\(\\s*\\{\\s*\\w+\\s*\\}\\s*◁\\s*${F}\\s*\\)$`,
  SET: (F) => `^${F}\\s*≔\\s*${F}\\s*(?:[${OVERRIDE_OR_UNION_GLYPHS}]\\s*)?\\{\\s*\\w+\\s*↦\\s*\\w+\\s*\\}$`,
  SET_KEY: (F) => `^${F}\\s*\\(\\s*\\w+\\s*\\)\\s*≔\\s*\\w+$`,
  DOM: (F) => `^\\w+\\s*∈\\s*dom\\(\\s*${F}\\s*\\)$`,
  DOM_NOT: (F) => `^\\w+\\s*∉\\s*dom\\(\\s*${F}\\s*\\)$`,
  DEL: (F) => `^${F}\\s*≔\\s*\\{\\s*\\w+\\s*\\}\\s*⩤\\s*${F}$`,
  DEL_MAPLET: (F) => `^${F}\\s*≔\\s*${F}\\s*∖\\s*\\{\\s*\\w+\\s*↦\\s*\\w+\\s*\\}$`,
  MEM: (F) => `^\\w+\\s*↦\\s*\\w+\\s*(∈|∉)\\s*${F}$`,
  ARITH: (F) => `^\\w+\\s*=\\s*${F}\\(\\s*\\w+\\s*\\)\\s*(\\+|−|-)\\s*\\d+$`,
};

const RAW: Record<string, ReturnType<typeof parseModel>> = { Bundle: BUNDLE_RAW };
for (const [proj, [rel]] of Object.entries(PROJECT_DIRS)) RAW[proj] = loadRaw(rel);
const FIELDS: Record<string, PacketField[]> = {};
for (const proj of Object.keys(RAW))
  FIELDS[proj] = packetModel(RAW[proj], MACHINES[proj], packetTypeLattice(RAW[proj].contexts)!).fields;

function problemWith(kind: PacketRuleKind, citation: string): string | null {
  const [ref, name] = citation.split(":");
  const clauses = clausesOf(ref);
  if (clauses === undefined) return `${kind}: ${citation} does not name a real Project.eventLabel`;
  const project = ref.split(".")[0];
  const field = FIELDS[project].find((f) => f.ebName === name);
  if (!field) return `${kind}: ${citation} names a field that project's packet does not have`;
  const on = (carried: PacketField[]) => ({
    ...MACHINES[project],
    storage: { checked: true, carriers: new Set<string>(), fields: carried, tags: [], pairKeyed: [] },
  });
  const shape = new RegExp(SHAPE[kind](name));
  return clauses.some((c) => {
    if (!shape.test(c)) return false;
    const cpp = translateClause(c, on([field]));
    return cpp !== null && cpp !== translateClause(c, on([]));
  }) ? null : `${kind}: ${citation} has no clause of that shape written onto the chunk`;
}

describe("packetRules evidence is real, not just non-empty", () => {
  it.each(Object.keys(PACKET_EVIDENCE) as PacketRuleKind[])(
    "every clause cited for %s is matched by that rule", (kind) => {
      expect(PACKET_EVIDENCE[kind].length).toBeGreaterThan(0);
      const failures = PACKET_EVIDENCE[kind].map((c) => problemWith(kind, c)).filter(Boolean);
      expect(failures, `\n${failures.join("\n")}`).toEqual([]);
    });
});

// mediumRules keep the one-real-clause-per-rule audit.
describe("mediumRules evidence is real", () => {
  it("every rule matches a clause of an event it cites", () => {
    const failures: string[] = [];
    for (const rule of mediumRules())
      if (!rule.evidence.some((e) => (clausesOf(e) ?? []).some((c) => rule.match(c))))
        failures.push(`${rule.id}: [${rule.evidence.join(", ")}] has no clause it accepts`);
    expect(failures, `\n${failures.join("\n")}`).toEqual([]);
  });
});
