import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { convertBinder, helperText, FIRED_MEMBER } from "../src/engine/binderSkeleton";

// Phase 6 stage 3, B3: what the converted binder DOES, by running it. The binder text is the scheduler's own;
// the converted text is what convertBinder writes from it. Both are compiled into one C++ program with fake
// events and run, step after step, on EVERY small state: an empty relation, one candidate, several, none that
// fires, and the repeated processing the scheduler does (call the binder again until nothing fires). At each
// step the two must agree on the result, on every candidate the event was tried on and in what order, on the
// relation afterwards and on the counters.
//
// Needs a C++ compiler (g++, clang++, $CXX, or OMNeT++'s clang under $OMNETPP_ROOT); skipped, not failed, where there is none.

const candidates = [process.env.CXX, "g++", "clang++", (process.env.OMNETPP_ROOT ? `${process.env.OMNETPP_ROOT}/tools/win32.x86_64/clang64/bin/clang++.exe` : undefined)]
  .filter((c): c is string => !!c);
const compiler = candidates.find((c) => {
  const env = { ...process.env, PATH: `${dirname(c)}${delimiter}${process.env.PATH ?? ""}` };
  return spawnSync(c, ["--version"], { env }).status === 0;
});

const COMMON = `
#include <set>
#include <map>
#include <string>
#include <vector>
#include <cstdio>
typedef int Node;
typedef int PktId;
${helperText("forEachPair")}
${helperText("forEachKey")}
${helperText("forEachMember")}
struct Chunk { int fwdr; int getFwdrAddr() const { return fwdr; } };
`;

