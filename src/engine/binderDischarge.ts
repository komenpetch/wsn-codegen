import type { EncodedMachine, GeneratedTree } from "./types";
import type { PacketField } from "./packetModel";
import type { Discharge, DischargeKind, SchedulerOptions } from "./scheduler";
import { planEvents } from "./scheduler";
import { headerOf, implOf, packetTypeLeaves } from "./emitted";
import { GUARD_OPEN, GUARD_RETURN, unwrap } from "./guardChains";

// Guards a creating event's BINDER already makes true (structure 4).
//
// A creating event is run by its scheduler binder, `try_<event>()`, which does not
// search for a candidate: it BUILDS one. It loops over `ND` and skips `Dests`, mints
// a packet and stamps its type and source, reads `des` off the packet, sets `data` to
// the constant, tests that the counter has an entry and computes `sno` from it. Each
// of those statements makes a guard of the event method true, and the method then
// checked the same thing again.
//
// ⚠ DERIVED FROM THE BINDER, NEVER FROM A NAME. scheduler.ts records, at the place a
// binding branch emits its statements, which Event-B clause the statement satisfies
// and which C++ guard it therefore establishes (`Discharge`). This pass removes a
// guard line only when ALL of the following hold, and keeps it otherwise:
//
//   1. the plan is a CREATING event's -- its binder mints a packet;
//   2. the event method has exactly ONE caller in the module, and that caller is its
//      own binder `try_<event>()` (the premise the whole argument rests on: with a
//      second caller the arguments are not built by the binder);
//   3. the method is declared protected or private, so no code outside the class and
//      its subclasses can call it with arguments the binder did not build;
//   4. every `pktOf(p)` its guards read is a packet that binder mints (`ensurePkt`
//      makes it non-null, which is what lets an earlier null test go);
//   5. no binder statement AFTER the establishing one can undo it (a later stamp of
//      the field the guard reads, or any container write);
//   6. the emitted guard is, up to whitespace and outer parentheses, exactly the one
//      the binder's own statement establishes.
//
// What it never touches: the freshness guards (`pkt ∉ dom(F)`, `x ↦ pkt ∉ ndBuff`),
// anything about `floodTbl`, any event without a binder, any event that mints
// nothing. Those are not on the binder's list, so they are not on this pass's.
//
// This is a departure from "every Event-B guard is emitted as a check": the event
// method is no longer self-validating, it relies on being called only from its
// binder. The method says so in a comment, and the reasoning is in
// scratch/ccn_reduction_2026-11-23/phase4/REPORT.md.

export interface RemovedGuard {
  event: string;
  method: string;
  kind: DischargeKind;
  /** The Event-B clause the binder discharged. */
  clause: string;
  /** The C++ guard text that was removed. */
  text: string;
}

const norm = (g: string): string => unwrap(g.replace(/\s+/g, " ")).replace(/\s+/g, "");

// The text of `bool cls::name(...) {` ... its closing `}` line, or null.
function methodRange(cc: string, cls: string, name: string): { start: number; open: number; end: number } | null {
  const re = new RegExp(`^bool ${cls}::${name}\\([^)]*\\)[ \\t]*\\{?[ \\t]*$`, "m");
  const m = re.exec(cc);
  if (!m) return null;
  const end = cc.indexOf("\n}\n", m.index);
  if (end < 0) return null;
  return { start: m.index, open: m.index + m[0].length, end };
}

// Calls of `name(` outside its own definition and outside comments, as offsets.
function callsOf(cc: string, name: string): number[] {
  const out: number[] = [];
  let off = 0;
  for (const line of cc.split("\n")) {
    const code = line.replace(/\/\/.*$/, "");
    const re = new RegExp(`(?<![\\w:])${name}\\(`, "g");
    for (let m = re.exec(code); m; m = re.exec(code)) out.push(off + m.index);
    off += line.length + 1;
  }
  return out;
}

// True unless the nearest access specifier above the declaration is `public:`.
function notPublic(header: string, name: string): boolean {
  const decl = new RegExp(`^\\s*bool ${name}\\(`, "m").exec(header);
  if (!decl) return false;
  const before = header.slice(0, decl.index);
  const spec = [...before.matchAll(/^\s*(public|protected|private):/gm)].pop();
  return spec !== undefined && spec[1] !== "public";
}

