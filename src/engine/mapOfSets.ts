import type { GeneratedTree } from "./types";
import { headerOf, implOf, mustReplace } from "./emitted";

// Map-of-sets statements written as one helper call each (structure 4, Phase 6 stage 1: C1, C2).
//
// A relation `F ∈ A ↔ B` the encoding resolver stores as `std::map<A, std::set<B>>` (a
// "map of sets") is read and written by the same two statements in many places:
//
//   F ≔ F ∖ {a ↦ b}        F[a].erase(b); if (F[a].empty()) F.erase(a);        (C1)
//   a ↦ b ∈ F              (F.count(a) > 0 && F.at(a).count(b) > 0)             (C2)
//
// Both are a lookup, a test and sometimes a clean-up of an empty entry. Written inline each costs
// decisions at every site; written once as a helper they are the same two statements in the same
// style the header already has for `inDom` and `inRan`. The helpers are exactly equivalent:
//
//   eraseEntry(F, a, b)    removes `b` from F[a], and the entry itself once it is empty. An absent
//                          `a` is a no-op. The inline form reaches the same state by another path:
//                          `F[a]` inserts an empty entry, `erase` removes nothing, the emptiness
//                          test removes the entry again. (A `find` does not insert.)
//   inMapOfSets(F, a, b)   true exactly when `a` is a key and `b` is in its set. One lookup, and
//                          it never throws: the inline form tests `count` first so that `.at`
//                          cannot throw, and `find` answers both in one step.
//
// ⚠ What is matched is the EXACT text the rule catalog emits (rules.ts MS3-fn / DIFF-pair, MS1,
// imageRules IMAGE-MEM, setExpr, miscRules), with the three identifiers required to agree. A
// statement that differs in any way is not rewritten, so the pass cannot change a meaning it did
// not recognise. It reads the finished `.cc`, after every pass that writes a guard, so earlier
// passes (guardChains.ts, binderDischarge.ts) see the spelling they were written against.
//
// ⚠ A helper is declared only when a call to it was written (the same principle as D1): a module
// with no map-of-sets site gets no helper. Structure 4 only (O1): structure 3's text is frozen.
//
// Not covered, on purpose: the negated membership `(F.count(a) == 0 || F.at(a).count(b) == 0)`.
// The catalog emits it (rules.ts MS1 with ∉) but no generated module contains it today, so there
// is nothing to measure and nothing to test against a real model.

const ERASE = /(?<![\w.>])(\w+)\[(\w+)\]\.erase\((\w+)\); if \(\1\[\2\]\.empty\(\)\) \1\.erase\(\2\);/g;
const MEMBER = /\((\w+)\.count\((\w+)\) > 0 && \1\.at\(\2\)\.count\((\w+)\) > 0\)/g;

export const ERASE_ENTRY_HELPER = [
  "// F[a].erase(b), and the entry itself once it is empty. An absent key is a no-op.",
  "template<class M, class K, class V> void eraseEntry(M& m, const K& k, const V& v) {",
  "  auto it = m.find(k);",
  "  if (it == m.end()) return;",
  "  it->second.erase(v);",
  "  if (it->second.empty()) m.erase(it);",
  "}",
].join("\n");

export const IN_MAP_OF_SETS_HELPER = [
  "// a ↦ b ∈ F for a map of sets: `a` is a key and `b` is in its set. One lookup, never throws.",
  "template<class M, class K, class V> bool inMapOfSets(const M& m, const K& k, const V& v) {",
  "  auto it = m.find(k);",
  "  return it != m.end() && it->second.count(v) > 0;",
  "}",
].join("\n");

// The helpers go beside the ones the app layer already inlines, anchored on inRan like
// insertImageHelper (imageRules.ts) so they survive changes to the surrounding block.
const ANCHOR = "template<class R> bool inRan(const R& r, PktId y) {";

/** The membership statement as the pass spells it (`inMapOfSets(F, k, v)`), for comparing the catalog's raw text with a finished module's. */
export const spellMembership = (text: string): string =>
  text.replace(MEMBER, (_m, f: string, k: string, v: string) => `inMapOfSets(${f}, ${k}, ${v})`);

export interface MapOfSetsResult { tree: GeneratedTree; erases: number; members: number }

export interface MapOfSetsOptions { erase?: boolean; member?: boolean }

export function mapOfSetsHelpers(tree: GeneratedTree,
  { erase = true, member = true }: MapOfSetsOptions = {}): MapOfSetsResult {
  const cc = implOf(tree);
  const hdr = headerOf(tree);
  if (!cc || !hdr) throw new Error("mapOfSetsHelpers: the generated tree has no .cc/.h.");
  let erases = 0, members = 0;
  const text = cc.content
    .replace(ERASE, (m: string, f: string, k: string, v: string) => {
      if (!erase) return m;
      erases++; return `eraseEntry(${f}, ${k}, ${v});`;
    })
    .replace(MEMBER, (m: string, f: string, k: string, v: string) => {
      if (!member) return m;
      members++; return `inMapOfSets(${f}, ${k}, ${v})`;
    });
  if (erases === 0 && members === 0) return { tree, erases, members };
  const helpers = [erases > 0 ? ERASE_ENTRY_HELPER : "", members > 0 ? IN_MAP_OF_SETS_HELPER : ""]
    .filter(Boolean).join("\n");
  const header = mustReplace(hdr.content, ANCHOR, `${helpers}\n${ANCHOR}`, "mapOfSetsHelpers");
  return {
    tree: tree.map((f) => (f === cc ? { ...f, content: text } : f === hdr ? { ...f, content: header } : f)),
    erases, members,
  };
}
