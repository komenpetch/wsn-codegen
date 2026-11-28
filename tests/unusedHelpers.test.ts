import { describe, it, expect } from "vitest";
import { dropUnusedImageHelper } from "../src/engine/unusedHelpers";
import { IMAGE_HELPER, IMAGE_HELPER_ANCHOR, insertImageHelper } from "../src/engine/imageRules";
import { mapOfSetsHelpers } from "../src/engine/mapOfSets";
import type { GeneratedTree } from "../src/engine/types";

// Phase 6 stage 1, D1: a helper the module declares but nothing calls is not emitted.

const base = (cc: string): GeneratedTree => insertImageHelper([
  { path: "EbWsn.h", content: `// h\n${IMAGE_HELPER_ANCHOR}\n  return true;\n}\n` },
  { path: "EbWsn.cc", content: cc },
]);
const hh = (t: GeneratedTree) => t.find((f) => f.path.endsWith(".h"))!.content;

describe("dropUnusedImageHelper", () => {
  it("removes the helper when no call to relImage exists", () => {
    const t = base("void f() {}\n");
    expect(hh(t)).toContain("relImage");
    const r = dropUnusedImageHelper(t);
    expect(hh(r)).not.toContain("relImage");
    expect(hh(r)).toBe(`// h\n${IMAGE_HELPER_ANCHOR}\n  return true;\n}\n`);   // exactly the block, nothing else
  });
  it("keeps it when the .cc calls it, in a guard or in a binder", () => {
    expect(hh(dropUnusedImageHelper(base("bool g() { return nbs == relImage(wsnLinks, f); }\n")))).toContain("relImage");
    expect(hh(dropUnusedImageHelper(base("    std::set<Node> nbs = relImage(wsnLinks, f);\n")))).toContain("relImage");
  });
  it("keeps it when the header itself calls it", () => {
    const t = base("void f() {}\n").map((f) => f.path.endsWith(".h")
      ? { ...f, content: f.content + "inline auto use(const R& r) { return relImage(r, 1); }\n" } : f);
    expect(hh(dropUnusedImageHelper(t))).toContain("template<class R> std::set<Node> relImage");
  });
  it("a name that merely contains relImage is not a call", () => {
    expect(hh(dropUnusedImageHelper(base("void f() { myrelImage(1); }\n")))).not.toContain("std::set<Node> relImage");
  });
  it("a name that merely contains relImage in the header is not a call either", () => {
    const t = base("void f() {}\n").map((f) => f.path.endsWith(".h")
      ? { ...f, content: f.content + "inline void g() { myrelImage(1); }\n" } : f);
    expect(hh(dropUnusedImageHelper(t))).not.toContain("std::set<Node> relImage");
  });
  it("a module with no helper is returned untouched", () => {
    const t: GeneratedTree = [{ path: "EbWsn.h", content: "x\n" }, { path: "EbWsn.cc", content: "y\n" }];
    expect(dropUnusedImageHelper(t)).toBe(t);
  });
  it("still removes it when another pass has inserted its own helper between it and the anchor", () => {
    const withMap = mapOfSetsHelpers(base("    A[k].erase(v); if (A[k].empty()) A.erase(k);\n")).tree;
    expect(hh(withMap)).toContain("eraseEntry");
    const r = hh(dropUnusedImageHelper(withMap));
    expect(r).not.toContain("relImage");
    expect(r).toContain("eraseEntry");          // the other helper is not touched
    expect(r).toContain(IMAGE_HELPER_ANCHOR);
  });
  it("leaves the helper's text one constant, so what is inserted is what is removed", () => {
    expect(hh(base("void f() {}\n"))).toContain(`${IMAGE_HELPER}\n${IMAGE_HELPER_ANCHOR}`);
  });
});
