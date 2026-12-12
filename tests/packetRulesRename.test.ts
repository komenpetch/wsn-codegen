// The packet-field rules must not depend on what the model calls a field.
// The tool's own instantiated bundle is translated twice with the network rules:
// as it is, and with every packet field renamed. The two runs must emit the same
// C++ (names aside) and leave the same clauses untranslated. Counting clauses is
// not enough: a field no rule knows still "translates" through the plain catalog,
// into a machine map nothing reads.
import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { parseModel } from "../src/engine/parser";
import { flatten } from "../src/engine/flattener";
import { resolveEncodings } from "../src/engine/encodingResolver";
import { patternExtensionFor } from "../src/engine/patternExtension";
import { translateEvent } from "../src/engine/ruleEngine";
import { networkTranslationFor, withRules } from "../src/engine/netPipeline";
import { getterOf, setterOf } from "../src/engine/packetModel";

function translate(files: { name: string; xml: string }[], machine: string) {
  const raw = parseModel(files);
  const model = resolveEncodings(flatten(raw, machine));
  const net = networkTranslationFor(raw, model)!;
  const missed: string[] = [];
  const cpp: string[] = [];
  withRules(net.rules, () => {
    for (const ev of model.events) {
      const t = translateEvent(ev, model);
      cpp.push(...t.guards, ...t.actions);
      missed.push(...t.untranslatedGuards, ...t.untranslatedActions);
    }
  });
  return { cpp, missed: missed.sort(), fields: net.pm.fields };
}

describe.each(["flooding", "aodv"] as const)("renaming every packet field (%s)", (routing) => {
  it("leaves the same clauses translated", () => {
    const ext = patternExtensionFor(loadProject("AppLayer"), "pM3", routing, true);
    const before = translate(ext.files, ext.machine);
    expect(before.fields.length).toBeGreaterThan(3);
    const rename = new RegExp(`\\b(${before.fields.map((f) => f.ebName).join("|")})\\b`, "g");
    const after = translate(ext.files.map((f) => ({ name: f.name, xml: f.xml.replace(rename, "$1Zz") })),
      ext.machine);
    expect(after.fields.map((f) => f.ebName).sort()).toEqual(before.fields.map((f) => `${f.ebName}Zz`).sort());
    // The one difference a rename may make: the accessor and map names.
    const restore = (s: string) => before.fields.reduce((out, f) => out
      .replaceAll(getterOf({ ...f, name: `${f.ebName}Zz` }), getterOf(f))
      .replaceAll(setterOf({ ...f, name: `${f.ebName}Zz` }), setterOf(f))
      .replace(new RegExp(`${f.ebName}Zz(?![A-Za-z0-9])`, "g"), f.ebName), s);
    expect(after.cpp.map(restore)).toEqual(before.cpp);
    expect(after.missed.map(restore)).toEqual(before.missed);
  });
});
