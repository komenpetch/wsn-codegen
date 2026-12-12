import { RULES } from "./rules";
import type { Rule } from "./rules";

/** A rule of the network layer: a catalogue rule plus the events that show its shape. */
export interface NetRule extends Rule { tier: 1 | 2 | 3; evidence: string[]; supersedes?: string; }

// The engine takes the FIRST matching rule, so order is behaviour. This
// function enforces exactly two things, both by throwing:
//   1. every net rule carries non-empty `evidence` (the events that exercise
//      it -- the rule sets cite real events);
//   2. a rule that DOES declare `supersedes` names an id that actually exists
//      in the app-layer `RULES` catalog -- that rule then replaces the named
//      rule IN PLACE (same position in the list), the "explicit replacement"
//      form (no rule uses it today).
//
// It does NOT detect undeclared shadowing. A rule that omits `supersedes`
// ("fresh") is simply prepended in front of the WHOLE app-layer catalog with
// no check of what it overlaps -- so it wins (first match) against ANY
// app-layer rule whose pattern happens to match the same clause, declared or
// not. That is not a gap to close here: several network rules rely on it to
// intercept a clause the catalogue would otherwise mistranslate or cannot
// refuse. A real cross-check (walking both rule sets' match() patterns for
// overlap) is future work.
export function composeRules(net: NetRule[]): Rule[] {
  for (const r of net) {
    if (r.evidence.length === 0)
      throw new Error(`Rule ${r.id} has no evidence. Every rule names the events that exercise it.`);
    if (r.supersedes && !RULES.some((b) => b.id === r.supersedes))
      throw new Error(`Rule ${r.id} claims to supersede '${r.supersedes}', which is not in the app-layer catalog.`);
  }
  const replacing = new Map(net.filter((r) => r.supersedes).map((r) => [r.supersedes!, r]));
  const fresh = net.filter((r) => !r.supersedes);
  const base = RULES.map((b) => replacing.get(b.id) ?? b);
  return [...fresh, ...base];
}
