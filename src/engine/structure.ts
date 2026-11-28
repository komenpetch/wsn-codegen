import { carriesPattern, type EmitVersion } from "./codeEmitter";

// What makes structure 4 differ from structure 3, in one place. Before this the
// pipeline asked `version === 4` at five points and passed three of the answers
// into shared passes as bare booleans, so what structure 4 IS could only be
// read off 400 lines of emitBody.
//
// ⚠ Structure 3's profile is every field false, and that is O1 written as data:
// every next-hop change and every later fix applies to structure 4 only, so the
// structure-3 module and its recorded runs stay as they were measured.
//
// ⚠ What a profile does NOT hold, on purpose:
// - structures 1 and 2: they carry no pattern; their differences (parity, the
//   namespace, the network-layer branch, the CLI's fixture headers) live in
//   codeEmitter and the CLI and are the frozen compare-table outputs;
// - the routing (routing.ts): a routing chooses a split and names; a structure
//   chooses which passes run;
// - any new choice. The fields are a record of decisions already made and
//   measured as the two profiles below, not switches: no other combination has
//   ever been generated, and none can be asked for.

export interface StructureProfile {
  /**
   * The next-hop design: the bundle with uM6 and the generic events removed
   * where they are split (D9, steps 3a/3b), the route-table operation `addEntry`
   * carried in (D2, step 3e), route entries published to INET beside the
   * one-hop routes (D5, step 3d), the data send unicast by its next hop, and the
   * Route Table column's own classes, PRouteTable and RouteTableBase (step 3e).
   */
  nextHop: boolean;
  /**
   * The shell matched to the case study's baseline: one timer per packet type,
   * the baseline's counters, receive handlers and names (D16). It edits methods
   * the next-hop passes write, so it needs `nextHop`.
   */
  baselineShell: boolean;
  /**
   * The frame length applied in bits, the unit the shell declares
   * (`b(headerLength)`); the baseline's bytes otherwise. The 2026-10-13 frame
   * fix: control frames had been 80 bytes where 10 were meant.
   */
  frameLengthInBits: boolean;
  /**
   * A reception counted before the rebroadcast re-stamps the packet
   * (drainSlotOf): a neighbour's first frame was never counted otherwise. The
   * 2026-10-18 first-frame fix, 17b9643.
   */
  countOnArrival: boolean;
  /**
   * The network layer's own send_down / send_up bound when the merged model
   * carries them (design/V4_Network_Pair_Design.md): the arrival stages the
   * wire copies and the propagation variable and calls the delivery event with
   * every parameter, the radio realises `find_neighbours`, and the application
   * accounting leaves send_up. Off for structure 3, which keeps refusing a
   * delivery event with wire parameters (MintRoute as the base model: opening
   * it there emitted a module that does not compile).
   */
  networkPair: boolean;
  /**
   * The arrival split into one helper per job (arrivalSplit.ts, 2026-11-21):
   * echo test, sender-address learning, deserialisation, medium staging with
   * send_up. A move, not a rewrite; structure 3 keeps its arrival whole.
   */
  splitArrival: boolean;
  /**
   * Checks an earlier guard already settled are dropped from the later guards of a
   * generated event method (guardChains.ts, 2026-11-23): a repeated `F.count(k) > 0`
   * domain test and a repeated `pktOf(p) != nullptr`. The accepted set is unchanged.
   */
  simplifyGuards: boolean;
  /**
   * `if (f()) _any = true;` written `_any |= f();` in the delivery fixpoint
   * (anyAccumulate.ts, 2026-11-23). Same value, same calls in the same order; the one
   * change that depends on the complexity metric's convention, so it has its own flag.
   */
  accumulateFired: boolean;
  /**
   * A creating event's guards that its binder already makes true are not repeated in
   * the event method (binderDischarge.ts, 2026-11-24): derived from the scheduler's
   * binding classes, with the sole-caller premise checked. Structure 3 stays as measured (O1).
   */
  dischargeBinderGuards: boolean;
  /**
   * A binder does not repeat a packet's chunk-exists test once it has established it
   * (scheduler.ts `needChunk`, Phase 6 stage 1, B1): after the same test a line above, after
   * minting the packet, and after taking it from the registry it is enumerating.
   */
  provenChunks: boolean;
  /**
   * The map-of-sets erase-and-clean statement written as one helper call
   * (mapOfSets.ts, Phase 6 stage 1, C1). Same effect on every state, including an absent
   * key; the helper is declared only if a call to it was written.
   */
  eraseEntryHelper: boolean;
  /** The map-of-sets membership test written as one helper call (mapOfSets.ts, C2). */
  inMapOfSetsHelper: boolean;
  /**
   * A helper the module declares but nothing calls is not emitted (unusedHelpers.ts, Phase 6
   * stage 1, D1): `relImage`, which the early image-rule pass inserts before it is known
   * whether any binder or rule will call it.
   */
  omitUnusedHelpers: boolean;
  /**
   * Guard runs that several event methods state in the same order are written once
   * (sharedGuards.ts, Phase 6 stage 2, A1): contiguous, same order, methods related by refinement.
   * Each guard keeps its Event-B clause above it in the helper.
   */
  sharedGuardRuns: boolean;
  /**
   * The scheduler's binders written on one skeleton (binderSkeleton.ts, Phase 6 stage 3, B3): the walk over
   * the relation, the early exit and the counter are written once as iteration helpers and `fired`, and each
   * binder keeps its own tests and its event call. A binder that mints a packet is left as emitted.
   */
  binderSkeleton: boolean;
}

const PROFILES: Readonly<Record<3 | 4, StructureProfile>> = {
  3: { nextHop: false, baselineShell: false, frameLengthInBits: false, countOnArrival: false,
    networkPair: false, splitArrival: false, simplifyGuards: false, accumulateFired: false,
    dischargeBinderGuards: false, provenChunks: false, eraseEntryHelper: false,
    inMapOfSetsHelper: false, omitUnusedHelpers: false,
    sharedGuardRuns: false, binderSkeleton: false },
  4: { nextHop: true, baselineShell: true, frameLengthInBits: true, countOnArrival: true,
    networkPair: true, splitArrival: true, simplifyGuards: true, accumulateFired: true,
    dischargeBinderGuards: true, provenChunks: true, eraseEntryHelper: true,
    inMapOfSetsHelper: true, omitUnusedHelpers: true,
    sharedGuardRuns: true, binderSkeleton: true },
};

// The one dependency between fields, checked where the profiles are written:
// the baseline shell runs inside the next-hop passes, so without them it would
// silently do nothing.
for (const [v, p] of Object.entries(PROFILES))
  if (p.baselineShell && !p.nextHop)
    throw new Error(`structure: structure ${v}'s profile has the baseline shell without the next-hop `
      + "design, which it runs inside.");

/** The profile of a structure that carries the pattern (3 or 4). */
export function structureProfile(version: EmitVersion): StructureProfile {
  if (!carriesPattern(version))
    throw new Error(`structure: structure ${version} carries no pattern, so it has no profile.`);
  return PROFILES[version as 3 | 4];
}
