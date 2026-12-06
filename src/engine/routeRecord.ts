// DSR's mark in a model. What sets DSR apart from AODV is that the route travels IN THE
// PACKET, so a model says it is DSR by declaring, for each packet, an indexed
// sequence of nodes:
//
//     X ∈ PKT → (ℕ ⇸ ND)        (→ or ⇸, ℕ or ℕ1)
//     X ∈ PKT ↔ (ℕ × ND)
//
// The name is free; only the type is read. Nothing else in the pattern or in the
// MintRoute and RTMCS models has this type, so no existing project is affected.
//
// ⚠ There is no DSR Event-B model to derive this from: the Final Report indexes a
// per-packet path by n but prints no typing, so this is the tool's own convention.
//
// The declaration SELECTS the protocol and is then removed before generation,
// together with its initialisation: no event reads it, and translating the
// declaration would add an unused packet field to the module. A name an event
// uses is left in place, since removing it would change what the event says.
import type { EbFiles } from "./pipeline";
import type { RawModel } from "./types";

const ARROW = "(?:→|⇸)";
const ROUTE_TYPE = new RegExp(
  `^(\\w+)\\s*∈\\s*PKT\\s*(?:${ARROW}\\s*\\(\\s*(?:ℕ1?)\\s*${ARROW}\\s*ND\\s*\\)`
  + `|↔\\s*\\(\\s*(?:ℕ1?)\\s*×\\s*ND\\s*\\))$`);

/** The names a model declares as a per-packet route record. */
export function routeRecordNames(raw: RawModel): string[] {
  const declarations = [
    ...raw.contexts.flatMap((c) => c.axioms),
    ...raw.machines.flatMap((m) => m.invariants),
  ];
  const names = declarations.map((d) => ROUTE_TYPE.exec(d.text.trim())?.[1]);
  return [...new Set(names.filter((n): n is string => n !== undefined))];
}

/** The files without the route records that no event uses. */
export function withoutRouteRecords(files: EbFiles, raw: RawModel): EbFiles {
  const used = (name: string) => {
    const word = new RegExp(`\\b${name}\\b`);
    return raw.machines.flatMap((m) => m.events)
      .filter((e) => e.label !== "INITIALISATION")
      .some((e) => [...e.guards, ...e.actions].some((c) => word.test(c.text)));
  };
  const names = routeRecordNames(raw).filter((n) => !used(n));
  if (!names.length) return files;
  const drop = names.map((n) => new RegExp(
    `<org\\.eventb\\.core\\.(?:variable|constant|invariant|axiom|action)\\b[^>]*?`
    + `org\\.eventb\\.core\\.(?:identifier="${n}"|(?:predicate|assignment)="[^"]*\\b${n}\\b[^"]*")[^>]*?/>`, "g"));
  return files.map((f) => ({ name: f.name, xml: drop.reduce((xml, re) => xml.replace(re, ""), f.xml) }));
}