const BAILOUT = /^\s*if \(.*\) \{ .*(?:continue|return false);\s*\}\s*$/;

// Could a binder statement after the one that established `d` change what `d.guard` reads?
export function undone(lines: readonly string[], d: Discharge): boolean {
  for (const l of lines.slice(d.after)) {
    // A bail-out (`if (...) { <rollback> continue; }`) runs only when the candidate is
    // abandoned, so its erase never happens on the path that reaches the call.
    if (BAILOUT.test(l)) continue;
    const stamp = /ensurePkt\(\w+\)->set(\w+)\(/.exec(l);
    if (stamp) { if (d.guard.includes(`get${stamp[1]}(`)) return true; continue; }
    if (/\.insert\(|\.erase\(|\]\s*=[^=]/.test(l)) return true;
  }
  return false;
}

export function dischargeBinderGuards(tree: GeneratedTree, model: EncodedMachine, cls: string,
  fields: PacketField[], opts: SchedulerOptions): { tree: GeneratedTree; removed: RemovedGuard[] } {
  const ccFile = implOf(tree), hdrFile = headerOf(tree);
  if (!ccFile || !hdrFile) throw new Error("dischargeBinderGuards: the generated tree has no .cc/.h.");
  let cc = ccFile.content;
  const removed: RemovedGuard[] = [];
  const plans = planEvents(model, cls, cc, fields, packetTypeLeaves(hdrFile.content), opts);

  for (const plan of plans) {
    if (!plan.ok || !plan.method || !plan.mints?.length || !plan.discharges?.length) continue;
    const binder = methodRange(cc, cls, `try_${plan.label}`);
    const ev = methodRange(cc, cls, plan.method);
    if (!binder || !ev) continue;
    // 2. one caller, and it is inside the binder
    const calls = callsOf(cc, plan.method);
    if (calls.length !== 1 || calls[0] < binder.start || calls[0] > binder.end) continue;
    // 3. not callable from outside the class
    if (!notPublic(hdrFile.content, plan.method)) continue;

    // the guard chain at the head of the method
    const lines = cc.slice(ev.open + 1, ev.end).split("\n");   // body lines (open is the end of the `{` line)
    const chain: { at: number; text: string }[] = [];
    for (let i = 0; i < lines.length; i++) {
      const g = GUARD_OPEN.exec(lines[i]);
      if (g && lines[i + 1] === GUARD_RETURN) { chain.push({ at: i, text: g[1] }); i++; continue; }
      if (lines[i].trim() !== "" && !lines[i].trim().startsWith("//")) break;
    }
    // 4. every packet the guards read is one this binder mints
    const reads = new Set(chain.flatMap((c) => [...c.text.matchAll(/pktOf\((\w+)\)/g)].map((m) => m[1])));
    if ([...reads].some((p) => !plan.mints!.includes(p))) continue;

    const dropAt = new Set<number>();
    const taken: { d: Discharge; text: string }[] = [];
    for (const d of plan.discharges) {
      if (undone(plan.lines, d)) continue;                                       // 5.
      const hit = chain.find((c) => !dropAt.has(c.at) && norm(c.text) === norm(d.guard));   // 6.
      if (!hit) continue;
      dropAt.add(hit.at);
      taken.push({ d, text: hit.text });
    }
    if (taken.length === 0) continue;

    const kept = lines.filter((_, i) => !dropAt.has(i) && !dropAt.has(i - 1));
    const note = `    // Established by the binder try_${plan.label}() and so not checked again here: `
      + `${taken.map((t) => t.d.clause).join("; ")}.`;
    const body = [note, ...kept].join("\n");
    cc = cc.slice(0, ev.open + 1) + body + cc.slice(ev.end);
    for (const t of taken)
      removed.push({ event: plan.label, method: plan.method, kind: t.d.kind, clause: t.d.clause, text: t.text });
  }
  return { tree: tree.map((f) => (f === ccFile ? { ...f, content: cc } : f)), removed };
}
