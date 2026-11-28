// The route test for the DSR v4 rebuilt from DSR-UU (design/V4_DSR_UU_Plan.md section 7). It reads one
// run's .sca and the field's .ned; the links come from the node positions and the radio's numbers (free
// space: range = lambda/(4 pi) * sqrt(Pt / sensitivity)), never from the DSR code.
//   node route_uu.mjs --requests <run.sca> [field.ned]     step 3: no replies yet
//   node route_uu.mjs <run.sca> [field.ned]                steps 4 and 5: replies ported
// Exit 0 GREEN, 1 RED (a FAIL line), 2 REFUSE (not a run this test can judge).
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const requestsOnly = args[0] === "--requests";
if (requestsOnly) args.shift();
const [scaPath, nedArg] = args;
if (!scaPath) { console.error("usage: node route_uu.mjs [--requests] <run.sca> [field.ned]"); process.exit(2); }
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const nedPath = nedArg ?? path.join(HERE, "SensorScopeNetwork.ned");
const sca = fs.readFileSync(scaPath, "utf8").split(/\r?\n/);
const refuse = (m) => { console.log(`REFUSE: ${m}`); process.exit(2); };

// ---- the run ---------------------------------------------------------------
const attr = {}, config = {}, par = [], S = {};
for (const l of sca) {
  let m;
  if ((m = l.match(/^attr (\S+) (.*)$/))) attr[m[1]] = m[2];
  else if ((m = l.match(/^config (\S+) (.*)$/))) config[m[1]] ??= m[2];
  else if ((m = l.match(/^par (\S+) (\S+) (.*)$/))) par.push([m[1], m[2], m[3]]);
  else if ((m = l.match(/^scalar SensorScopeNetwork\.(sink|sensor\d+)\.(\S+) ("[^"]*"|\S+) (\S+)$/)))
    ((S[m[1]] ??= {})[`${m[2]} ${m[3].replace(/"/g, "")}`] = Number(m[4]));
}
if (attr.network !== "SensorScopeNetwork") refuse(`network ${attr.network}`);
const cfg = attr.configname;
if (!/^(Route360|FailSensor)/.test(cfg ?? "")) refuse(`config ${cfg}: not a DSR route run`);
const sens = par.filter(([m, n]) => m.endsWith("radio.receiver") && n === "sensitivity").map((p) => p[2]);
if (sens.length !== 9 || sens.some((v) => v !== "-85dBm")) refuse(`sensitivity not -85dBm on all nine radios: ${sens.join(",")}`);
const radioRate = par.filter(([m, n]) => m.endsWith("radio.transmitter") && n === "bitrate").map((p) => p[2]);
const macRate = par.filter(([m, n]) => m.endsWith("wlan[0].mac") && n === "bitrate").map((p) => p[2]);
if (new Set([...radioRate, ...macRate]).size !== 1) refuse(`radio and MAC rates differ: ${[...new Set([...radioRate, ...macRate])]}`);
const endTime = Number((config["sim-time-limit"] ?? "").replace(/s$/, ""));
const np = (n) => S[n] ?? {};
const g = (n, k) => np(n)[`generic.np ${k}`];
const keys = (n, re) => Object.keys(np(n)).map((k) => k.replace(/^generic\.np /, "")).map((k) => k.match(re)).filter(Boolean);
const names = Object.keys(S).filter((n) => g(n, "dsr:myId") !== undefined);
if (names.length !== 9) refuse(`dsr:* scalars on ${names.length} nodes, not 9 (is dsr on?)`);
const idOf = Object.fromEntries(names.map((n) => [n, g(n, "dsr:myId")]));
const nameOf = Object.fromEntries(names.map((n) => [idOf[n], n]));
const nm = (id) => nameOf[id] ?? `?${id}`;

// ---- the field -------------------------------------------------------------
const unit = (v, base) => {
  const m = String(v).match(/^(-?[\d.]+)\s*([a-zA-Z]*)$/);
  if (!m) refuse(`cannot read ${v}`);
  const x = Number(m[1]), u = m[2];
  if (base === "W") return u === "dBm" ? 1e-3 * 10 ** (x / 10) : u === "mW" ? x * 1e-3 : u === "W" ? x : refuse(`unit ${u}`);
  if (base === "Hz") return u === "GHz" ? x * 1e9 : u === "MHz" ? x * 1e6 : u === "Hz" ? x : refuse(`unit ${u}`);
};
const pt = unit(config["**.radio.transmitter.power"], "W");
const f = unit(config["**.radio.centerFrequency"], "Hz");
const pr = unit(sens[0], "W");
const range = (299792458 / f) / (4 * Math.PI) * Math.sqrt(pt / pr);
const ned = fs.readFileSync(nedPath, "utf8");
const pos = {};
for (const m of ned.matchAll(/^\s*(sink|sensor\d+): SensorNode \{[^\n]*\n\s*@display\("p=(\d+),(\d+)/gm))
  pos[m[1]] = [Number(m[2]), Number(m[3])];
if (Object.keys(pos).length !== 9) refuse(`positions for ${Object.keys(pos).length} nodes in ${nedPath}`);
const dist = (a, b) => Math.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1]);
const link = (a, b) => a !== b && pos[a] !== undefined && pos[b] !== undefined && dist(a, b) <= range;
const failed = new Set(names.filter((n) => g(n, "dsr:failed") === 1));
const named = cfg.match(/^FailSensor(\d+)$/);
const wantFailed = named ? [`sensor${named[1]}`] : [];
if ([...failed].sort().join() !== wantFailed.join()) refuse(`config ${cfg} needs failed [${wantFailed}], the run has [${[...failed]}]`);
for (const n of failed)
  if ((g(n, "fired:send_down") ?? 0) > 0) refuse(`${n} sent ${g(n, "fired:send_down")} model frames before failing: not dead before discovery`);
const alive = names.filter((n) => !failed.has(n));
const sensors = names.filter((n) => n !== "sink").sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));
const hops = { sink: 0 };
for (let frontier = ["sink"]; frontier.length;) {
  const next = [];
  for (const a of frontier) for (const b of alive)
    if (hops[b] === undefined && link(a, b)) { hops[b] = hops[a] + 1; next.push(b); }
  frontier = next;
}

// ---- what each node holds at the end ----------------------------------------
// paths: [dest, [intermediates]] for every unexpired cached path
const pathsOf = (n) => keys(n, /^dsr:path:(\d+):(\d+):len$/).map((m) => {
  const [dest, k, len] = [Number(m[1]), m[2], g(n, m[0])];
  return [dest, Array.from({ length: len }, (_, i) => g(n, `dsr:path:${dest}:${k}:${i}`))];
});

// ---- the checks ------------------------------------------------------------
let red = 0;
const fail = (m) => { red++; console.log(`  FAIL ${m}`); };
const stats = { paths: 0, modelEntries: 0, cachedDests: [] };
for (const n of alive) {
  const cached = pathsOf(n);
  stats.paths += cached.length;
  stats.cachedDests.push(`${n} ${new Set(cached.map((p) => p[0])).size}`);
  for (const [dest, via] of cached) {
    const chain = [n, ...via.map(nm), nm(dest)];
    const text = chain.join("-");
    if (via.includes(dest) || nm(dest) === n) fail(`${n}: path ${text} does not end at its destination`);
    if (new Set(chain).size !== chain.length) fail(`${n}: a repeated node in ${text}`);
    for (const x of chain.slice(1)) if (failed.has(x)) fail(`${n}: the failed ${x} in ${text}`);
    for (let i = 0; i + 1 < chain.length; i++)
      if (!link(chain[i], chain[i + 1])) fail(`${n}: ${chain[i]}-${chain[i + 1]} in ${text} is not a link`);
  }
  // the model's route table (first hop per destination) and INET's
  for (const m of keys(n, /^dsr:model:(\d+)$/)) {
    const dest = Number(m[1]), fh = g(n, m[0]);
    stats.modelEntries++;
    if (g(n, `dsr:heard:${fh}`) !== 1) fail(`${n}: model route to ${nm(dest)} via ${nm(fh)}, never heard`);
    if (g(n, `dsr:inet:${dest}`) !== fh) fail(`${n}: INET's route to ${nm(dest)} is via ${nm(g(n, `dsr:inet:${dest}`))}, the model's via ${nm(fh)}`);
    const chosen = g(n, `dsr:chosen:${dest}`);
    if (chosen !== undefined && chosen !== fh) fail(`${n}: the cache's chosen first hop to ${nm(dest)} is ${nm(chosen)}, the route table's ${nm(fh)}`);
  }
  for (const m of keys(n, /^dsr:chosen:(\d+)$/))
    if (g(n, `dsr:model:${m[1]}`) === undefined) fail(`${n}: a cached path to ${nm(Number(m[1]))} but no route table entry`);
}
// no data, no replies by the model, the sink searches for nothing
for (const n of names) {
  if (g(n, "dsr:rreqPathMissing") > 0) fail(`${n}: ${g(n, "dsr:rreqPathMissing")} requests sent without their record`);
  for (const [k, v] of Object.entries(np(n)))
    if (/^generic\.np fired:(\w*[dD]ata\w*|create_rrepPkt|create_rrerPkt)$/.test(k) && v > 0) fail(`${n}: ${k.slice(11)} ${v}`);
}
if ((g("sink", "fired:create_rreqPkt") ?? 0) > 0 || g("sink", "dsr:searches") > 0) fail("the sink searched or created a request");

// DSR-UU's retry list: 0.5 s doubling to 10 s, 16 retries, then give up
const OFFSETS = [0];
for (let i = 0, w = 0.5; i < 16; i++, w = Math.min(10, w * 2)) OFFSETS.push(OFFSETS[i] + w);
const GIVE_UP = OFFSETS[16] + 10;
const close = (a, b) => Math.abs(a - b) < 1e-6;
const searchText = [];
for (const n of sensors) {
  const sends = keys(n, /^dsr:send:(\d+):t$/).map((m) => ({ i: Number(m[1]), t: g(n, m[0]),
    search: g(n, `dsr:send:${m[1]}:search`), rexmt: g(n, `dsr:send:${m[1]}:rexmt`) })).sort((a, b) => a.i - b.i);
  if (sends.length !== (g(n, "dsr:rreqOriginated") ?? 0) || sends.length !== (g(n, "fired:create_rreqPkt") ?? 0))
    fail(`${n}: ${sends.length} sends recorded, ${g(n, "dsr:rreqOriginated")} counted, create_rreqPkt ${g(n, "fired:create_rreqPkt")}`);
  const bySearch = new Map();
  for (const s of sends) { if (!bySearch.has(s.search)) bySearch.set(s.search, []); bySearch.get(s.search).push(s); }
  const starts = [];
  for (const [id, list] of bySearch) {
    const t0 = list[0].t;
    starts.push(t0);
    list.forEach((s, k) => {
      if (s.rexmt !== k) fail(`${n}: search ${id} send ${k} has retry number ${s.rexmt}`);
      if (k > 16) fail(`${n}: search ${id} sent more than 17 times`);
      else if (!close(s.t - t0, OFFSETS[k])) fail(`${n}: search ${id} send ${k} at +${(s.t - t0).toFixed(6)} s, DSR-UU sends at +${OFFSETS[k]} s`);
    });
    const gaveUp = g(n, `dsr:giveUp:${id}:t`);
    if (gaveUp !== undefined && !close(gaveUp - t0, GIVE_UP)) fail(`${n}: search ${id} gave up after ${(gaveUp - t0).toFixed(3)} s, not ${GIVE_UP}`);
    const cancelled = g(n, `dsr:cancelAt:${id}:t`);
    if (list.length === 17 && gaveUp === undefined && cancelled === undefined && t0 + GIVE_UP < endTime) fail(`${n}: search ${id} never gave up`);
    if (cancelled !== undefined && list.some((s) => s.t > cancelled)) fail(`${n}: search ${id} sent after it was cancelled`);
    if (gaveUp !== undefined && list.length !== 17) fail(`${n}: search ${id} gave up after ${list.length} sends`);
  }
  // a new search only on a 5 s timer tick (ticks run from the first search's start)
  for (const t of starts.slice(1)) {
    const k = (t - starts[0]) / 5;
    if (!close(k, Math.round(k))) fail(`${n}: a search started at ${t} s, off the 5 s timer ticks`);
  }
  searchText.push(`${n} ${sends.length} (${[...bySearch.values()].map((l) => l.length).join("+")})`);
}

if (requestsOnly) {
  for (const n of alive.filter((x) => x !== "sink"))
    if (pathsOf(n).some(([d]) => nm(d) === "sink")) fail(`${n}: a path to the sink, but no reply exists yet`);
  const sinkDests = new Set(pathsOf("sink").map(([d]) => nm(d)));
  for (const n of sensors.filter((x) => !failed.has(x) && hops[x] !== undefined))
    if (!sinkDests.has(n)) fail(`sink: no path back to ${n}`);
} else {
  // replies ported: every reachable living sensor must hold a path to the sink, send no request once it
  // has one (the RREQ timer renews it), and the sink answers each request it accepts once
  const accepted = g("sink", "dsr:targetRequests") ?? 0, replied = g("sink", "dsr:rrepSent") ?? 0;
  if (accepted !== replied) fail(`sink: ${replied} replies for ${accepted} requests it accepted`);
  for (const n of sensors.filter((x) => !failed.has(x))) {
    const first = g(n, "dsr:sinkRouteAt");
    if (first !== undefined && first >= 0)
      for (const m of keys(n, /^dsr:send:(\d+):t$/)) if (g(n, m[0]) > first) { fail(`${n}: a request at ${g(n, m[0])} s, after its sink path at ${first} s`); break; }
    const toSink = pathsOf(n).filter(([d]) => nm(d) === "sink");
    if (hops[n] !== undefined && !toSink.length) fail(`${n}: no cached path to the sink (shortest ${hops[n]} hops)`);
    if (hops[n] === undefined && toSink.length) fail(`${n}: a path to the sink, which is unreachable without the failed node`);
  }
}

// ---- reported, not gated ---------------------------------------------------
const sum = (k) => names.reduce((s, n) => s + (g(n, k) ?? 0), 0);
const overflow = names.map((n) => [n, np(n)["wlan[0].queue droppedPacketsQueueOverflow:count"] ?? 0]).filter(([, v]) => v > 0);
const heardMismatch = [];
for (const a of names) for (const b of names)
  if (a !== b && !failed.has(a) && !failed.has(b) && link(a, b) !== (g(a, `dsr:heard:${idOf[b]}`) === 1)) heardMismatch.push(`${a}>${b}`);
console.log(`${red ? "RED  " : "GREEN"} ${path.basename(scaPath)}  config ${cfg}${requestsOnly ? "  (requests only)" : ""}  range ${range.toFixed(1)} m  rate ${radioRate[0]}`);
console.log(`  requests per sensor (per search): ${searchText.join("  ")}`);
console.log(`  requests ${sum("dsr:rreqOriginated")}  searches ${sum("dsr:searches")}  gave up ${sum("dsr:giveUps")}  cancelled ${sum("dsr:cancels")}`);
console.log(`  received: accepted ${sum("dsr:rreqAccepted")} (${sum("dsr:targetRequests")} at their target)  duplicate ${sum("dsr:rreqDuplicate")}  own or in record ${sum("dsr:rreqOwnOrInRecord")}  sink copies ignored ${sum("dsr:rreqFromSinkIgnored")}`);
console.log(`  cache: ${stats.paths} paths, destinations per node ${stats.cachedDests.join("  ")}`);
console.log(`  route table: ${stats.modelEntries} entries  addEntry ${sum("dsr:addEntryCalls")} refused ${sum("dsr:addEntryRefused")}`);
if (!requestsOnly) {
  const rows = sensors.filter((x) => !failed.has(x)).map((n) => {
    const toSink = pathsOf(n).filter(([d]) => nm(d) === "sink").map(([, via]) => via);
    const chosen = g(n, `dsr:chosen:${idOf.sink}`);
    const best = toSink.filter((v) => (v.length ? v[0] : idOf.sink) === chosen).sort((a, b) => a.length - b.length)[0];
    if (!best) return `${n}: none`;
    const chain = [n, ...best.map(nm), "sink"];
    return `${chain.join("-")} ${chain.length - 1} hops (shortest ${hops[n]})${chain.length - 1 > hops[n] ? " LONGER" : ""} at ${(g(n, "dsr:sinkRouteAt") ?? -1).toFixed(3)} s`;
  });
  for (const r of rows) console.log(`  ${r}`);
  console.log(`  replies: sent ${sum("dsr:rrepSent")}  forwarded ${sum("dsr:rrepForwarded")}  received by requester ${sum("dsr:rrepReceived")}`);
}
console.log(`  queue overflow ${overflow.length ? overflow.map(([n, v]) => `${n} ${v}`).join("  ") : "0"}`);
console.log(`  links: model's neighbour tables vs the field's ${heardMismatch.length ? "DIFFER " + heardMismatch.join(" ") : "agree"}`);
process.exitCode = red ? 1 : 0;
