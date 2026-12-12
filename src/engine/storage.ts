// How a variable is stored, and the C++ for each operation on it.
//
// The catalogue rules (rules.ts) say WHAT a clause does -- read, test, write,
// remove. This module says HOW that is written for the variable's storage, so a
// packet field or a table with a two-part key needs no rules of its own.
import type { EncodedMachine, EncodingForm } from "./types";
import { memberTest, parseSetExpr, type Carriers } from "./setExpr";
import { getterOf, liveSetOf, setterOf, type PacketField } from "./packetModel";
import type { PairKeyedVar } from "./pairKeyed";

/** A function's argument: one name, or the two names of a maplet (`y ↦ x`). */
export interface Key { a: string; b?: string }
export type Op = "∈" | "∉";

/** What a network module knows about its storage. Absent for the application layer. */
export interface StoreInfo {
  checked: boolean;          // test the domain before reading
  carriers: Carriers;        // membership in one is a typing statement
  fields: PacketField[];     // attributes carried on the packet, not in a map
  tags: string[];            // the packet types `type(p)` can name
  pairKeyed: PairKeyedVar[]; // functions whose key is a maplet
}

/** `null` from any method means "not translatable for this storage". */
export interface Storage {
  eq(y: string, k: Key, neg: boolean): string | null;        // y = F(k), y ≠ F(k)
  is(k: Key, v: string, neg: boolean): string | null;        // F(k) = v, F(k) ≠ v
  valueIn(k: Key, set: string, op: Op): string | null;       // F(k) ∈ S
  dom(k: Key, op: Op): string | null;                        // k ∈ dom(F)
  maplet(k: Key, v: string, op: Op): string | null;          // k ↦ v ∈ F
  put(k: Key, v: string): string | null;                     // F(k) ≔ v, F ≔ F <+ {k ↦ v}
  add(k: Key, v: string): string | null;                     // F ≔ F ∪ {k ↦ v}
  removePair(k: Key, v: string): string | null;              // F ≔ F ∖ {k ↦ v}
  image(y: string, k: Key): string | null;                   // y = ran({k} ◁ F)
  ran(x: string, op: Op): string | null;                     // x ∈ ran(R)
  minus(x: string, other: string): string | null;            // x ∈ A ∖ B
  fill(domain: string, value: string): string | null;        // f ≔ D × {v}
  remove(k: Key): string | null;                             // F ≔ {k} ⩤ F
  offset(y: string, k: Key, op: string, n: string): string | null;  // y = F(k) ± n
  offsetFrom(y: string, q: string, qop: string, k: Key, op: string, n: string): string | null;  // y = q ± F(k) ± n
  bump(k: Key, op: string, n: string): string | null;        // F(k) ≔ F(k) ± n
}
export type Store = (name: string) => Storage;

/**
 * A std::set, std::map, set of pairs or map of sets, chosen by EncodingForm.
 *
 * `info` is set for a network module: there a guard becomes one statement in a
 * sequence, so a read tests the domain first (`.at` THROWS on a missing key, and
 * the guard that establishes `k ∈ dom(f)` may be written after the read). For a
 * partial function an application outside the domain has no value, so `false` is
 * the faithful answer. The application layer keeps the plain reads.
 */
class Container implements Storage {
  protected readonly name: string;
  private readonly enc: (id: string) => EncodingForm | undefined;
  private readonly info: StoreInfo | undefined;
  constructor(name: string, enc: (id: string) => EncodingForm | undefined, info?: StoreInfo) {
    this.name = name; this.enc = enc; this.info = info;
  }
  private get form() { return this.enc(this.name); }
  protected get checked() { return this.info?.checked === true; }

  // `x ∈ <set expression>`, pushed to the leaves (setExpr.ts).
  private member(x: string, expr: string, op: Op) {
    const e = parseSetExpr(expr);
    const test = e && memberTest({ kind: "scalar", x }, e, this.enc, this.info!.carriers);
    if (!test) return null;
    return op === "∈" ? test : `!(${test})`;
  }

