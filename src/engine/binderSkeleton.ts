import type { GeneratedTree } from "./types";
import { headerOf, implOf, mustReplace } from "./emitted";

// The scheduler's binders written on one skeleton (structure 4, Phase 6 stage 3: B3).
//
// Every `try_<event>()` the scheduler emits has the same shape: walk the relation the event's parameters
// are bound from, take each candidate through the tests that can reject it, and at the first candidate for
// which the event method returns true count it and stop:
//
//     for (auto& _pr_x_pkt : sentDown) {
//     Node x = _pr_x_pkt.first;  PktId pkt = _pr_x_pkt.second;
//     if (pktStore.count(pkt) == 0) { continue; }
//     int fwdr = pktOf(pkt)->getFwdrAddr();
//     if (sendDown(x, pkt, fwdr, data)) { firedCount["send_down"]++; return true; }
//     }
//     return false;
//
// The loop, the early exit and the counter are the same in every binder; what differs is the relation, the
// tests and the event call. This pass writes the sameness once, as three iteration helpers (a pair set, a
// registry keyed by packet, a map of sets) and `fired`, and each binder keeps only what is its own:
//
//     return forEachPair(sentDown, [&](Node x, PktId pkt) {
//         if (pktStore.count(pkt) == 0) { return false; }
//         int fwdr = pktOf(pkt)->getFwdrAddr();
//         return fired("send_down", sendDown(x, pkt, fwdr, data));
//     });
//
// WHY THE MEANING IS UNCHANGED
//  - the candidates are visited in the same order (the same container, front to back);
//  - the tests and reads are the same statements in the same order; `continue` (reject this candidate) is
//    `return false;` (this candidate does not fire) in the lambda, nothing else;
//  - the helper stops at the first true and returns true at once, as the loop did, so a container the event
//    erased from is never walked again; and it returns false if none fired;
//  - `fired(label, ok)` adds one to the event's counter exactly when the event method returned true, and
//    returns what it was given. The label is the Event-B label, as before.
// So the method returns true exactly when the loop would have, calls the event method on exactly the same
// candidates with the same arguments, and the counters read the same.
//
// WHAT IS LEFT ALONE. A binder is converted only if every statement at the converted levels is a
// declaration with an initialiser or a `continue` filter, and the fire line is the last statement. Anything
// else is left exactly as emitted. That includes every binder that mints a packet: its rollback
// (`pktStore.erase(p)` on the candidate it rejects) is neither a declaration nor a filter, and the fire line is
// not its last statement, so it is refused by those two conditions and needs no rule of its own. An inner loop of a kind not listed stays a plain loop inside the lambda.
//
// Event-B traceability is the binder's own name `try_<label>` and the label string given to `fired`, which
// are unchanged.
//
// Structure 4 only (O1): structure 3 and the network-layer modules keep their text.

export interface BinderSkeletonResult { tree: GeneratedTree; converted: string[] }

const HELPERS = {
  forEachPair: [
    "// The first pair of a pair set for which `f(first, second)` is true. A binder's loop, written once.",
    "template<class S, class F> bool forEachPair(const S& s, F f) {",
    "  for (const auto& e : s)",
    "    if (f(e.first, e.second)) return true;",
    "  return false;",
    "}",
  ],
  forEachKey: [
    "// The first key of a map for which `f(key)` is true.",
    "template<class S, class F> bool forEachKey(const S& s, F f) {",
    "  for (const auto& e : s)",
    "    if (f(e.first)) return true;",
    "  return false;",
    "}",
  ],
  forEachMember: [
    "// The first (key, member) of a map of sets for which `f(key, member)` is true.",
    "template<class M, class F> bool forEachMember(const M& m, F f) {",
    "  for (const auto& e : m)",
    "    for (const auto& v : e.second)",
    "      if (f(e.first, v)) return true;",
    "  return false;",
    "}",
  ],
} as const;
export const FIRED_MEMBER = "    // Counts an event that fired (the scheduler's evidence that the model ran) and passes the result on.\n"
  + "    bool fired(const char *label, bool ok) { if (ok) firedCount[label]++; return ok; }";
