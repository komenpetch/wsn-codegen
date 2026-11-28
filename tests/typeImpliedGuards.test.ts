import { describe, it, expect } from "vitest";
import { simplifyGuardText, typeFactsOf } from "../src/engine/guardChains";
import { accumulateAnyText } from "../src/engine/anyAccumulate";

// C. `type(pkt) ∈ CONTROL` beside `type(pkt) = ROUTE`: the partition puts ROUTE in
// CONTROL, so the equality implies the membership. The facts come from the emitted
// header (enum and set), never from a name.
const HEADER = `enum class PktType {\n    DATA = 0,\n    ROUTE = 1,\n    BEACON = 2,\n};\ninline std::set<int> CONTROL = {1, 2};\ninline std::set<int> OTHER = {2};\n`;
const facts = typeFactsOf(HEADER);
const guard = (g: string) => `    if (!(${g}))\n        return false;\n`;
const method = (...gs: string[]) => `bool EbWsn::e(Node x, PktId pkt) {\n${gs.map(guard).join("")}    return true;\n}\n`;
const MEMBER = "((CONTROL.count(static_cast<int>(pktOf(pkt)->getType())) > 0))";
const LEAF = "((pktOf(pkt)->getType() == PktType::ROUTE))";
const guards = (t: string) => [...t.matchAll(/if \(!\((.*)\)\)\n {8}return false;/g)].map((m) => m[1]);
const run = (...gs: string[]) => simplifyGuardText(method(...gs), facts);

describe("typeFactsOf", () => {
  it("reads the enum values and the set elements off the header", () => {
    expect([...facts.leaf]).toEqual([["DATA", 0], ["ROUTE", 1], ["BEACON", 2]]);
    expect([...(facts.sets.get("CONTROL") ?? [])]).toEqual([1, 2]);
  });
});

describe("C: a membership the leaf equality implies", () => {
  it("drops the membership guard when the equality comes after it", () => {
    const r = run(MEMBER, LEAF);
    expect(guards(r.text)).toEqual([LEAF]);
    expect(r.removed.map((x) => x.kind)).toEqual(["member"]);
  });
  it("drops it when the equality comes before it", () => {
    expect(guards(run(LEAF, MEMBER).text)).toEqual([LEAF]);
  });
  it("keeps the membership when the leaf is not in that set", () => {
    const other = "((OTHER.count(static_cast<int>(pktOf(pkt)->getType())) > 0))";
    expect(guards(run(other, LEAF).text)).toEqual([other, LEAF]);
  });
  it("keeps the membership when there is no equality in the chain", () => {
    expect(guards(run(MEMBER).text)).toEqual([MEMBER]);
  });
  it("keeps it when the equality is for another packet", () => {
    const leafOther = "((pktOf(q)->getType() == PktType::ROUTE))";
    expect(guards(run(MEMBER, leafOther).text)).toEqual([MEMBER, leafOther]);
  });
  it("keeps it when the equality only holds under ||", () => {
    const either = "((pktOf(pkt)->getType() == PktType::ROUTE || x == 1))";
    expect(guards(run(MEMBER, either).text)).toEqual([MEMBER, either]);
  });
  it("keeps a DATA equality from implying CONTROL membership", () => {
    const data = "((pktOf(pkt)->getType() == PktType::DATA))";
    expect(guards(run(MEMBER, data).text)).toEqual([MEMBER, data]);
  });
  it("removes the guard whole: the method keeps the other guard and its return, nothing else", () => {
    expect(run(MEMBER, LEAF).text).toBe(method(LEAF));
  });
  it("does nothing without facts", () => {
    expect(guards(simplifyGuardText(method(MEMBER, LEAF)).text)).toEqual([MEMBER, LEAF]);
  });
  it("is idempotent", () => {
    const once = run(MEMBER, LEAF).text;
    expect(simplifyGuardText(once, facts).removed).toEqual([]);
  });
});

describe("accumulateAny: `if (f()) _any = true;` -> `_any |= f();`", () => {
  const sample = [
    "        bool _any = false;",
    "        if (try_a()) _any = true;",
    "        if ([&]() -> bool {",
    "            return g();",
    "        }()) _any = true;",
    "        if (!_any) break;",
  ].join("\n");
  it("rewrites single-line and lambda forms, keeping order and the fixpoint test", () => {
    const r = accumulateAnyText(sample);
    expect(r.rewritten).toBe(2);
    expect(r.text.split("\n")).toEqual([
      "        bool _any = false;",
      "        _any |= try_a();",
      "        _any |= [&]() -> bool {",
      "            return g();",
      "        }();",
      "        if (!_any) break;",
    ]);
  });
  it("leaves `fired = true` and other conditionals alone", () => {
    const other = "    if (try_a()) fired = true;\n    if (x) _other = true;";
    expect(accumulateAnyText(other)).toEqual({ text: other, rewritten: 0 });
  });
  it("rewrites only a plain call, not a compound condition", () => {
    const compound = "        if (try_a() && ready) _any = true;";
    expect(accumulateAnyText(compound)).toEqual({ text: compound, rewritten: 0 });
  });
  it("refuses an unpaired lambda end", () => {
    expect(() => accumulateAnyText("        if ([&]() -> bool {\n            return g();\n        }")).toThrow();
  });
});
