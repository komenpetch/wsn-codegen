import type { GeneratedTree } from "./types";
import { emittedMethods, headerOf, implOf, splitParams } from "./emitted";
import { GUARD_OPEN, GUARD_RETURN, learn, noFacts, unwrap } from "./guardChains";
import { spellMembership } from "./mapOfSets";

// Guard runs that several event methods state in the same order are written once (structure 4, Phase 6 stage 2: A1).
//
// A generated event method is a chain of `if (!(G)) return false;`, one per Event-B guard clause, and
// events that are related by REFINEMENT repeat each other's guards: `extended` events inherit every
// abstract guard, and the pattern extension derives one event per packet leaf from one template. So the
// same run of guards sits, word for word, in several methods.
//
// WHAT IS SHARED, AND WHAT IS NOT
// A run is shared only when it is exactly the same text, CONTIGUOUS and in the same ORDER in every
// method that has it. Then replacing the run by one call is the same sequence of the same tests at the
// same place: the call returns false exactly when one of the guards would have, and no test is evaluated
// that was not, so no guard is weakened, strengthened or reordered, and nothing that threw can now run
// first. (The audit's prototype shared SETS of guards in any order; that moves a test ahead of the one
// that makes it safe, and is not done here.)
//
// Four further conditions, each there so that a shared run is a claim about the model and not about text:
//  1. the methods are related by refinement: every pair either refines one another or has a common
//     refinement ancestor (flattener.eventAncestry, read from Rodin's own `refinesEvent`). Two events that
//     merely happen to start with the same three tests are not an instance of one condition;
//  2. at least three guards and two methods, so a helper never stands for a single test;
//  3. the run is self-contained for what can throw: every `F.at(k)` in it has `F.count(k) > 0` established
//     by the same guard or an earlier guard of the run. (The helper therefore has the same preconditions
//     as the event methods it was taken from, and no more: a packet argument has a chunk.)
//  4. every identifier the run reads that is a parameter has the same C++ type in every method.
//  A run is also rejected if it would not reduce the complexity of the code, which would be a helper
//  standing for nothing.
//
// TRACEABILITY
// The call that replaces the run names the helper and the other events; the helper's comment lists the
// events and what each refines; and above each guard in the helper stands the Event-B clause it
// translates, in Event-B notation (recovered from the translation: GuardClause), where it can be
// recovered. A guard whose clause could not be recovered is left without one rather than given a guess.
//
// Structure 4 only (O1): structure 3 and the network-layer modules keep their text.

export interface GuardClause { clause: string; cpp: string }

export interface SharedGuardInputs {
  /** label -> every label it refines, transitively (flattener.eventAncestry). */
  ancestry: ReadonlyMap<string, ReadonlySet<string>>;
  /** label -> the Event-B clause behind each emitted guard of that event, in order. */
  clauses: ReadonlyMap<string, readonly GuardClause[]>;
}

export interface SharedRun {
  helper: string;
  /** The methods that call it, in file order. */
  users: string[];
  /** Guards in the run. */
  guards: number;
  /** How many of them carry their Event-B clause above them in the helper. */
  withClause: number;
}

interface Method {
  name: string;
  label: string;
  params: string;
  /** Index of the definition line in the .cc lines. */
  def: number;
  /** Where the guard block starts, and its guard texts. */
  first: number;
  guards: string[];
}

const MIN_RUN = 3;
const cost = (g: string) => 1 + (g.match(/&&|\|\|/g) ?? []).length;

// ── reading the methods ──────────────────────────────────────────────────────────────────────────
function readMethods(lines: string[], cls: string, labelOf: Map<string, string>): Method[] {
  const open = new RegExp(`^bool ${cls}::(\\w+)\\(([^)]*)\\) \\{$`);
  const out: Method[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = open.exec(lines[i]);
    if (!m || m[1].startsWith("try_")) continue;
    let j = i + 1;
    while (j < lines.length && lines[j].startsWith("    //")) j++;
    const first = j, guards: string[] = [];
    while (j + 1 < lines.length) {
      const g = GUARD_OPEN.exec(lines[j]);
      if (g && lines[j + 1] === GUARD_RETURN) { guards.push(g[1]); j += 2; } else break;
    }
    if (guards.length >= MIN_RUN) out.push({ name: m[1], label: labelOf.get(m[1]) ?? m[1], params: m[2], def: i, first, guards });
  }
  return out;
}