  eq(y: string, k: Key, neg: boolean) {
    if (k.b !== undefined) return null;
    if (neg) return null;
    const read = `${y} == ${this.name}.at(${k.a})`;
    return this.checked ? `(${this.name}.count(${k.a}) > 0 && ${read})` : read;
  }
  is(k: Key, v: string, neg: boolean) {
    const read = `${this.name}.at(${k.a}) ${neg ? "!=" : "=="} ${v}`;
    if (this.checked) return `(${this.name}.count(${k.a}) > 0 && ${read})`;
    return neg ? null : read;
  }
  valueIn(k: Key, set: string, op: Op) {
    const test = `${set}.count(${this.name}.at(${k.a})) ${op === "∈" ? "> 0" : "== 0"}`;
    if (!this.checked) return test;
    return op === "∈" ? `(${this.name}.count(${k.a}) > 0 && ${test})` : `(${this.name}.count(${k.a}) == 0 || ${test})`;
  }
  dom(k: Key, op: Op) {
    if (k.b !== undefined) return null;
    if (this.checked) return this.member(k.a, `dom(${this.name})`, op);
    if (this.form === "pair-set") return op === "∈" ? `inDom(${this.name}, ${k.a})` : `!inDom(${this.name}, ${k.a})`;
    return `${this.name}.count(${k.a}) ${op === "∈" ? "> 0" : "== 0"}`;
  }
  ran(x: string, op: Op) {
    if (this.checked) return this.member(x, `ran(${this.name})`, op);
    return op === "∈" ? `inRan(${this.name}, ${x})` : `!inRan(${this.name}, ${x})`;
  }
  minus(x: string, other: string) {
    if (this.checked) return this.member(x, `${this.name} ∖ ${other}`, "∈");
    return `(${this.name}.count(${x}) > 0 && ${other}.count(${x}) == 0)`;
  }
  // In a network module a node-keyed product is realised per node at
  // INITSTAGE_LAST by the identity binding (ND is empty when a constructor
  // runs), and a packet-keyed one is the chunk's own initialiser.
  fill(domain: string, value: string) {
    return this.checked ? null : `for (int _n : ${domain}) ${this.name}[_n] = ${value};`;
  }
  maplet(k: Key, v: string, op: Op) {
    if (k.b !== undefined) return null;
    const R = this.name, hit = op === "∈";
    if (this.checked && this.form === "map-of-sets")
      return hit ? `(${R}.count(${k.a}) > 0 && ${R}.at(${k.a}).count(${v}) > 0)`
                 : `(${R}.count(${k.a}) == 0 || ${R}.at(${k.a}).count(${v}) == 0)`;
    if (this.checked && this.form === "function")
      return hit ? `(${R}.count(${k.a}) > 0 && ${R}.at(${k.a}) == ${v})`
                 : `(${R}.count(${k.a}) == 0 || ${R}.at(${k.a}) != ${v})`;
    return `${R}.count({${k.a}, ${v}}) ${hit ? "> 0" : "== 0"}`;
  }
  remove(k: Key) {
    // On a set of pairs the same operator drops every pair starting with k: a
    // different operation, which no model writes, so it is refused.
    return this.form === "function" || this.form === "map-of-sets" ? `${this.name}.erase(${k.a});` : null;
  }
  // No model writes this form on a single-key variable, so it is refused.
  offsetFrom(y: string, q: string, qop: string, k: Key, op: string, n: string): string | null {
    void [y, q, qop, k, op, n]; return null;
  }
  offset(y: string, k: Key, op: string, n: string) {
    const read = `${y} == ${this.name}.at(${k.a}) ${op} ${n}`;
    return this.checked ? `(${this.name}.count(${k.a}) > 0 && ${read})` : read;
  }
  bump(k: Key, op: string, n: string): string | null { return `${this.name}[${k.a}] ${op}= ${n};`; }
  put(k: Key, v: string) { return k.b === undefined ? `${this.name}[${k.a}] = ${v};` : null; }
  add(k: Key, v: string) {
    if (k.b !== undefined) return null;
    if (this.form === "function") return this.put(k, v);
    if (this.form === "map-of-sets") return `${this.name}[${k.a}].insert(${v});`;
    return `${this.name}.insert({${k.a}, ${v}});`;
  }
  removePair(k: Key, v: string) {
    const R = this.name;
    if (this.form === "map-of-sets") return `${R}[${k.a}].erase(${v}); if (${R}[${k.a}].empty()) ${R}.erase(${k.a});`;
    // A function is a map keyed by `k`, so removing the maplet erases the key --
    // but only when it currently maps to `v`: set-minus removes nothing otherwise.
    if (this.form === "function")
      return `if (auto it = ${R}.find(${k.a}); it != ${R}.end() && it->second == ${v}) ${R}.erase(it);`;
    return `${R}.erase({${k.a}, ${v}});`;
  }
  // Domain-checked: `.at` THROWS on a missing key, and a guard is a conjunct
  // that may be written before whatever establishes `k ∈ dom(M)`.
  image(y: string, k: Key) { return `(${this.name}.count(${k.a}) > 0 && ${y} == ${this.name}.at(${k.a}))`; }
}

