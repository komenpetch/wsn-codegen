import type { GeneratedTree } from "./types";
import { headerOf, implOf } from "./emitted";

// Repeated checks in a generated event method's guard chain (structure 4).
//
// A generated event method is a chain of `if (!(G)) return false;`, one per
// Event-B guard clause. A guard that passes has established G for every guard
// after it, and two emitted spellings repeat what an earlier guard established:
//
//  A. DOMAIN CHECK. The rules guard a read of a function `F(k)` with its domain,
//     `(F.count(k) > 0 && ... F.at(k) ...)`, or `(F.count(k) == 0 || ...)` for the
//     negative. When an earlier guard already returned on `F.count(k) > 0`, the
//     check is `true && ...` / `false || ...` and only the rest decides.
//
//  B. NULL TEST. Packet-field reads are written `(pktOf(p) != nullptr && ...)`.
//     When an earlier guard already dereferenced `pktOf(p)` as the first thing it
//     evaluated, or already held `pktOf(p) != nullptr` as one of its conjuncts,
//     the pointer is non-null at every later guard: `pktOf` is a lookup, the
//     guards between change nothing, and a null at the earlier dereference would
//     have failed there first.
//
//  C. LEAF-IMPLIED MEMBERSHIP (see below): `type(pkt) ∈ CONTROL` beside `type(pkt) = ROUTE`.
//
// None changes what the method accepts. A check stays whenever the evidence is
// not plain text before it in the same chain: the covering guard comes later,
// names another container, key or packet, holds only under `||`, or an ordinary
// statement (not a guard, not a comment) separates the two.
//
// ⚠ Structure 4 only (StructureProfile.simplifyGuards): structure 3 and the
// app-layer structures are measured, published outputs and stay as they are (O1).
// This is a pass over the emitted text rather than a change in the rules because
// it needs the chain, which no single rule sees.

export interface RemovedCheck {
  kind: "domain" | "null" | "member";
  /** The method the check was in. */
  method: string;
  /** The text removed, e.g. `floodTbl.count(x) > 0 && `. */
  text: string;
  /** The earlier guard that makes it redundant. */
  coveredBy: string;
}

