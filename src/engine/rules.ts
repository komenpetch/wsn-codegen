import type { EncodingForm } from "./types";
import { plainStore, type Key, type Op, type Store } from "./storage";
import { OVERRIDE_GLYPHS } from "./text";

export interface RuleMatch { captures: Record<string, string> }
export interface Rule {
  id: string;
  match: (expr: string) => RuleMatch | null;
  emit: (m: RuleMatch, enc: (id: string) => EncodingForm | undefined, store?: Store) => string;
}

const re = (p: RegExp) => (expr: string): RuleMatch | null => {
  const g = p.exec(expr.trim());
  return g ? { captures: g.groups ?? {} } : null;
};
const c = (m: RuleMatch) => m.captures;

// A function's argument is one name, or a maplet: a table with a two-part key.
// The pieces below are spliced into the patterns; `key` reads what they caught.
const KEY = "(?<k>\\w+)(?:\\s*↦\\s*(?<k2>\\w+))?";
const NUM = "(?:−|-)?\\d+";
const num = (s: string) => s.replace(/−/g, "-");
const sign = (o: string) => (o === "+" ? "+" : "-");
const key = (m: RuleMatch): Key => m.captures.k2 ? { a: m.captures.k, b: m.captures.k2 } : { a: m.captures.k };
// `{k ↦ v}` with one name keeps a plain name for `v`; a number is a value only
// under a two-part key, so single-key clauses match exactly what they did.
const paired = (pattern: RegExp) => (expr: string): RuleMatch | null => {
  const hit = re(pattern)(expr);
  if (!hit || (hit.captures.k2 === undefined && hit.captures.v && !/^\w+$/.test(hit.captures.v))) return null;
  return hit;
};

