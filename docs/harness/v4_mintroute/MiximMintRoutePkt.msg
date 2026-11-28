//
// MiximMintRoutePkt: the MiXiM MintRoutePkt (archive/MintRouteProj/mixim/src/modules/
// messages/MintRoutePkt.msg) for the faithful INET 4.5 port of the MiXiM MintRoute
// (design/MintRoute_MiXiM_Port_Design.md). Harness code, package-less like the rest of
// this folder; not generated, not part of wsn-codegen, libINET untouched.
//
// F2: MiXiM's MintRoutePkt is a cMessage subclass (`message MintRoutePkt extends NetwPkt`);
// here it is a FieldsChunk carried in an inet::Packet, with the same fields and types.
// F4: LAddress::L3Type (MiXiM: an integer) is int.
// NetwPkt's fields used by MintRoute (destAddr, srcAddr, seqNum) are declared here;
// NetwPkt's ttl is never read or written by MintRoute.cc and is left out.
//

import inet.common.INETDefs;
import inet.common.packet.chunk.Chunk;

// Its own namespace: INET's MintRouteHeader.msg already declares inet::ROUTE_PACKET,
// inet::SENSING_PACKET and inet::BEACON_PACKET (as the DSR baseline found for its own).
namespace miximbaseline;

cplusplus {{
using namespace inet;
}}

enum PayloadTypes
{
    ROUTE_PACKET = 0;
    SENSING_PACKET = 1;
    BEACON_PACKET = 2;
}

enum Datapkt_Feild_Lenghth
{
    MAX_PATHLEN = 20;
}

struct RPEstEntry
{
    int id;         // my neighbor's id
    int receiveEst; // estimate of link from me to the neighbor
}

enum Routepkt_Feild_Lenghth
{
    MAX_RPESTENTRIES = 10;
}

class MiximMintRoutePkt extends inet::FieldsChunk
{
    // NetwPkt (MiXiM base/messages/NetwPkt.msg)
    int              destAddr;   // destination address
    int              srcAddr;    // source address
    unsigned long    seqNum = 0; // sequence number
    // MintRoutePkt
    int              isFlood;
    int              finalDestAddr;
    int              initialSrcAddr;
    int              nbHops;
    int payloadType @enum(PayloadTypes);
    //start adding by pom
    unsigned long  hopCount = 0; // hop count
    double data;
    //end adding by pom

    //structure for data packet
    int path[MAX_PATHLEN];	// packet path

    //structure for route packet
    int parent;             // my parent
    int cost;               // my cost to sink
    int estEntries;
    RPEstEntry estList[MAX_RPESTENTRIES]; // my neighbor table info
}