export const HELPER_NAMES = Object.keys(HELPERS) as (keyof typeof HELPERS)[];
export const helperText = (name: keyof typeof HELPERS): string => HELPERS[name].join("\n");

// ── the shapes the scheduler emits ──────────────────────────────────────────────────────────────────
const PAIR = /^\s*for \(auto& _pr_(\w+)_(\w+) : (\w+)\) \{$/;
const KEY = /^\s*for \(auto& _e_(\w+) : (\w+)\) \{$/;
const MAPSET = /^\s*for \(auto& _ms_(\w+)_(\w+) : (\w+)\) \{$/;
const ANY_LOOP = /^\s*for \(/;
const FIRE = /^\s*if \((\w+)\(([^)]*)\)\) \{ firedCount\["(\w+)"\]\+\+; return true; \}$/;
const FILTER_BRACE = /^\s*if \((.*)\) \{ continue; \}$/;
const FILTER_BARE = /^\s*if \((.*)\) continue;$/;
const DECL = /^\s*(?!if\b|for\b|return\b|else\b|while\b)[\w:<>,*&]+(?: [\w:<>,*&]+)* \w+ = [^;]*;$/;
const CLOSER = /^\s*\}$/;
const RETURN_FALSE = /^\s*return false;$/;

interface Level { helper: keyof typeof HELPERS; container: string; params: string; statements: string[]; loops: number }

/**
 * `lines` are a binder's lines between its opening and closing braces (the scheduler's own, with their
 * own indentation); `indent` is the indentation the result is written at. Null when the shape is not one
 * this pass converts.
 */
export function convertBinder(lines: string[], indent: string): { lines: string[]; helpers: Set<keyof typeof HELPERS> } | null {
  if (lines.length < 3 || !RETURN_FALSE.test(lines[lines.length - 1])) return null;
  let end = lines.length - 1;
  let closers = 0;
  while (end > 0 && CLOSER.test(lines[end - 1])) { end--; closers++; }
  const head = lines.slice(0, end);

  const levels: Level[] = [];
  let i = 0;
  let raw: string[] = [];
  while (i < head.length) {
    const l = head[i];
    let m: RegExpExecArray | null;
    if ((m = PAIR.exec(l))) {
      const [, a, b, container] = m;
      const first = new RegExp(`^\\s*([\\w:<>]+) ${a} = _pr_${a}_${b}\\.first;$`).exec(head[i + 1] ?? "");
      const second = new RegExp(`^\\s*([\\w:<>]+) ${b} = _pr_${a}_${b}\\.second;$`).exec(head[i + 2] ?? "");
      if (!first || !second) return null;
      levels.push({ helper: "forEachPair", container, params: `${first[1]} ${a}, ${second[1]} ${b}`, statements: [], loops: 1 });
      i += 3;
    } else if ((m = KEY.exec(l))) {
      const [, p, container] = m;
      const key = new RegExp(`^\\s*([\\w:<>]+) ${p} = _e_${p}\\.first;$`).exec(head[i + 1] ?? "");
      if (!key) return null;
      levels.push({ helper: "forEachKey", container, params: `${key[1]} ${p}`, statements: [], loops: 1 });
      i += 2;
    } else if ((m = MAPSET.exec(l))) {
      const [, p, n, container] = m;
      const key = new RegExp(`^\\s*([\\w:<>]+) ${p} = _ms_${p}_${n}\\.first;$`).exec(head[i + 1] ?? "");
      const inner = new RegExp(`^\\s*for \\(([\\w:<>]+) ${n} : _ms_${p}_${n}\\.second\\) \\{$`).exec(head[i + 2] ?? "");
      if (!key || !inner) return null;
      levels.push({ helper: "forEachMember", container, params: `${key[1]} ${p}, ${inner[1]} ${n}`, statements: [], loops: 2 });
      i += 3;
    } else if (ANY_LOOP.test(l)) {
      if (levels.length === 0) return null;
      raw = head.slice(i);                                    // an inner loop of another kind stays as emitted
      break;
    } else {
      if (levels.length === 0) return null;                   // a statement before any loop
      levels[levels.length - 1].statements.push(l);
      i++;
    }
  }
  if (levels.length === 0) return null;
  const rawLoops = raw.filter((l) => ANY_LOOP.test(l)).length;
  if (closers !== levels.reduce((n, lv) => n + lv.loops, 0) + rawLoops) return null;

  // The fire line ends the innermost converted level, unless an inner loop of another kind holds it.
  let fire: RegExpExecArray | null = null;
  if (raw.length === 0) {
    fire = FIRE.exec(head[head.length - 1]);
    if (!fire) return null;
    levels[levels.length - 1].statements.pop();
  }
  // Every other statement at a converted level is a declaration or a filter that rejects the candidate.
  const filterOf = (s: string) => FILTER_BRACE.exec(s) ?? FILTER_BARE.exec(s);
  for (const lv of levels) for (const s of lv.statements) if (!filterOf(s) && !DECL.test(s)) return null;

  const helpers = new Set<keyof typeof HELPERS>();
  const out: string[] = [];
  const pad = (n: number) => indent + "    ".repeat(n);
  levels.forEach((lv, depth) => {
    out.push(`${pad(depth)}return ${lv.helper}(${lv.container}, [&](${lv.params}) {`);
    helpers.add(lv.helper);
    for (const s of lv.statements) {
      const f = filterOf(s);
      out.push(`${pad(depth + 1)}${f ? `if (${f[1]}) { return false; }` : s.trim()}`);
    }
  });
  const inner = levels.length;
  if (raw.length) {
    for (const l of raw) out.push(`${pad(inner)}${l.trim()}`);
    for (let k = 0; k < raw.filter((l) => ANY_LOOP.test(l)).length; k++) out.push(`${pad(inner)}}`);
    out.push(`${pad(inner)}return false;`);
  } else {
    out.push(`${pad(inner)}return fired("${fire![3]}", ${fire![1]}(${fire![2]}));`);
  }
  for (let d = levels.length - 1; d >= 0; d--) out.push(`${pad(d)}});`);
  return { lines: out, helpers };
}

export function uniformBinders(tree: GeneratedTree): BinderSkeletonResult {
  const cc = implOf(tree), hdr = headerOf(tree);
  if (!cc || !hdr) throw new Error("uniformBinders: the generated tree has no .cc/.h.");
  const converted: string[] = [];
  const used = new Set<keyof typeof HELPERS>();

  // the try_ methods
  let text = cc.content.replace(/^(bool \w+::(try_\w+)\(\)\n\{\n)((?:.*\n)*?)(\}\n)/gm, (whole, open: string, name: string, body: string, close: string) => {
    const r = convertBinder(body.replace(/\n$/, "").split("\n"), "    ");
    if (!r) return whole;
    converted.push(name);
    r.helpers.forEach((h) => used.add(h));
    return `${open}${r.lines.join("\n")}\n${close}`;
  });

  // the binder the arrival runs inline: `_any |= [&]() -> bool {` ... `}();`
  text = text.replace(/^( *)_any \|= \[&\]\(\) -> bool \{\n((?:.*\n)*?)\1\}\(\);$/gm, (whole, ind: string, body: string) => {
    const r = convertBinder(body.replace(/\n$/, "").split("\n"), `${ind}    `);
    if (!r) return whole;
    converted.push("inline");
    r.helpers.forEach((h) => used.add(h));
    return `${ind}_any |= [&]() -> bool {\n${r.lines.join("\n")}\n${ind}}();`;
  });
  if (converted.length === 0) return { tree, converted };

  const ANCHOR = "template<class R> bool inRan(const R& r, PktId y) {";
  const helperBlock = HELPER_NAMES.filter((h) => used.has(h)).map(helperText).join("\n");
  let header = mustReplace(hdr.content, ANCHOR, `${helperBlock}\n${ANCHOR}`, "uniformBinders");
  header = mustReplace(header, /^ *std::map<std::string, long> firedCount;$/m, `$&\n${FIRED_MEMBER}`, "uniformBinders");
  return {
    tree: tree.map((f) => (f === cc ? { ...f, content: text } : f === hdr ? { ...f, content: header } : f)),
    converted,
  };
}