function run(name: string, program: string): string {
  if (!compiler) throw new Error("no compiler");
  const dir = mkdtempSync(join(tmpdir(), "b3-"));
  const src = join(dir, `${name}.cc`), exe = join(dir, process.platform === "win32" ? `${name}.exe` : name);
  writeFileSync(src, program);
  const env = { ...process.env, PATH: `${dirname(compiler)}${delimiter}${process.env.PATH ?? ""}` };
  const c = spawnSync(compiler, ["-std=c++17", "-O1", "-o", exe, src], { env, encoding: "utf8" });
  if (c.status !== 0 || !existsSync(exe)) throw new Error(`${name} did not compile:\n${c.stderr}`);
  const r = spawnSync(exe, [], { env, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${name} reported a difference:\n${r.stdout}`);
  return r.stdout;
}

const lines = (t: string) => t.split("\n");
const converted = (binder: string) => {
  const r = convertBinder(lines(binder), "        ");
  if (!r) throw new Error("the binder was not converted");
  return r.lines.join("\n");
};

// One Env per case: the old and the new binder are members of the same struct, so both see the same names.
const harness = (members: string, oldBinder: string, newBinder: string, body: string) => `${COMMON}
struct Env {
${members}
    std::map<std::string, long> firedCount;
    std::vector<std::string> log;
${FIRED_MEMBER}
    Chunk *pktOf(PktId p) { return store.count(p) ? store[p] : nullptr; }
    bool try_old() {
${oldBinder}
    }
    bool try_new() {
${newBinder}
    }
};
static Chunk chunks[8] = {{0}, {1}, {0}, {1}, {0}, {1}, {0}, {1}};
int main() {
    long cases = 0, steps = 0, fires = 0, empties = 0, bad = 0;
${body}
    std::printf("cases=%ld steps=%ld fires=%ld DIFFERENCES=%ld\\n", cases, steps, fires, bad);
    return bad ? 1 : 0;
}
`;

// the repeated processing every case shares: call the old and the new binder on copies until nothing fires
const REPEAT = `
        Env a = s, b = s;
        cases++;
        for (int step = 0; step < 24; step++) {
            bool ra = a.try_old(), rb = b.try_new();
            steps++; if (ra) fires++;
            if (ra != rb || a.log != b.log || a.firedCount != b.firedCount || !same(a, b)) { bad++; break; }
            if (!ra) break;
        }
`;

// Each test compiles a C++ program and runs it (1.4 to 2.6 s on a quiet machine). The default 5 s limit failed
// once in a full-suite run on a loaded machine (freeze audit 2026-11-24, not reproduced in 15 further runs),
// so the limit is raised; the programs themselves are unchanged.
describe.skipIf(!compiler)("the converted binder does what the loop did, on every small state", { timeout: 120_000 }, () => {
  it("a pair-set binder with a filter and a read (send_down): empty, one, several, none that fires, repeated", () => {
    const old = `    for (auto& _pr_x_pkt : sentDown) {
    Node x = _pr_x_pkt.first;
    PktId pkt = _pr_x_pkt.second;
    if (pktStore.count(pkt) == 0) { continue; }
    int fwdr = pktOf(pkt)->getFwdrAddr();
    if (sendDown(x, pkt, fwdr, data)) { firedCount["send_down"]++; return true; }
    }
    return false;`;
    const members = `    std::set<std::pair<Node, PktId>> sentDown; std::map<PktId, Chunk*> pktStore, store; int data = 7; int mask = 0;
    bool sendDown(Node x, PktId pkt, int fwdr, int d) {
        log.push_back("sendDown " + std::to_string(x) + " " + std::to_string(pkt) + " " + std::to_string(fwdr) + " " + std::to_string(d));
        if (!((mask >> pkt) & 1)) return false;
        sentDown.erase({x, pkt}); return true;
    }`;
    const out = run("pair", harness(members, old, converted(old), `
    auto same = [](Env &a, Env &b) { return a.sentDown == b.sentDown; };
    for (int rel = 0; rel < 64; rel++) for (int st = 0; st < 8; st++) for (int mask = 0; mask < 8; mask++) {
        Env s; s.mask = mask;
        for (int k = 0; k < 6; k++) if ((rel >> k) & 1) s.sentDown.insert({k / 3, k % 3});
        for (int p = 0; p < 3; p++) if ((st >> p) & 1) { s.pktStore[p] = &chunks[p]; s.store[p] = &chunks[p]; }
${REPEAT}
    }
    (void)empties;`));
    expect(out).toMatch(/DIFFERENCES=0/);
    expect(out).toMatch(/cases=4096 /);
    expect(Number(/fires=(\d+)/.exec(out)![1])).toBeGreaterThan(0);          // the cases do fire events
  });

  it("a registry binder (final_tx_pkt): empty registry, one packet, several, none fires, repeated", () => {
    const old = `    for (auto& _e_pkt : pktStore) {
    PktId pkt = _e_pkt.first;
    if (final_tx_pkt(pkt)) { firedCount["final_tx_pkt"]++; return true; }
    }
    return false;`;
    const members = `    std::map<PktId, Chunk*> pktStore, store; int mask = 0;
    bool final_tx_pkt(PktId pkt) {
        log.push_back("final " + std::to_string(pkt));
        if (!((mask >> pkt) & 1)) return false;
        pktStore.erase(pkt); return true;
    }`;
    const out = run("key", harness(members, old, converted(old), `
    auto same = [](Env &a, Env &b) { return a.pktStore == b.pktStore; };
    for (int st = 0; st < 16; st++) for (int mask = 0; mask < 16; mask++) {
        Env s; s.mask = mask;
        for (int p = 0; p < 4; p++) if ((st >> p) & 1) s.pktStore[p] = &chunks[p];
${REPEAT}
    }`));
    expect(out).toMatch(/DIFFERENCES=0/);
    expect(out).toMatch(/cases=256 /);
  });

  it("a map-of-sets binder (receive_controlPkt): the event erases a member and its key when empty", () => {
    const old = `    for (auto& _ms_pkt_nb : ctlNeighbours) {
    PktId pkt = _ms_pkt_nb.first;
    for (Node nb : _ms_pkt_nb.second) {
    if (pktStore.count(pkt) == 0) { continue; }
    Node f = deliveredBy.count(pkt) > 0 ? deliveredBy.at(pkt) : pktOf(pkt)->getFwdrAddr();
    if (receive_controlPkt(nb, pkt, f)) { firedCount["receive_controlPkt"]++; return true; }
    }
    }
    return false;`;
    const members = `    std::map<PktId, std::set<Node>> ctlNeighbours; std::map<PktId, Chunk*> pktStore, store; std::map<PktId, Node> deliveredBy; int mask = 0;
    bool receive_controlPkt(Node nb, PktId pkt, Node f) {
        log.push_back("receive " + std::to_string(nb) + " " + std::to_string(pkt) + " " + std::to_string(f));
        if (!((mask >> nb) & 1)) return false;
        ctlNeighbours[pkt].erase(nb); if (ctlNeighbours[pkt].empty()) ctlNeighbours.erase(pkt); return true;
    }`;
    const out = run("mapset", harness(members, old, converted(old), `
    auto same = [](Env &a, Env &b) { return a.ctlNeighbours == b.ctlNeighbours; };
    for (int c0 = 0; c0 < 9; c0++) for (int c1 = 0; c1 < 9; c1++) for (int st = 0; st < 4; st++) for (int dv = 0; dv < 4; dv++) for (int mask = 0; mask < 8; mask++) {
        Env s; s.mask = mask;
        int code[2] = {c0, c1};
        for (int p = 0; p < 2; p++) if (code[p] > 0) { auto &set = s.ctlNeighbours[p]; for (int n = 0; n < 3; n++) if (((code[p] - 1) >> n) & 1) set.insert(n); }
        for (int p = 0; p < 2; p++) { if ((st >> p) & 1) { s.pktStore[p] = &chunks[p]; s.store[p] = &chunks[p]; } if ((dv >> p) & 1) s.deliveredBy[p] = 2; }
${REPEAT}
    }`));
    expect(out).toMatch(/DIFFERENCES=0/);
    expect(out).toMatch(/cases=10368 /);
  });

  it("a converted loop around a loop that stays (update_nbr): the inner continue, the inner fire and the final false", () => {
    const old = `    for (auto& _pr_x_y : updateNbrs) {
    Node x = _pr_x_y.first;
    Node y = _pr_x_y.second;
    for (auto& _pf_pkt : pktStore) {
    if (_pf_pkt.second == nullptr || _pf_pkt.second->getFwdrAddr() != x) continue;
    int pkt = _pf_pkt.first;
    if (lastSeqno.count({y, x}) == 0) { continue; }
    if (updateNbrCounters(x, y, pkt)) { firedCount["update_nbr"]++; return true; }
    }
    }
    return false;`;
    const members = `    std::set<std::pair<Node, Node>> updateNbrs, lastSeqno; std::map<PktId, Chunk*> pktStore, store; int mask = 0;
    bool updateNbrCounters(Node x, Node y, PktId pkt) {
        log.push_back("update " + std::to_string(x) + " " + std::to_string(y) + " " + std::to_string(pkt));
        if (!((mask >> pkt) & 1)) return false;
        updateNbrs.erase({x, y}); return true;
    }`;
    const out = run("nested", harness(members, old, converted(old), `
    static Chunk none = {9};
    auto same = [](Env &a, Env &b) { return a.updateNbrs == b.updateNbrs; };
    for (int un = 0; un < 16; un++) for (int ls = 0; ls < 16; ls++) for (int p0 = 0; p0 < 4; p0++) for (int p1 = 0; p1 < 4; p1++) for (int mask = 0; mask < 4; mask++) {
        Env s; s.mask = mask;
        for (int k = 0; k < 4; k++) { if ((un >> k) & 1) s.updateNbrs.insert({k / 2, k % 2}); if ((ls >> k) & 1) s.lastSeqno.insert({k / 2, k % 2}); }
        int code[2] = {p0, p1};
        for (int p = 0; p < 2; p++) { if (code[p] == 1) s.pktStore[p] = nullptr; else if (code[p] > 1) s.pktStore[p] = &chunks[code[p] - 2]; }
${REPEAT}
    }
    (void)none;`));
    expect(out).toMatch(/DIFFERENCES=0/);
    expect(out).toMatch(/cases=16384 /);
  });

  it("the instrument can see a wrong binder: a conversion that fires the event on every candidate is reported", () => {
    const old = `    for (auto& _e_pkt : pktStore) {
    PktId pkt = _e_pkt.first;
    if (final_tx_pkt(pkt)) { firedCount["final_tx_pkt"]++; return true; }
    }
    return false;`;
    // wrong on purpose: counts the event even when it did not fire
    const wrong = converted(old).replace('fired("final_tx_pkt", final_tx_pkt(pkt))', 'fired("final_tx_pkt", (final_tx_pkt(pkt), true))');
    const members = `    std::map<PktId, Chunk*> pktStore, store; int mask = 0;
    bool final_tx_pkt(PktId pkt) { log.push_back("final " + std::to_string(pkt)); if (!((mask >> pkt) & 1)) return false; pktStore.erase(pkt); return true; }`;
    expect(() => run("wrong", harness(members, old, wrong, `
    auto same = [](Env &a, Env &b) { return a.pktStore == b.pktStore; };
    for (int st = 0; st < 16; st++) for (int mask = 0; mask < 16; mask++) {
        Env s; s.mask = mask;
        for (int p = 0; p < 4; p++) if ((st >> p) & 1) s.pktStore[p] = &chunks[p];
${REPEAT}
    }`))).toThrow(/reported a difference/);
  });
});