// ── the conditions on a run ──────────────────────────────────────────────────────────────────────
// `F.at(k)` is guarded by its domain: by the same guard (`F.count(k) > 0 && ... F.at(k)`), or by an
// earlier guard of the run.
function selfContained(run: string[]): boolean {
  const facts = noFacts();
  for (const g of run) {
    for (const m of g.matchAll(/\b(\w+)\.at\(([^()]+)\)/g)) {
      const key = `${m[1]}|${m[2]}`;
      if (facts.domain.has(key)) continue;
      const before = g.slice(0, m.index);
      if (before.includes(`${m[1]}.count(${m[2]}) > 0 && `) || before.includes(`${m[1]}.count(${m[2]}) == 0 || `)) continue;
      return false;
    }
    learn(g, facts);
  }
  return true;
}

/**
 * The refinement ancestry of the base model's events and of the packet source's, as one map: the module
 * carries events from both, and an event keeps the ancestors each project gave it.
 */
export function mergeAncestry(...maps: ReadonlyMap<string, ReadonlySet<string>>[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of maps) for (const [label, anc] of m) out.set(label, new Set([...(out.get(label) ?? []), ...anc]));
  return out;
}

const related = (a: string, b: string, ancestry: SharedGuardInputs["ancestry"]): boolean => {
  if (a === b) return true;
  const A = ancestry.get(a) ?? new Set<string>(), B = ancestry.get(b) ?? new Set<string>();
  if (A.has(b) || B.has(a)) return true;
  for (const x of A) if (B.has(x)) return true;
  return false;
};

/** The largest set of `users` that are pairwise related. */
function relatedSubset(users: number[], methods: Method[], ancestry: SharedGuardInputs["ancestry"]): number[] {
  let best: number[] = [];
  for (const seed of users) {
    const group = [seed];
    for (const u of users) if (u !== seed && group.every((g) => related(methods[g].label, methods[u].label, ancestry))) group.push(u);
    if (group.length > best.length) best = group;
  }
  return best.sort((a, b) => a - b);
}

// The parameters the run reads, in the first method's order; undefined when two methods type one differently.
function parametersOf(run: string[], users: Method[]): { decl: string; args: string } | undefined {
  const text = run.join("\n");
  const sig = users.map((u) => splitParams(u.params));
  const used = sig[0].filter((p) => new RegExp(`\\b${p.name}\\b`).test(text));
  for (const p of used)
    for (const s of sig) if (!s.some((q) => q.name === p.name && q.cppType === p.cppType)) return undefined;
  return { decl: used.map((p) => `${p.cppType} ${p.name}`).join(", "), args: used.map((p) => p.name).join(", ") };
}

// ── recovering the Event-B clause of a generated guard ──────────────────────────────────────────
// Several passes rewrite a guard after the rules wrote it (a domain test dropped because an earlier guard
// held it, a membership spelled as a helper call, a guard removed because the binder makes it true), so
// the finished line is compared with the rule's output in a form that ignores exactly those rewrites.
// The comparison is IN ORDER: each finished guard takes the next rule output equal to it.
export const canonGuard = (text: string): string => {
  let t = spellMembership(text);
  t = t.replace(/\b\w+\.count\([^()]*\) > 0 && /g, "")
    .replace(/\b\w+\.count\([^()]*\) == 0 \|\| /g, "")
    .replace(/pktOf\(\w+\) != nullptr && /g, "");
  return unwrap(t).replace(/\s+/g, " ");
};

