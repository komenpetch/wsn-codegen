import type { GeneratedTree } from "./types";
import { headerOf, implOf } from "./emitted";
import { IMAGE_HELPER } from "./imageRules";

// A helper the module declares but nothing calls is not emitted (structure 4, Phase 6 stage 1: D1).
//
// `relImage` is inserted into the header by insertImageHelper (imageRules.ts) while the packet
// classes are being assembled, which is BEFORE the scheduler and the rule catalog have decided
// whether any statement will call it: the image rules call it for `nbs = R[{x}]` over a pair-set,
// and the scheduler binds a set-valued parameter with it. Whether a call exists is known only once
// the module is finished, so this is the pass that asks, at the end.
//
// The test is the text of the finished module: the helper is dropped only when `relImage(` occurs
// nowhere outside its own definition, in either file. The block removed is the exact text
// insertImageHelper wrote (one constant, imported, so the two cannot drift), and a module whose
// header does not contain that block is returned untouched -- nothing is guessed at.
//
// Structure 4 only (O1): structure 3 and the network-layer modules keep their text. A module with
// a call keeps the helper, which the tests pin with a synthetic call site.

export function dropUnusedImageHelper(tree: GeneratedTree): GeneratedTree {
  const hdr = headerOf(tree);
  const cc = implOf(tree);
  if (!hdr || !cc) return tree;
  // The block alone, not the block plus the line after it: another pass may have inserted its
  // own helper between them (mapOfSets.ts does, and runs first), so the anchor is not next to it.
  const block = `${IMAGE_HELPER}\n`;
  if (!hdr.content.includes(block)) return tree;
  const rest = hdr.content.replace(block, "");
  if (/\brelImage\(/.test(rest) || /\brelImage\(/.test(cc.content)) return tree;
  return tree.map((f) => (f === hdr ? { ...f, content: rest } : f));
}
