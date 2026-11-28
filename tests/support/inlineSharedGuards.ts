import { structureProfile } from "../../src/engine/structure";

// Test support for Phase 6 stage 2 (A1, sharedGuards.ts).
//
// A shared run is a MOVE: the guards leave each event method for a helper that the method calls where the
// guards were. `inlineSharedGuards` undoes that move on the emitted text -- every call is replaced by the
// helper's guards and the helper definitions are dropped -- so a test that reads an event's guards reads
// what the event states, and "A1 is only a move" can be tested as equality with the module built without it.

const DEFINITION = /^\/\/ Guards shared by[^\n]*\n(?:\/\/[^\n]*\n)*bool EbWsn::(sharedGuards_\w+)\([^)]*\) \{\n([\s\S]*?)\n {4}return true;\n\}\n\n?/gm;
const CALL = /^ {4}\/\/ The next \d+ guards are shared with [^\n]*\n {4}if \(!(sharedGuards_\w+)\([^)]*\)\)\n {8}return false;$/gm;

export function inlineSharedGuards(cc: string): string {
  const bodies = new Map<string, string>();
  let text = cc.replace(DEFINITION, (_m, name: string, body: string) => {
    bodies.set(name, body.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"));
    return "";
  });
  text = text.replace(CALL, (_m, name: string) => {
    const body = bodies.get(name);
    if (body === undefined) throw new Error(`inlineSharedGuards: a call to ${name} with no definition.`);
    return body;
  });
  return text;
}

/** The header without the helpers' declarations (and the comment line above each). */
export function withoutSharedDeclarations(h: string): string {
  return h.replace(/^ *\/\/ The Event-B guards [^\n]*\n *bool sharedGuards_\w+\([^)]*\);\n/gm, "");
}

type Flag = "provenChunks" | "eraseEntryHelper" | "inMapOfSetsHelper" | "omitUnusedHelpers" | "sharedGuardRuns" | "binderSkeleton";

/** Run `fn` with some structure-4 profile flags off (restored in `finally`). */
export function withFlagsOff<T>(flags: readonly Flag[], fn: () => T): T {
  const profile = structureProfile(4) as unknown as Record<string, boolean>;
  const saved = flags.map((f) => profile[f]);
  flags.forEach((f) => { profile[f] = false; });
  try { return fn(); } finally { flags.forEach((f, i) => { profile[f] = saved[i]; }); }
}