// `pktOf` returns nullptr for an id this node does not hold, and a guard is
// exactly where that happens, so every read off a chunk is null-checked.
const held = (p: string) => `pktOf(${p}) != nullptr`;

/**
 * An attribute carried ON the packet: its value is a member of the chunk, reached
 * through the module's packet store, and its domain is the field's own `live_`
 * set (a TOTAL field has none: every chunk carries it).
 *
 * ⚠ Every write must land here and not in a map of the same name. Two storages
 * for one variable is silent: the map compiles, the receiver reads the chunk and
 * sees nothing.
 */
class PacketAttribute extends Container {
  private readonly f: PacketField;
  constructor(f: PacketField, enc: (id: string) => EncodingForm | undefined, info: StoreInfo) {
    super(f.ebName, enc, info);
    this.f = f;
  }
  private read(p: string) { return `pktOf(${p})->${getterOf(this.f)}()`; }
  private write(p: string, v: string) {
    return `ensurePkt(${p})->${setterOf(this.f)}(${v});`
      + (this.f.total ? "" : ` ${liveSetOf(this.f)}.insert(${p});`);
  }
  // `p ∈ dom(F) ∧ F(p) = v`. The store and the domain set are separate, so the
  // null check stays even for a partial field.
  private graph(p: string, v: string) {
    const dom = this.f.total ? "" : `${liveSetOf(this.f)}.count(${p}) > 0 && `;
    return `(${dom}${held(p)} && ${this.read(p)} == ${v})`;
  }

  eq(y: string, k: Key, neg: boolean) { return `${y} ${neg ? "!=" : "=="} ${this.read(k.a)}`; }
  image(y: string, k: Key) { return `(${held(k.a)} && ${y} == ${this.read(k.a)})`; }
  offset(y: string, k: Key, op: string, n: string) { return `(${held(k.a)} && ${y} == ${this.read(k.a)} ${op} ${n})`; }
  put(k: Key, v: string) { return this.write(k.a, v); }
  add(k: Key, v: string) { return this.write(k.a, v); }
  dom(k: Key, op: Op) {
    const inside = op === "∈";
    if (this.f.total) return inside ? "true" : "false";
    return `${liveSetOf(this.f)}.count(${k.a}) ${inside ? "> 0" : "== 0"}`;
  }
  // A total function's domain cannot shrink, so removing from it writes nothing.
  remove(k: Key) { return this.f.total ? "" : `${liveSetOf(this.f)}.erase(${k.a});`; }
  removePair(k: Key, v: string) {
    if (this.f.total) return "";
    const live = liveSetOf(this.f);
    return `if (${live}.count(${k.a}) > 0 && ${held(k.a)} && ${this.read(k.a)} == ${v}) ${live}.erase(${k.a});`;
  }
  maplet(k: Key, v: string, op: Op) {
    const has = this.graph(k.a, v);
    return op === "∈" ? has : `!${has}`;
  }
}

