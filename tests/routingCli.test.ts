import { describe, it, expect } from "vitest";
import { CLI_ROUTINGS, routingFromCli } from "../src/engine/routing";

// What the command line's --routing takes. The routings are named after the
// protocols; MintRoute's is the one the engine calls "flooding" internally.

describe("--routing on the command line", () => {
  it("offers the three protocol names", () => {
    expect(CLI_ROUTINGS).toEqual(["mintroute", "aodv", "dsr"]);
  });

  it("reads mintroute as MintRoute's routing", () => {
    expect(routingFromCli("mintroute")).toBe("flooding");
    expect(routingFromCli("aodv")).toBe("aodv");
    expect(routingFromCli("dsr")).toBe("dsr");
  });

  it("still reads the old name, so existing scripts keep working", () => {
    expect(routingFromCli("flooding")).toBe("flooding");
  });

  it("returns null for anything else", () => {
    for (const bad of ["MintRoute ", "dymo", "toString", "", undefined])
      expect(routingFromCli(bad)).toBeNull();
  });
});
