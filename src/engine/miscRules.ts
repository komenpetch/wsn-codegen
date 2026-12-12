// Non-packet compile-blockers found by task 7's compile gate (task-7-report.md)
// that are not about how a variable is stored (storage.ts).
import type { RuleMatch } from "./rules";
import type { NetRule } from "./compose";

const re = (p: RegExp) => (expr: string): RuleMatch | null => {
  const g = p.exec(expr.trim());
  return g ? { captures: g.groups ?? {} } : null;
};

// MintRoute M3 declares `neighbourTbl ∈ ND ↔ ND` (resolved "map-of-sets": it
// is genuinely per-key-accessed elsewhere, e.g. `ran({nd} ◁ neighbourTbl)`)
// and `estNbrs ⊆ neighbourTbl` (resolved "pair-set" once aliasEncoding.ts
// dereferences that subset-of-a-relation invariant -- estNbrs itself is
// never per-key-accessed, only ever touched via maplet membership: `nd ↦ nb
// ∈/∉ estNbrs`, `estNbrs ∪ {nd ↦ nb}`). Both resolutions are individually
// correct for how EACH variable is used elsewhere -- but update_est /
// update_est_nothing / bcastRou_due (which extends reset_estTimer) also
// compare the two directly for equality (`estNbrs = neighbourTbl` / `≠`),
// and the generic app-layer "EQ" rule (rules.ts, off-limits) emits a bare
// `estNbrs == neighbourTbl` with no awareness that a `std::set<pair<int,
// int>>` and a `std::map<int, std::set<int>>` cannot compare (task-7
// finding). There is no single C++ container shape that is simultaneously
// right for both variables' OTHER usages, so translating this equality
// correctly would need conversion code neither this catalog nor the
// app-layer's generates -- refuse it explicitly (match but emit "",
// intercepting ahead of the generic rule) rather than let EQ produce
// something that does not compile.
export function miscRules(): NetRule[] {
  return [
    {
      id: "MISC-ESTNBRS-NEIGHBOURTBL-EQ",
      tier: 1,
      evidence: ["MintRoute.update_est", "MintRoute.update_est_nothing", "MintRoute.bcastRou_due"],
      match: re(/^estNbrs\s*(?:=|≠)\s*neighbourTbl$/),
      emit: () => "",
    },
  ];
}
