// One catalogue translates the four cases: the application layer uses only the
// catalogue already, and this checks the three network modules. A clause claimed
// by a network rule fails here -- the fix is in the storage or in the catalogue.
import { describe, it, expect } from "vitest";
import { loadProject } from "../scripts/projects";
import { parseModel } from "../src/engine/parser";
import { flatten } from "../src/engine/flattener";
import { resolveEncodings } from "../src/engine/encodingResolver";
import { patternExtensionFor } from "../src/engine/patternExtension";
import { networkTranslationFor, withRules } from "../src/engine/netPipeline";
import { translateEvent, splitConjuncts } from "../src/engine/ruleEngine";
import { RULES } from "../src/engine/rules";
import { storeFor } from "../src/engine/storage";
import { INITIALISATION } from "../src/engine/types";

it("adds exactly four matchers to the catalogue's twenty-seven", () => {
  expect(RULES).toHaveLength(31);
  expect(RULES.map((r) => r.id)).toEqual(expect.arrayContaining(["VAL-OFFSET", "VAL-BUMP", "NEQ", "DOMSUB"]));
});

describe.each(["flooding", "aodv", "dsr"] as const)("%s", (routing) => {
  it("translates every clause with a catalogue rule", () => {
    const ext = patternExtensionFor(loadProject("AppLayer"), "pM3", routing, true);
    const raw = parseModel(ext.files);
    const model = resolveEncodings(flatten(raw, ext.machine));
    const net = networkTranslationFor(raw, model)!;
    const core = new Set(RULES.map((r) => r.id));
    const enc = (id: string) => model.encodings.get(id);
    const outside: string[] = [];
    let checked = 0;
    withRules(net.rules, () => {
      for (const ev of model.events) {
        if (ev.label === INITIALISATION) continue;
        for (const [side, list] of [["g", ev.guards], ["a", ev.actions]] as const)
          for (const clause of list.flatMap(splitConjuncts).map((c) => c.trim())) {
            const t = translateEvent({ ...ev, guards: side === "g" ? [clause] : [],
              actions: side === "a" ? [clause] : [] }, model);
            const missed = [...t.untranslatedGuards, ...t.untranslatedActions];
            if (t.guards.length + t.actions.length + missed.length === 0) continue;  // a typing guard
            checked++;
            const rule = RULES.find((r) => r.match(clause));
            if (missed.length > 0 || !rule || !core.has(rule.id)
                || !rule.emit(rule.match(clause)!, enc, storeFor(model)) && !t.guards.concat(t.actions).length)
              outside.push(`${ev.label}: ${clause}  [${rule?.id ?? "no rule"}]`);
          }
      }
    });
    expect(checked).toBeGreaterThan(200);
    expect(outside).toEqual([]);
  });
});
