import type { RuleMatch } from "./rules";
import type { NetRule } from "./compose";

// Rules the medium path needs, and nothing else needed.
//
// Every clause below blocks an event on the RECEIVING side of a transmission.
// They were invisible while nothing was ever received: a guard that reads a map
// only the creating node ever wrote looks fine until a packet arrives from
// somewhere else, and then it is simply never satisfiable. That is the same
// silent-failure shape as the `∈`/`∉` conflation, and it is why the three
// receive events stayed dead after the identity bindings landed.

const re = (p: RegExp) => (expr: string): RuleMatch | null => {
  const g = p.exec(expr.trim());
  return g ? { captures: g.groups ?? {} } : null;
};

export function mediumRules(): NetRule[] {
  const out: NetRule[] = [];

  // ── `ran({p} ◁ V) ∈ (ℙ(C) ∪ {{K}})` ────────────────────────────────────
  //
  // send_up's well-typedness guard on the set of receivers: the delivery set
  // is either real recipients or the single failure marker, never a mix. It
  // reads as noise next to the guard below it that actually computes `nbrs`,
  // but it is the one that says a half-failed transmission is not a state the
  // model admits, and dropping it silently would drop that.
  //
  // `⊆ C` is not tested elementwise: C is a carrier set, and in a per-node
  // module the carrier holds this node only (see nodeIdentity.ts), so an
  // elementwise test against it would be false for every real receiver. What
  // the clause constrains that is checkable here is the non-mixing, so that is
  // what is emitted -- and nothing more.
  out.push({
    id: "IMG-NO-MIX", tier: 1,
    evidence: ["MintRoute.send_up"],
    match: re(/^ran\s*\(\s*\{\s*(?<p>\w+)\s*\}\s*◁\s*(?<V>\w+)\s*\)\s*∈\s*\(\s*ℙ\(\s*\w+\s*\)\s*∪\s*\{\s*\{\s*(?<K>\w+)\s*\}\s*\}\s*\)$/),
    emit: (m, enc) => {
      const { p, V, K } = m.captures;
      if (enc(V) !== "map-of-sets") return "";
      return `(${V}.count(${p}) == 0 || ${V}.at(${p}).count(${K}) == 0` +
        ` || ${V}.at(${p}).size() == 1)`;
    },
  });

  return out;
}