export const GUARD_OPEN = /^ {4}if \(!\((.*)\)\)$/;
export const GUARD_RETURN = "        return false;";
export const METHOD_OPEN = /^(?:bool|void|int)\s+\w+::(\w+)\(/;

function closeOf(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

// Redundant outer parentheses: `(A && B)` is `A && B`.
export function unwrap(g: string): string {
  let s = g.trim();
  while (s.startsWith("(") && closeOf(s, 0) === s.length - 1) s = s.slice(1, -1).trim();
  return s;
}

// The parts of `s` split at `sep` where no parenthesis is open.
function splitTop(s: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(" || s[i] === "[") depth++;
    else if (s[i] === ")" || s[i] === "]") depth--;
    else if (depth === 0 && s.startsWith(sep, i)) { parts.push(s.slice(from, i)); from = i + sep.length; i += sep.length - 1; }
  }
  parts.push(s.slice(from));
  return parts;
}

export interface Facts {
  /** `container|key` for every `container.count(key) > 0` an earlier guard held. */
  domain: Map<string, string>;
  /** The packet argument of every `pktOf(arg)` known non-null, with the guard that showed it. */
  nonNull: Map<string, string>;
}
export const noFacts = (): Facts => ({ domain: new Map(), nonNull: new Map() });

export function learn(g: string, facts: Facts): void {
  const whole = unwrap(g);
  // `A || B` holds neither A nor B on its own.
  if (splitTop(whole, "||").length === 1) {
    for (const raw of splitTop(whole, "&&")) {
      const c = unwrap(raw);
      const dom = /^(\w+)\.count\((.+)\) > 0$/.exec(c);
      // `)` of `.count(` must be the one just before ` > 0`, not an inner one.
      if (dom && closeOf(c, c.indexOf("(")) === c.length - " > 0".length - 1)
        facts.domain.set(`${dom[1]}|${dom[2]}`, g);
      const nn = /^pktOf\((\w+)\) != nullptr$/.exec(c);
      if (nn) facts.nonNull.set(nn[1], g);
    }
  }
  // The first dereference, when nothing can skip it: no && / || / ?: before it.
  const deref = /pktOf\((\w+)\)->/.exec(g);
  if (deref && !/&&|\|\||\?/.test(g.slice(0, deref.index))) facts.nonNull.set(deref[1], g);
}

// `needle` may be dropped where `at` starts it only if it is the first operand of
// its group (after `(`) or a conjunct inside an && chain (after `&& ` / `|| `).
function leftOk(g: string, at: number, requireOpenParen: boolean): boolean {
  if (at === 0) return !requireOpenParen;
  if (g[at - 1] === "(") return true;
  if (requireOpenParen) return false;
  const before = g.slice(Math.max(0, at - 3), at);
  return before === "&& " || before === "|| ";
}

function drop(g: string, needle: string, requireOpenParen: boolean): { text: string; count: number } {
  let out = g, count = 0, from = 0;
  for (;;) {
    const at = out.indexOf(needle, from);
    if (at < 0) break;
    if (leftOk(out, at, requireOpenParen)) { out = out.slice(0, at) + out.slice(at + needle.length); count++; }
    else from = at + needle.length;
  }
  return { text: out, count };
}

function simplifyGuard(g: string, facts: Facts, method: string, removed: RemovedCheck[]): string {
  let out = g;
  const note = (kind: RemovedCheck["kind"], text: string, coveredBy: string, n: number) => {
    for (let i = 0; i < n; i++) removed.push({ kind, method, text, coveredBy });
  };
  for (const [key, by] of facts.domain) {
    const bar = key.indexOf("|");
    const f = key.slice(0, bar), k = key.slice(bar + 1);
    const positive = `${f}.count(${k}) > 0 && `;
    let r = drop(out, positive, false);
    out = r.text; note("domain", positive, by, r.count);
    const negative = `${f}.count(${k}) == 0 || `;
    r = drop(out, negative, true);
    out = r.text; note("domain", negative, by, r.count);
  }
  for (const [p, by] of facts.nonNull) {
    const test = `pktOf(${p}) != nullptr && `;
    const r = drop(out, test, false);
    out = r.text; note("null", test, by, r.count);
  }
  return out;
}

// ── C. LEAF-IMPLIED SET MEMBERSHIP ──────────────────────────────────────────
// A creating event for a packet type keeps the abstract event's guard
// `type(pkt) ∈ CONTROL` beside its own strengthening `type(pkt) = ROUTE`. The
// context's partition makes ROUTE a member of CONTROL, so the equality implies the
// membership and the membership says nothing more. The emitted header states both
// facts (the PktType enum and the set's elements), so the pass reads them there
// rather than naming a protocol.

export interface TypeFacts {
  /** PktType enumerator → its value. */
  leaf: Map<string, number>;
  /** Set constant → its elements (`inline std::set<int> NAME = {…}`). */
  sets: Map<string, Set<number>>;
}

export function typeFactsOf(header: string): TypeFacts {
  const leaf = new Map<string, number>();
  const e = /enum class PktType\s*\{([^}]*)\}/.exec(header);
  if (e) for (const m of e[1].matchAll(/(\w+)\s*=\s*(\d+)/g)) leaf.set(m[1], Number(m[2]));
  const sets = new Map<string, Set<number>>();
  for (const m of header.matchAll(/inline std::set<int> (\w+)\s*=\s*\{([^}]*)\};/g))
    sets.set(m[1], new Set([...m[2].matchAll(/-?\d+/g)].map((n) => Number(n[0]))));
  return { leaf, sets };
}

const MEMBER_GUARD = /^(\w+)\.count\(static_cast<int>\(pktOf\((\w+)\)->getType\(\)\)\) > 0$/;
const LEAF_GUARD = /^pktOf\((\w+)\)->getType\(\) == PktType::(\w+)$/;

// Whole guards to delete from the chain that opens at `from` (the first line after the
// method's opening line): standalone membership guards whose packet has a leaf-equality
// guard in the same chain with the leaf inside the set.
function impliedMembershipGuards(lines: string[], from: number, facts: TypeFacts, method: string, removed: RemovedCheck[]): Set<number> {
  const guards: { at: number; whole: string }[] = [];
  for (let i = from; i < lines.length; i++) {
    const g = GUARD_OPEN.exec(lines[i]);
    if (g && lines[i + 1] === GUARD_RETURN) { guards.push({ at: i, whole: g[1] }); i++; continue; }
    if (lines[i].trim() !== "" && !lines[i].trim().startsWith("//")) break;
  }
  const leafOf = new Map<string, { name: string; by: string }>();
  for (const { whole } of guards) {
    const u = unwrap(whole);
    // Only a conjunct that IS the equality counts; under `||` the pattern does not match.
    for (const c of splitTop(u, "&&")) {
      const m = LEAF_GUARD.exec(unwrap(c));
      if (m) leafOf.set(m[1], { name: m[2], by: whole });
    }
  }
  const drop = new Set<number>();
  for (const { at, whole } of guards) {
    const m = MEMBER_GUARD.exec(unwrap(whole));
    if (!m) continue;
    const l = leafOf.get(m[2]);
    const value = l && facts.leaf.get(l.name);
    if (value === undefined || !facts.sets.get(m[1])?.has(value)) continue;
    drop.add(at);
    removed.push({ kind: "member", method, text: whole, coveredBy: l!.by });
  }
  return drop;
}

// C runs on the text A and B have already simplified: a guard that began
// `(pktOf(p) != nullptr && CONTROL.count(...) > 0)` is the plain membership guard
// only once B has taken the null test out.
function dropImpliedMembership(text: string, typeFacts: TypeFacts, removed: RemovedCheck[]): string {
  const lines = text.split("\n");
  const dropAt = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const open = METHOD_OPEN.exec(lines[i]);
    if (open) for (const at of impliedMembershipGuards(lines, i + 1, typeFacts, open[1], removed)) dropAt.add(at);
  }
  return dropAt.size ? lines.filter((_, i) => !dropAt.has(i) && !dropAt.has(i - 1)).join("\n") : text;
}

