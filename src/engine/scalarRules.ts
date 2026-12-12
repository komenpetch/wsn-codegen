import type { RuleMatch } from "./rules";
import type { NetRule } from "./compose";

// Scalar rules the flood path needs: arithmetic over a function application,
// and disequality.
//
// Both were named in the 2026-09-06 gap baseline (groups G10 and G11) and left
// unimplemented -- G11 because the app-layer catalog has `a = b` (EQ) and
// `S ≠ ∅` (SET4) but never grew the `a ≠ b` dual, G10 because no interface
// machine in the induction corpus computes anything, so no arithmetic shape was
// ever there to induce from.
//
// They are added here because MintRoute's flooding events cannot fire without
// them: every packet-creating and packet-transmitting event binds a sequence
// number with `sno = floodSeqNo(s) + 1` and a hop count with `nbh = −1`, and
// every control-packet event discriminates with `type(pkt) ≠ DATA`.
//
// Note Rodin writes minus as U+2212 (−), not ASCII hyphen.

const re = (p: RegExp) => (expr: string): RuleMatch | null => {
  const g = p.exec(expr.trim());
  return g ? { captures: g.groups ?? {} } : null;
};
// A signed integer literal, Rodin-spelled. Returned in C++ form.
const NUM = "(?:−|-)?\\d+";
const num = (s: string) => s.replace(/−/g, "-");

export function scalarRules(): NetRule[] {
  return [
    // `y = <literal>` -- e.g. `nbh = −1`, the "no hop count yet" sentinel every
    // creating event binds. The app-layer EQ rule cannot match it: its right
    // side is `\w+`, and a signed literal is not.
    {
      id: "ARITH-LIT", tier: 1,
      evidence: ["MintRoute.create_bconPkt", "MintRoute.create_routePkt"],
      match: re(new RegExp(`^(?<y>\\w+)\\s*=\\s*(?<n>${NUM})$`)),
      emit: (m) => `${m.captures.y} == ${num(m.captures.n)}`,
    },
    // `f(x) <cmp> n`
    {
      id: "ARITH-FN-CMP", tier: 1,
      evidence: ["MintRoute.start_tx_bconPkt"],
      match: re(new RegExp(
        `^(?<f>\\w+)\\(\\s*(?<x>\\w+)\\s*\\)\\s*(?<op>≥|≤|>|<)\\s*(?<n>${NUM})$`)),
      emit: (m) => {
        const { f, x, op, n } = m.captures;
        const cpp = op === "≥" ? ">=" : op === "≤" ? "<=" : op;
        return `(${f}.count(${x}) > 0 && ${f}.at(${x}) ${cpp} ${num(n)})`;
      },
    },
  ];
}
