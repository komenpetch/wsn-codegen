import type { GeneratedTree } from "./types";
import { implOf } from "./emitted";

// `if (f()) _any = true;` -> `_any |= f();`  (structure 4).
//
// The delivery fixpoint (`runDeliveryEvents`) tries every event once per round and
// records whether ANY fired. Each line is `if (try_x()) _any = true;`. That is an
// accumulation, not a decision: for a bool, `if (c) a = true;` and `a |= c;` leave
// `a` the same, and `c` is evaluated exactly once either way and in the same order
// (`|=` does not short-circuit, so no try_ is skipped). Nothing is dropped; the
// event order, the fixpoint test `if (!_any) break;` and every call stay.
//
// ⚠ This is the one change here that depends on the complexity metric's convention:
// McCabe counts `if`, `&&`, `||` and `?:` but not a bitwise `|=`. It is applied
// because it states what the code does (an OR over the round), and it is reported
// apart from the other simplifications for that reason.
//
// The inline drain is a lambda spanning several lines:
//     if ([&]() -> bool {   ...   }()) _any = true;
// and keeps its shape; only the two ends change. The pass refuses if the opening
// and closing ends do not pair up, rather than leave a half-rewritten statement.

const SINGLE = /^(\s*)if \((\w+\(\))\) _any = true;$/;
const LAMBDA_OPEN = /^(\s*)if \(\[&\]\(\) -> bool \{$/;
const LAMBDA_CLOSE = /^(\s*)\}\(\)\) _any = true;$/;

export function accumulateAnyText(cc: string): { text: string; rewritten: number } {
  const lines = cc.split("\n");
  let rewritten = 0, open = 0;
  const out = lines.map((l) => {
    const s = SINGLE.exec(l);
    if (s) { rewritten++; return `${s[1]}_any |= ${s[2]};`; }
    const o = LAMBDA_OPEN.exec(l);
    if (o) { open++; return `${o[1]}_any |= [&]() -> bool {`; }
    const c = LAMBDA_CLOSE.exec(l);
    if (c) { open--; rewritten++; return `${c[1]}}();`; }
    return l;
  });
  if (open !== 0) throw new Error("accumulateAny: a `if ([&]() -> bool {` has no matching `}()) _any = true;` (or the reverse); the drain's shape changed.");
  return { text: out.join("\n"), rewritten };
}

export function accumulateAny(tree: GeneratedTree): GeneratedTree {
  const file = implOf(tree);
  if (!file) throw new Error("accumulateAny: the .cc is not in the generated tree.");
  const { text } = accumulateAnyText(file.content);
  return tree.map((f) => (f === file ? { ...f, content: text } : f));
}