export function simplifyGuardText(cc: string, typeFacts?: TypeFacts): { text: string; removed: RemovedCheck[] } {
  const removed: RemovedCheck[] = [];
  const simplified = simplifyDomainAndNull(cc, removed);
  return { text: typeFacts ? dropImpliedMembership(simplified, typeFacts, removed) : simplified, removed };
}

function simplifyDomainAndNull(cc: string, removed: RemovedCheck[]): string {
  const lines = cc.split("\n");
  const out: string[] = [];
  let facts = noFacts(), method = "";
  for (let i = 0; i < lines.length; i++) {
    const open = METHOD_OPEN.exec(lines[i]);
    if (open) { method = open[1]; facts = noFacts(); }
    const g = GUARD_OPEN.exec(lines[i]);
    if (g && lines[i + 1] === GUARD_RETURN) {
      const simpler = simplifyGuard(g[1], facts, method, removed);
      out.push(simpler === g[1] ? lines[i] : `    if (!(${simpler}))`, lines[i + 1]);
      learn(g[1], facts);
      i++;
      continue;
    }
    // Comments and blank lines separate nothing; any other statement may change
    // what a guard read, so the chain ends there.
    if (lines[i].trim() !== "" && !lines[i].trim().startsWith("//")) facts = noFacts();
    out.push(lines[i]);
  }
  return out.join("\n");
}

export function simplifyGuardChains(tree: GeneratedTree): GeneratedTree {
  const file = implOf(tree);
  if (!file) throw new Error("simplifyGuardChains: the .cc is not in the generated tree.");
  const header = headerOf(tree);
  const { text } = simplifyGuardText(file.content, header ? typeFactsOf(header.content) : undefined);
  return tree.map((f) => (f === file ? { ...f, content: text } : f));
}