/**
 * `type(p)`, the packet's discriminator. The context declares `type ∈ PKT → TYPE`,
 * so a map of that name exists too, but only the creating node ever fills it: a
 * received packet has a chunk and no map entry. So the chunk is read. Anything
 * that is not a type test is left to the map.
 */
class PacketType extends Container {
  private readonly tags: string[];
  constructor(enc: (id: string) => EncodingForm | undefined, info: StoreInfo) {
    super("type", enc, info);
    this.tags = info.tags;
  }
  is(k: Key, v: string, neg: boolean) {
    if (!this.tags.includes(v)) return super.is(k, v, neg);
    return `(${held(k.a)} && pktOf(${k.a})->getType() ${neg ? "!=" : "=="} PktType::${v})`;
  }
  valueIn(k: Key, set: string, op: Op) {
    const test = `${set}.count(static_cast<int>(pktOf(${k.a})->getType())) > 0`;
    return op === "∈" ? `(${held(k.a)} && ${test})` : `(${held(k.a)} && !(${test}))`;
  }
}

/**
 * A function whose DOMAIN is a relation, so its key is a maplet:
 * `lastSeqno ∈ neighbourTbl → ℕ` is one number per pair, a
 * `std::map<std::pair<A, B>, V>` (pairKeyed.ts redeclares the member).
 * Reads are domain-checked: a guard may be written before the one that
 * licenses the read. An operation given a one-name key is refused.
 */
class PairTable extends Container {
  private key(k: Key) { return `{${k.a}, ${k.b}}`; }
  private has(k: Key) { return `${this.name}.count(${this.key(k)}) > 0`; }
  private at(k: Key) { return `${this.name}.at(${this.key(k)})`; }
  private paired<T>(k: Key, cpp: () => T) { return k.b === undefined ? null : cpp(); }

  eq(y: string, k: Key, neg: boolean) {
    return neg ? null : this.paired(k, () => `(${this.has(k)} && ${y} == ${this.at(k)})`);
  }
  dom(k: Key, op: Op) {
    return this.paired(k, () => op === "∈" ? this.has(k) : `${this.name}.count(${this.key(k)}) == 0`);
  }
  // The maplet in the function's GRAPH: the key is present and holds the value.
  maplet(k: Key, v: string, op: Op) {
    return this.paired(k, () => {
      const test = `(${this.has(k)} && ${this.at(k)} == ${v})`;
      return op === "∈" ? test : `!${test}`;
    });
  }
  put(k: Key, v: string) { return this.paired(k, () => `${this.name}[${this.key(k)}] = ${v};`); }
  add(k: Key, v: string) { return this.put(k, v); }
  bump(k: Key, op: string, n: string) {
    return this.paired(k, () => `${this.name}[${this.key(k)}] = ${this.at(k)} ${op} ${n};`);
  }
  offsetFrom(y: string, q: string, qop: string, k: Key, op: string, n: string) {
    return this.paired(k, () => `(${this.has(k)} && ${y} == ${q} ${qop} ${this.at(k)} ${op} ${n})`);
  }
}

/** The store of a model with nothing but its encodings (the application layer). */
export const plainStore = (enc: (id: string) => EncodingForm | undefined): Store =>
  (name) => new Container(name, enc);

export const storeFor = (model: EncodedMachine): Store => {
  const enc = (id: string) => model.encodings.get(id);
  const info = model.storage;
  return (name) => {
    const field = info?.fields.find((f) => f.ebName === name);
    if (field) return new PacketAttribute(field, enc, info!);
    if (name === "type" && info && info.tags.length > 0) return new PacketType(enc, info);
    if (info?.pairKeyed.some((v) => v.name === name)) return new PairTable(name, enc, info);
    return new Container(name, enc, info);
  };
};
