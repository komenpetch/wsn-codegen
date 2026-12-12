// The routing decisions of MintRoute, AODV and DSR are not in the Event-B model, so
// no translation rule can produce them. The generator stores them
// (src/assets/protocol-logic/*.json, built from existing implementations -- each
// block states its origin) and adds the one that matches the detected routing to the
// structure-4 module. Nothing here is translated, and nobody is asked to choose:
// the routing is read off the model (logicRoutingOf), and a model that names no
// destination gets none.
//
// Each hunk is anchored on generated lines: `before` + `remove` must occur exactly
// once, otherwise the module is refused rather than spliced in the wrong place.
import flooding from "../assets/protocol-logic/flooding.json";
import aodv from "../assets/protocol-logic/aodv.json";
import dsr from "../assets/protocol-logic/dsr.json";
import type { GeneratedTree } from "./types";
import type { RoutingStyle } from "./routing";

interface Hunk { before: string[]; remove: string[]; add: string[] }
interface Asset { label: string; files: Record<string, Hunk[]> }

const ASSETS: Record<RoutingStyle, Asset> = { flooding, aodv, dsr };
// The module name the stored blocks were written under.
const STORED_NAME = "EbWsn";

function splice(content: string, hunks: Hunk[], refuse: (anchor: string) => Error): string {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(eol);
  // every anchor is located in the unchanged text, then spliced from the bottom up
  const spots = hunks.map((h) => {
    const anchor = [...h.before, ...h.remove];
    const at: number[] = [];
    for (let i = 0; i + anchor.length <= lines.length; i++)
      if (anchor.every((l, k) => lines[i + k] === l)) at.push(i);
    if (at.length !== 1) throw refuse(anchor[0]);
    return { start: at[0] + h.before.length, count: h.remove.length, add: h.add };
  });
  for (const s of spots.sort((a, b) => b.start - a.start)) lines.splice(s.start, s.count, ...s.add);
  return lines.join(eol);
}

export function installProtocolLogic(tree: GeneratedTree, outputName: string,
  routing: RoutingStyle): GeneratedTree {
  const asset = ASSETS[routing];
  const named = (lines: string[]) => lines.map((l) => l
    .replaceAll(STORED_NAME, () => outputName)
    .replaceAll(STORED_NAME.toLowerCase(), () => outputName.toLowerCase()));
  return tree.map((f) => {
    const hunks = asset.files[f.path.slice(f.path.lastIndexOf(".") + 1)];
    if (!hunks) return f;
    const mine = hunks.map((h) => ({ before: named(h.before), remove: named(h.remove), add: named(h.add) }));
    return { ...f, content: splice(f.content, mine, (anchor) => new Error(
      `The stored ${asset.label} logic does not fit this model's module: the generated ${f.path} `
      + `has no single place for "${anchor.trim()}". Generate without it (--no-logic).`)) };
  });
}