export function alignClauses(finished: readonly string[], raw: readonly GuardClause[]): (string | undefined)[] {
  const canon = raw.map((r) => canonGuard(r.cpp));
  let at = 0;
  return finished.map((g) => {
    const c = canonGuard(g);
    for (let k = at; k < raw.length; k++)
      if (canon[k] === c) { at = k + 1; return raw[k].clause; }
    return undefined;
  });
}

// ── the pass ─────────────────────────────────────────────────────────────────────────────────────
export function shareGuardRuns(tree: GeneratedTree, cls: string, inputs: SharedGuardInputs): { tree: GeneratedTree; shared: SharedRun[] } {
  const cc = implOf(tree), hdr = headerOf(tree);
  if (!cc || !hdr) throw new Error("shareGuardRuns: the generated tree has no .cc/.h.");
  const lines = cc.content.split("\n");
  const labelOf = new Map(emittedMethods(cc.content, cls).filter((m) => m.label).map((m) => [m.method, m.label!]));
  const methods = readMethods(lines, cls, labelOf);
  const taken = methods.map((m) => m.guards.map(() => false));
  type Params = { decl: string; args: string };
  const chosen: { run: string[]; users: Map<number, number>; params: Params }[] = [];

  for (;;) {
    const cands = new Map<string, { run: string[]; users: Map<number, number> }>();
    for (let a = 0; a < methods.length; a++) {
      const g = methods[a].guards;
      for (let i = 0; i < g.length; i++) {
        for (let L = MIN_RUN; i + L <= g.length; L++) {
          if (taken[a].slice(i, i + L).some(Boolean)) break;
          const key = g.slice(i, i + L).join("\n");
          if (!cands.has(key)) cands.set(key, { run: g.slice(i, i + L), users: new Map() });
          cands.get(key)!.users.set(a, i);
        }
      }
    }
    let best: { run: string[]; users: Map<number, number>; params: Params; score: number } | null = null;
    for (const c of cands.values()) {
      if (c.users.size < 2 || !selfContained(c.run)) continue;
      const group = relatedSubset([...c.users.keys()], methods, inputs.ancestry);
      const params = parametersOf(c.run, group.map((u) => methods[u]));
      if (params === undefined) continue;
      const K = c.run.reduce((n, g) => n + cost(g), 0), U = group.length;
      // A helper that would not make the code smaller is not written. This also rules out a "run" with a
      // single event: U = 1 gives -2 whatever K is.
      if (U * K - (1 + K) - U <= 0) continue;
      const score = (U - 1) * c.run.length;                      // guards no longer repeated
      if (!best || score > best.score || (score === best.score && c.run.length > best.run.length))
        best = { run: c.run, users: new Map(group.map((u) => [u, c.users.get(u)!])), params, score };
    }
    if (!best) break;
    for (const [a, i] of best.users) for (let k = 0; k < best.run.length; k++) taken[a][i + k] = true;
    chosen.push(best);
  }
  if (chosen.length === 0) return { tree, shared: [] };
  // Named and written in the order they appear in the file, not the order they were chosen in, so the
  // first helper of a method has the plain name and the numbering follows what a reader sees.
  const firstUse = (c: typeof chosen[number]) => {
    const u = Math.min(...c.users.keys());
    return methods[u].def * 1000 + c.users.get(u)!;
  };
  chosen.sort((a, b) => firstUse(a) - firstUse(b));

  // The clause behind each guard of a method: finished guard i -> Event-B clause.
  const clauseCache = new Map<number, (string | undefined)[]>();
  const clausesOf = (a: number) => {
    if (!clauseCache.has(a)) clauseCache.set(a, alignClauses(methods[a].guards, inputs.clauses.get(methods[a].label) ?? []));
    return clauseCache.get(a)!;
  };
  const taken2 = new Set<string>(methods.map((m) => m.name));
  const out = [...lines];
  // Every change to the .cc as one operation on the ORIGINAL line numbers, applied from the bottom up.
  const edits: { at: number; remove: number; insert: string[]; seq: number }[] = [];
  const decls: { method: string; text: string[] }[] = [];
  const shared: SharedRun[] = [];

  for (const ch of chosen) {
    const order = [...ch.users.keys()].sort((a, b) => a - b);
    const users = order.map((u) => methods[u]);
    let helper = `sharedGuards_${users[0].label}`;
    for (let n = 2; taken2.has(helper); n++) helper = `sharedGuards_${users[0].label}_${n}`;
    taken2.add(helper);
    const args = ch.params.args;

    // The Event-B clause of each guard; where methods disagree, every distinct clause is listed.
    const clauseLines: string[] = [];
    let withClause = 0;
    ch.run.forEach((_g, k) => {
      const seen = [...new Set(order.map((u) => clausesOf(u)[ch.users.get(u)! + k]).filter((c): c is string => !!c))];
      if (seen.length) withClause++;
      clauseLines.push(seen.length ? `    // Event-B: ${seen.join("   |   ")}` : "");
    });
    const refines = users.map((u) => {
      const a = [...(inputs.ancestry.get(u.label) ?? [])];
      return a.length ? `${u.label} refines ${a.join(", ")}` : `${u.label} (no ancestor of its own)`;
    }).join("; ");
    const names = users.map((u) => (u.label === u.name ? u.name : `${u.name} (Event-B ${u.label})`)).join(", ");

    const body = ch.run.flatMap((g, k) => [...(clauseLines[k] ? [clauseLines[k]] : []), `    if (!(${g}))`, GUARD_RETURN]);
    let defAt = users[0].def;
    while (defAt > 0 && lines[defAt - 1].startsWith("//")) defAt--;     // above the provenance comment
    edits.push({
      at: defAt, remove: 0, seq: edits.length,
      insert: [
        `// Guards shared by ${names}: the same ${ch.run.length} Event-B guards, in the same order, in each of them.`,
        `// Event-B refinement: ${refines}.`,
        "// Each guard below is the C++ translation of the Event-B clause above it. An event calls this at the place its own chain",
        "// held these guards, so the tests, their order and their result are exactly what each event stated before.",
        `bool ${cls}::${helper}(${ch.params.decl}) {`, ...body, "    return true;", "}", "",
      ],
    });
    decls.push({
      method: users[0].name,
      text: [`    // The Event-B guards ${names} have in common; see ${helper} in the .cc.`, `    bool ${helper}(${ch.params.decl});`],
    });
    for (const u of order) {
      const m = methods[u], start = m.first + 2 * ch.users.get(u)!;
      const others = users.filter((x) => x !== m).map((x) => x.name).join(", ");
      edits.push({
        at: start, remove: 2 * ch.run.length, seq: edits.length,
        insert: [`    // The next ${ch.run.length} guards are shared with ${others}: see ${helper}.`, `    if (!${helper}(${args}))`, GUARD_RETURN],
      });
    }
    shared.push({ helper, users: users.map((u) => u.name), guards: ch.run.length, withClause });
  }

  // Equal positions (two helpers above one method): the later one is applied first, so the earlier ends up on top.
  for (const e of edits.sort((a, b) => b.at - a.at || b.seq - a.seq)) out.splice(e.at, e.remove, ...e.insert);
  let header = hdr.content;
  for (const d of decls) {
    const m = new RegExp(`^ *bool ${d.method}\\(`, "m").exec(header);
    if (!m) throw new Error(`shareGuardRuns: the header declares no 'bool ${d.method}('; the emitter's output shape changed.`);
    // above the declaration's own comment lines, so a comment stays with the declaration it describes
    const before = header.slice(0, m.index).split("\n");          // the last element is the empty start of the declaration's line
    let up = before.length - 1;
    while (up > 0 && before[up - 1].trim().startsWith("//")) up--;
    const at = before.slice(0, up).reduce((n, l) => n + l.length + 1, 0);
    header = header.slice(0, at) + d.text.join("\n") + "\n" + header.slice(at);
  }
  return {
    tree: tree.map((f) => (f === cc ? { ...f, content: out.join("\n") } : f === hdr ? { ...f, content: header } : f)),
    shared,
  };
}
