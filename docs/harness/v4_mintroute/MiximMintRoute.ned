//
// MiximMintRoute: the faithful INET 4.5 port of the MiXiM MintRoute
// (archive/MintRouteProj/mixim/src/modules/netw/MintRoute.ned), by the fidelity rule of
// design/MintRoute_MiXiM_Port_Design.md. Harness code, package-less like the rest of this
// folder; INET modules named in full; libINET untouched.
//
// Parameters: MiXiM's MintRoute.ned, in its order and with its defaults, plus
//   netwAddr      F4: the node's integer address (MiXiM: the host index; sink 0, sensorN N,
//                 set in the ini). No default, so a node without one fails at setup.
//   headerLength  MiXiM BaseNetwLayer's `int headerLength @unit(bit)`. MintRoute applies it
//                 as BYTES (setByteLength(headerLength)), and the port keeps that (F3).
//                 Default 96b = the INET port's default, so the frames are the size
//                 [Config Baseline] sends (MiXiM's own NED has no default).
//   stats         MiXiM BaseNetwLayer's `bool stats = default(false)`.
//   arpModule     kept from INET's MintRoute (the wrapper's GlobalArp); F2 replaces
//                 arp->getMacAddr with macOf, so the C++ does not read it.
//   interfaceTableModule  from NetworkProtocolBase.
//

import inet.networklayer.base.NetworkProtocolBase;
import inet.networklayer.contract.INetworkProtocol;

simple MiximMintRoute extends NetworkProtocolBase like INetworkProtocol
{
    parameters:
        // debug switch
        bool debug = default(false);
        bool trace = default(false);
        bool useSimTracer = default(false);
        bool printConnMap = default(false);

        // sink node address (integer)
        int sinkAddress = default(0);
        int estimateToRouteRatio = default(10);
        int linkQtyThreshold  = default(25);

        // If set to zero, this node does not initiates route tree building.
        // If set to a value larger than zero, this nodes periodically initiates route tree building.
        double routeFloodsInterval @unit(s) = default(0 s);
        double beaconFloodsInterval @unit(s) = default (0 s);
        double alpha = default(0.75);

        int enDeadNode = default(1);
        bool dead = default(false);
        double deadTime  @unit(s) = default (0 s);
        double enDeadT  @unit(s) = default (0 s);
        bool enDead = default(false);

        // F4 / BaseNetwLayer / INET (see the header comment)
        int netwAddr;
        int headerLength @unit(b) = default(96b);
        bool stats = default(false);
        string arpModule;

        @display("i=block/fork");
        @class(miximbaseline::MiximMintRoute);
}