// Ordered MOST-SPECIFIC-FIRST. The rule engine takes the first match per clause.
// Brace interiors allow optional whitespace (\s*) because the raw Event-B
// assignments carry irregular spacing, e.g. `sentUp ≔ sentUp ∪ {x↦ pkt  }`.
export const RULES: Rule[] = [
  // ── CMP2 total-function init: f ≔ (A ∖ B) × {const}  (incl. const = ∅) ──
  { id: "CMP2", match: re(/^(?<f>\w+)\s*≔\s*\(\s*(?<A>\w+)\s*∖\s*(?<B>\w+)\s*\)\s*×\s*\{\s*(?<v>∅|\w+)\s*\}$/),
    emit: (m) => {
      const { f, A, B, v } = c(m);
      const val = v === "∅" ? "{}" : v;
      return `for (int _n : ${A}) if (${B}.count(_n) == 0) ${f}[_n] = ${val};`;
    } },
  // ── CMP2, the plain form: f ≔ D × {const}  (PActivate, 2026-11-17) ──
  // The pattern's actuation component initialises `emergencyAlert ≔ ND × {FALSE}`
  // (pM3 MPActivate_activate_int_1; RTMCS M2 writes `Actuators × {FALSE}`). It was
  // never in the induction corpus: PActivate is the one component shipped with no
  // interface machine. Where the node-identity binding exists (structures 3-4 and
  // the network modules) a network rule refuses this shape first, so node-keyed
  // products stay realised per node at INITSTAGE_LAST, as before; see miscRules.
  { id: "CMP2-D", match: re(/^(?<f>\w+)\s*≔\s*(?<D>\w+)\s*×\s*\{\s*(?<v>∅|\w+)\s*\}$/),
    emit: (m, enc, store = plainStore(enc)) => { const { f, D, v } = c(m); return store(f).fill(D, v === "∅" ? "{}" : v) ?? ""; } },

  // ── reset to empty: X ≔ ∅  (FN5/SET5/PS7/MS8) ──
  { id: "CLEAR", match: re(/^(?<X>\w+)\s*≔\s*∅$/),
    emit: (m) => `${c(m).X}.clear();` },

  // ── MS7 product join: M ≔ M ∪ ({k} × s) ──
  { id: "MS7", match: re(/^(?<M>\w+)\s*≔\s*\k<M>\s*∪\s*\(\s*\{\s*(?<k>\w+)\s*\}\s*×\s*(?<s>\w+)\s*\)$/),
    emit: (m) => { const { M, k, s } = c(m); return `for (auto _v : ${s}) ${M}[${k}].insert(_v);`; } },

  // ── MS2 per-key set insert: f(k) ≔ f(k) ∪ {x} ──
  { id: "MS2", match: re(/^(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*≔\s*\k<f>\(\s*\k<k>\s*\)\s*∪\s*\{\s*(?<x>\w+)\s*\}$/),
    emit: (m) => { const { f, k, x } = c(m); return `${f}[${k}].insert(${x});`; } },

  // ── MS3 per-key set remove: f(k) ≔ f(k) ∖ {x} ──
  { id: "MS3-fn", match: re(/^(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*≔\s*\k<f>\(\s*\k<k>\s*\)\s*∖\s*\{\s*(?<x>\w+)\s*\}$/),
    emit: (m) => { const { f, k, x } = c(m);
      return `${f}[${k}].erase(${x}); if (${f}[${k}].empty()) ${f}.erase(${k});`; } },

  // ── FN3 function set-update: f(k) ≔ v ──
  { id: "FN3-app", match: paired(new RegExp(`^(?<f>\\w+)\\(\\s*${KEY}\\s*\\)\\s*≔\\s*(?<v>\\w+|${NUM})$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { f, v } = c(m); return store(f).put(key(m), num(v)) ?? ""; } },

  // ── FN3 relational override: f ≔ f  {k↦v}.
  // THREE SPELLINGS OCCUR IN REAL PROJECTS and all must be accepted:
  //   U+E103   Rodin's private-use codepoint. It renders as nothing outside Rodin,
  //            so it also survives as a bare space in copied text.
  //   U+2295 ⊕ what a plain Rodin export of this project's own pM1 contains. Found
  //            2026-08-10 by generating from the pristine export and getting one
  //            more UNTRANSLATED than from the working copy.
  //   U+22B4 ⊴ a legacy spelling.
  // Missing a spelling does not fail loudly: the action goes untranslated and the
  // event refuses to fire, which reads as a gap in the MODEL, not in the parser. ──
  { id: "FN3-override", match: paired(new RegExp(`^(?<f>\\w+)\\s*≔\\s*\\k<f>\\s*(?:[${OVERRIDE_GLYPHS}]\\s*)?\\{\\s*${KEY}\\s*↦\\s*(?<v>\\w+|${NUM})\\s*\\}$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { f, v } = c(m); return store(f).put(key(m), num(v)) ?? ""; } },

  // ── ∪ {a↦b}: pair-set insert (PS2), function-extend (FN3), or map-of-sets
  //    per-key insert (MS2's pair spelling) — dispatched by enc ──
  { id: "UNION-pair", match: paired(new RegExp(`^(?<R>\\w+)\\s*≔\\s*\\k<R>\\s*∪\\s*\\{\\s*${KEY}\\s*↦\\s*(?<v>\\w+|${NUM})\\s*\\}$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { R, v } = c(m); return store(R).add(key(m), num(v)) ?? ""; } },

  // ── ∖ {a↦b}: pair-set erase (PS3), map-of-sets per-key remove (MS3), or
  //    function-shrink (FN4, the mirror of the union case above) — dispatched by
  //    enc. A function is a map keyed by `a`, so removing the maplet means
  //    erasing key `a` — but only when it currently maps to `b`, since
  //    Event-B set-minus removes nothing if the pair is absent. Without this
  //    case a function fell through to `R.erase({a, b})`, which does not
  //    compile against std::map.
  { id: "DIFF-pair", match: re(/^(?<R>\w+)\s*≔\s*\k<R>\s*∖\s*\{\s*(?<a>\w+)\s*↦\s*(?<b>\w+)\s*\}$/),
    emit: (m, enc, store = plainStore(enc)) => { const { R, a, b } = c(m); return store(R).removePair({ a }, b) ?? ""; } },

  // ── PS6 range subtraction: R ≔ R ⩥ {y} ──
  { id: "PS6", match: re(/^(?<R>\w+)\s*≔\s*\k<R>\s*⩥\s*\{\s*(?<y>\w+)\s*\}$/),
    emit: (m) => { const { R, y } = c(m);
      return `for (auto it = ${R}.begin(); it != ${R}.end(); ) ` +
             `it->second == ${y} ? it = ${R}.erase(it) : ++it;`; } },

  // ── SET2/SET3 singleton union/diff on a plain set ──
  { id: "SET2", match: re(/^(?<S>\w+)\s*≔\s*\k<S>\s*∪\s*\{\s*(?<x>\w+)\s*\}$/),
    emit: (m) => { const { S, x } = c(m); return `${S}.insert(${x});`; } },
  { id: "SET3", match: re(/^(?<S>\w+)\s*≔\s*\k<S>\s*∖\s*\{\s*(?<x>\w+)\s*\}$/),
    emit: (m) => { const { S, x } = c(m); return `${S}.erase(${x});`; } },

  // ── MS5 per-key emptiness: {k} ◁ M = ∅  /  ≠ ∅ ──
  { id: "MS5", match: re(/^\{\s*(?<k>\w+)\s*\}\s*◁\s*(?<M>\w+)\s*(?<op>=|≠)\s*∅$/),
    emit: (m) => { const { k, M, op } = c(m);
      return op === "=" ? `(${M}.count(${k}) == 0 || ${M}.at(${k}).empty())`
                        : `(${M}.count(${k}) > 0 && !${M}.at(${k}).empty())`; } },

  // ── MS6 range of key restriction (equality guard): d = ran({k} ◁ M) ──
  // ⚠ Domain-checked. `.at` THROWS on a missing key, and an Event-B guard is an
  // unordered CONJUNCTION -- `d = ran({k} ◁ M)` may be written before whatever
  // establishes `k ∈ dom(M)`, while the emitter turns guards into a SEQUENCE.
  // The 2026-09-07 round replaced FN1/FN1-cmp/FN1-SET1 with domain-checked
  // forms for exactly this reason and MS6 was missed; it stayed harmless only
  // while nothing reached it, then surfaced as `std::out_of_range: map::at` at
  // event #19 the moment the CommPattern's creating event became schedulable.
  //
  // A key outside the domain makes this guard FALSE, not an exception:
  // `ran({k} ◁ M)` is `∅` there, and no scalar equals the empty set.
  { id: "MS6", match: re(/^(?<d>\w+)\s*=\s*ran\(\s*\{\s*(?<k>\w+)\s*\}\s*◁\s*(?<M>\w+)\s*\)$/),
    emit: (m, enc, store = plainStore(enc)) => { const { d, k, M } = c(m); return store(M).image(d, { a: k }) ?? ""; } },

  // ── MS1 per-key membership: x ∈ M(k) / ∉  (map-of-sets; M is not dom/ran) ──
  { id: "MS1", match: re(/^(?<x>\w+)\s*(?<op>∈|∉)\s*(?!dom\(|ran\()(?<M>\w+)\(\s*(?<k>\w+)\s*\)$/),
    emit: (m) => { const { x, op, M, k } = c(m);
      return op === "∈" ? `(${M}.count(${k}) > 0 && ${M}.at(${k}).count(${x}) > 0)`
                        : `(${M}.count(${k}) == 0 || ${M}.at(${k}).count(${x}) == 0)`; } },

  // ── membership of a function application: f(k) ∈ S / ∉  (FN1 ∘ SET1),
  //    e.g. type(pkt) ∈ CONTROL ──
  { id: "FN1-SET1", match: re(/^(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*(?<op>∈|∉)\s*(?<S>\w+)$/),
    emit: (m, enc, store = plainStore(enc)) => { const { f, k, op, S } = c(m); return store(f).valueIn({ a: k }, S, op as Op) ?? ""; } },

  // ── pair membership: a↦b ∈ R / ∉  (PS1) ──
  { id: "PS1", match: re(new RegExp("^(?<a>\\w+)\\s*↦\\s*(?<b>\\w+)(?:\\s*↦\\s*(?<v>\\w+))?\\s*(?<op>∈|∉)\\s*(?<R>\\w+)$")),
    emit: (m, enc, store = plainStore(enc)) => { const { a, b, v, op, R } = c(m);
      const [k, value] = v === undefined ? [{ a }, b] : [{ a, b }, v];
      return store(R).maplet(k, value, op as Op) ?? ""; } },

  // ── domain membership: x ∈ dom(R) / ∉  (PS4 pair-set scan; FN2 function count;
  //    MS4 map-of-sets count — the last two share the emitted form) ──
  { id: "DOM", match: re(new RegExp(`^${KEY}\\s*(?<op>∈|∉)\\s*dom\\(\\s*(?<R>\\w+)\\s*\\)$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { op, R } = c(m); return store(R).dom(key(m), op as Op) ?? ""; } },

  // ── range membership: x ∈ ran(R) / ∉  (PS5 scan) ──
  { id: "RAN", match: re(/^(?<x>\w+)\s*(?<op>∈|∉)\s*ran\(\s*(?<R>\w+)\s*\)$/),
    emit: (m, enc, store = plainStore(enc)) => { const { x, op, R } = c(m); return store(R).ran(x, op as Op) ?? ""; } },

  // ── CMP1 set-difference membership: x ∈ A ∖ B ──
  { id: "CMP1", match: re(/^(?<x>\w+)\s*∈\s*(?<A>\w+)\s*∖\s*(?<B>\w+)$/),
    emit: (m, enc, store = plainStore(enc)) => { const { x, A, B } = c(m); return store(A).minus(x, B) ?? ""; } },

  // ── FN1 application in an equality guard: y = f(x) ──
  { id: "FN1", match: re(new RegExp(`^(?<y>\\w+)\\s*=\\s*(?<f>\\w+)\\(\\s*${KEY}\\s*\\)$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { y, f } = c(m); return store(f).eq(y, key(m), false) ?? ""; } },

  // ── function-value equality guard: f(k) = v ──
  { id: "FN1-cmp", match: re(/^(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*=\s*(?<v>\w+)$/),
    emit: (m, enc, store = plainStore(enc)) => { const { f, k, v } = c(m); return store(f).is({ a: k }, v, false) ?? ""; } },

  // ── emptiness: S = ∅ / ≠ ∅  (SET4) ──
  { id: "SET4", match: re(/^(?<S>\w+)\s*(?<op>=|≠)\s*∅$/),
    emit: (m) => { const { S, op } = c(m); return `${op === "≠" ? "!" : ""}${S}.empty()`; } },

  // ── bare membership: x ∈ S / ∉  (SET1) ──
  { id: "SET1", match: re(/^(?<x>\w+)\s*(?<op>∈|∉)\s*(?<S>\w+)$/),
    emit: (m) => { const { x, op, S } = c(m); return `${S}.count(${x}) ${op === "∈" ? "> 0" : "== 0"}`; } },

  // ── CMP3 ordering: a scalar against a declared name  (PActivate, 2026-11-17) ──
  // `data ≥ safetyThreshold` (pM3 MPActivate_activate_g3; RTMCS M2 `actuating` g4,
  // and `data < safetyThreshold` in `no_actuating` g4). Both sides are single
  // names, so the comparison is the C++ one. The name must be declared for the
  // output to compile; the pattern project uses `safetyThreshold` without
  // declaring it, which is why the tool bundles its declaration (bundledConstants).
  // The right side may also be a number (`delta ≥ 0`, MintRoute `update_nbr`).
  { id: "CMP3", match: re(new RegExp(`^(?<a>\\w+)\\s*(?<op>≥|≤|>|<)\\s*(?<b>\\w+|${NUM})$`)),
    emit: (m) => {
      const { a, op, b } = c(m);
      return `${a} ${op === "≥" ? ">=" : op === "≤" ? "<=" : op} ${num(b)}`;
    } },

  // ── value with an offset: y = f(k) ± n  (a sequence number one past a counter) ──
  { id: "VAL-OFFSET", match: re(new RegExp(`^(?<y>\\w+)\\s*=\\s*(?:(?<q>\\w+)\\s*(?<qop>\\+|−|-)\\s*)?(?<f>\\w+)\\(\\s*${KEY}\\s*\\)\\s*(?<op>\\+|−|-)\\s*(?<n>\\d+)$`)),
    emit: (m, enc, store = plainStore(enc)) => { const { y, q, qop, f, op, n } = c(m);
      return (q === undefined ? store(f).offset(y, key(m), sign(op), n)
        : store(f).offsetFrom(y, q, sign(qop), key(m), sign(op), n)) ?? ""; } },

  // ── increment in place: f(k) ≔ f(k) ± n ──
  { id: "VAL-BUMP", match: (expr) => re(/^(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*≔\s*\k<f>\(\s*\k<k>\s*\)\s*(?<op>\+|−|-)\s*(?<n>\d+)$/)(expr)
    // ...or written as an override of one maplet, which is how a two-part key is bumped.
    ?? re(new RegExp(`^(?<f>\\w+)\\s*≔\\s*\\k<f>\\s*[∪${OVERRIDE_GLYPHS}]\\s*\\{\\s*(?<k>\\w+)\\s*↦\\s*(?<k2>\\w+)\\s*↦\\s*`
      + `\\(\\s*\\k<f>\\s*\\(\\s*\\k<k>\\s*↦\\s*\\k<k2>\\s*\\)\\s*(?<op>\\+|−|-)\\s*(?<n>\\d+)\\s*\\)\\s*\\}$`))(expr),
    emit: (m, enc, store = plainStore(enc)) => { const { f, op, n } = c(m); return store(f).bump(key(m), sign(op), n) ?? ""; } },

  // ── not equal: a ≠ b, f(k) ≠ v, y ≠ f(k) ──
  { id: "NEQ", match: re(/^(?:(?<a>\w+)\s*≠\s*(?<b>\w+)|(?<f>\w+)\(\s*(?<k>\w+)\s*\)\s*≠\s*(?<v>\w+)|(?<y>\w+)\s*≠\s*(?<g>\w+)\(\s*(?<j>\w+)\s*\))$/),
    emit: (m, enc, store = plainStore(enc)) => { const { a, b, f, k, v, y, g, j } = c(m);
      if (a !== undefined) return `${a} != ${b}`;
      if (f !== undefined) return store(f).is({ a: k }, v, true) ?? "";
      return store(g).eq(y, { a: j }, true) ?? ""; } },

  // ── domain subtraction by one key: f ≔ {k} ⩤ f ──
  { id: "DOMSUB", match: re(/^(?<f>\w+)\s*≔\s*\{\s*(?<k>\w+)\s*\}\s*⩤\s*\k<f>$/),
    emit: (m, enc, store = plainStore(enc)) => { const { f, k } = c(m); return store(f).remove({ a: k }) ?? ""; } },

  // ── scalar equality guard: a = b  (e.g. data = CTL_VAL) ──
  { id: "EQ", match: re(/^(?<a>\w+)\s*=\s*(?<b>\w+)$/),
    emit: (m) => { const { a, b } = c(m); return `${a} == ${b}`; } },
];
