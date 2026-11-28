//
// MiximMintRoute: a faithful INET 4.5 port of the MiXiM MintRoute
// (archive/MintRouteProj/mixim/src/modules/netw/MintRoute.{h,cc}, the thesis's own code),
// written for the baseline measurement by the fidelity rule F1-F5 of
// design/MintRoute_MiXiM_Port_Design.md. Every MiXiM member, constant and function is
// here under MiXiM's name; only what INET forces changes (F2), addresses stay integers
// (F4). Deviations are listed in that design's section Deviations.
//
// Harness code: not generated, not part of wsn-codegen, libINET untouched. Not to be
// confused with INET's own simplified port (src/inet/networklayer/mintroute/MintRoute),
// which stays the other baseline.
//

#ifndef __V4_MINTROUTE_MIXIMMINTROUTE_H
#define __V4_MINTROUTE_MIXIMMINTROUTE_H

#include <map>

#include "inet/common/packet/Packet.h"
#include "inet/linklayer/common/MacAddress.h"
#include "inet/networklayer/common/L3Address.h"
#include "inet/networklayer/base/NetworkProtocolBase.h"
#include "inet/networklayer/contract/INetworkProtocol.h"
#include "MiximMintRoutePkt_m.h"

namespace miximbaseline {

using namespace inet;

// F5: SimTracer is MiXiM-only (no INET equivalent). The member stays, never set.
class SimTracer;

class MiximMintRoute : public NetworkProtocolBase, public INetworkProtocol {
private:
    /** @brief Copy constructor is not allowed.
     */
    MiximMintRoute(const MiximMintRoute&);
    /** @brief Assignment operator is not allowed.
     */
    MiximMintRoute& operator=(const MiximMintRoute&);
public:
    // MiXiM's initializer list, verbatim (F3: beaconFloodTimer, deadTimer, dataTimer are
    // left uninitialized, as in MiXiM).
    MiximMintRoute()
        : NetworkProtocolBase()
        , NeighborTbl()
        , headerLength(0)
        , macaddress()
        , sinkAddress()
        , useSimTracer(false)
        , routeFloodsInterval(0)
        , floodSeqNumber(0)
        , tracer(NULL)
        , routeFloodTimer(NULL)
        , nbDataPacketsForwarded(0)
        , nbDataPacketsReceived(0)
        , nbDataPacketsSent(0)
        , trace(false), stats(false), debug(false)
    {}
    /** @brief Initialization of the module and some variables*/
    virtual void initialize(int) override;
    virtual void finish() override;

    virtual ~MiximMintRoute();

    // INET lifecycle members (F2), one line each as in the INET port
    virtual int numInitStages() const override { return NUM_INIT_STAGES; }
    const Protocol& getProtocol() const override { return *miximProtocol(); }
    virtual void handleStartOperation(LifecycleOperation *operation) override {}
    virtual void handleStopOperation(LifecycleOperation *operation) override {}
    virtual void handleCrashOperation(LifecycleOperation *operation) override {}

    // The port's own protocol `miximmintroute` (ethertype 0x86F9), looked up in the
    // current network's group on every call, as the DSR baseline's dsrProtocol(): INET
    // deletes a dynamically added protocol with the network.
    static const Protocol *miximProtocol();

protected:
    /*--- enumeration declaration --*/
      enum {
                TOS_BCAST_ADDR = 0xffff,
                TOS_UART_ADDR = 0x007e
            };

    enum messagesTypes {
        UNKNOWN=0,
        DATA=2,
        ROUTE_FLOOD,
        BEACON_FLOOD,
        SEND_ROUTE_FLOOD_TIMER,
        BEACON_FLOOD_TIMER,
        DATA_TIMER,
        NODE_DEAD_TIMER
    };

    typedef enum floodTypes {
        NOTAFLOOD,
        FORWARD,
        FORME,
        DUPLICATE
    } floodTypes;

    enum
    {
        ROUTE_TABLE_SIZE            = 1000,
        ESTIMATE_TO_ROUTE_RATIO     = 3,//10,   // link estimate interval / route interval
        ACCEPTABLE_MISSED           = -20,
        ROUTE_TO_SAMPLE_RATIO       = 5,    // route interval / sensing interval
        APP_SAMPLE_INTERVAL         = 20,   // sensing interval (in second)
        SWITCH_THRESHOLD            = 384,
        MAX_ALLOWABLE_LINK_COST     = 256*6,
        LIVELINESS                  = 5,
        MAX_DESCENDANT_LIVE         = 5

    };

    // F4: LAddress::L3Type is int.
    typedef struct TableEntry {
        int                 id;                 // neighbor Address
        int                 parent;             // neighbor's parent
        int                 cost;               // neighbor's cost to sink (via his parent)
        int                 childLiveliness;    // neighbor is my child
        int                 missed;             // num of missed packets(in a estimate interval) from this neighbor
        int                 received;           // num of received packets(in a estimate interval) from this neighbor
        int                 lastSeqno;          // the last seqno from this neighbor
        int                 flags;              // state of this entry
        int                 liveliness;         // I am the neighbor's neighbor
        int                 hop;                // neighbor's hop to sink (via his parent)
        int                 receiveEst;         // estimate of received link(from the neighbor to me)
        int                 sendEst;            // estimate of send link(from me to the neighbor)
    } TableEntry;


    typedef struct RcvedTableEntry {
        int                 payloadType;
        int                 initialSrcAddr; //initial source address
        int                 srcAddr;             // source address
        double              data;
        int                 flags;              // state of this entry
    } RcvedTableEntry;


    // state of neighbor table entry
     enum NeighborTBLStates
     {
         NBRFLAG_VALID    = 0x0001,      // valid entry
         NBRFLAG_NEW      = 0x0002,      // new entry
         NBRFLAG_EST_INIT = 0x0004,       // first used

     };
    enum
    {
        ROUTE_INVALID    = 0xffff
    };

    // MiXiM BaseNetwLayer members (F4: myNetwAddr an int; BaseNetwLayer's `arp` is
    // replaced by macOf, F2)
    int                 myNetwAddr;

    /************* for parameter in omnetpp.ini *************************************/
    int                 headerLength;
    bool                useSimTracer;
    int                 sinkAddress;
    int                 estimateToRouteRatio;
    int                 linkQtyThreshold;
    double              routeFloodsInterval;
    bool                trace, stats, debug;
    bool                printConnMap;
    bool                dead;
    double              alpha;
    double              beaconFloodsInterval;
    double              deadTime;
    double              enDeadT;
    int                 enDeadNode;
    bool                enDead;

    bool                printConnMap2;
    bool                isDead;
    SimTracer           *tracer;

    simtime_t           dataTime;           //for routing flood timer
    simtime_t           routingFloodTime;   //for data timer

    cMessage*           routeFloodTimer;
    cMessage*           beaconFloodTimer;
    cMessage*           dataTimer;
    cMessage*           deadTimer;


    TableEntry          NeighborTbl[ROUTE_TABLE_SIZE];  // neighbor table
    TableEntry          *gpCurrentParent;               // current parent
    TableEntry          BaseStation;                    // only for sink
    RcvedTableEntry     rcvedPktTbl[ROUTE_TABLE_SIZE];
    int                 rcvPktTblIdx;
    int                 floodTblIdx;


    int                 initialSrcAddr;
    int                 finalDestAddr;
    MacAddress          macaddress;


    int         gbCurrentFloodSeqNo;
    int         gbCurrentFloodHopCount;
    int         gbCurrentHopCount;              //
    int         gbCurrentSeqNo;
    int         gbCurrentCost;
    int         gwEstTicks;
    int         gbCurrentBeaconSeqNo;


    int         maxbeacon;
    int         maxdatasensing;
    int         last_entry_sent;                    // only used by SendRouteBroadcast
    double      data;



    /** @brief Flood sequence number */
    unsigned long floodSeqNumber;

    long        nbDataPacketsForwarded;
    long        nbDataPacketsReceived;
    long        nbDataPacketsSent;

    // F2: arp->getMacAddr(a) becomes macOf(a), a lookup in a process-wide table every
    // node fills with its own (netwAddr, MAC) at INITSTAGE_NETWORK_LAYER. Each network
    // overwrites the entries of its own addresses before any frame is sent.
    static std::map<int, MacAddress>& macTable();
    MacAddress macOf(int addr);

    // F2 (Task 4): NetwControlInfo::getAddressFromControlInfo(cInfo) returns MiXiM's int
    // address; INET's upper layer gives an L3Address. SensorApp addresses the sink by its
    // interface's module path ("sink.wlan[0]", a ModulePathAddress = that module's id), and
    // netwAddrOf turns it back into the int netwAddr through a process-wide table every
    // node fills at INITSTAGE_NETWORK_LAYER, as macTable.
    static std::map<int, int>& netwAddrTable();
    int netwAddrOf(const L3Address& addr);

    /**
     * @name Handle Messages
     * F2: MiXiM's handleUpperMsg / handleLowerMsg / handleSelfMsg / handleLowerControl
     * under INET's names, bodies ported.
     **/
    /*@{*/

    /** @brief Handle messages from upper layer */
    virtual void handleUpperPacket(Packet* msg) override;

    /** @brief Handle messages from lower layer */
    virtual void handleLowerPacket(Packet* msg) override;

    /** @brief Handle self messages */
    virtual void handleSelfMessage(cMessage* msg) override;

    /** @brief Handle control messages from lower layer */
    virtual void handleLowerCommand(cMessage* msg) override;

    virtual void updateNeighborTable(void);

    /** @brief Decapsulate a message */
    virtual cMessage* decapsMsg(Packet *msg);

    virtual void printNeighborTable(void);

    virtual bool updateNbrCounters(int saddr, int payLoadType, int seqno, int hopCount, int *NbrIndex);

    virtual void newEntry(int indes, const int& id);

    virtual void updateEst(TableEntry *Nbr);

    virtual void updateRcvPktTbl(const int& initialSrcAddr, const int& srcAddr, double data, int payLoadType);

    virtual int  findRcvedPktTblEntry(const int& initialSrcAddr, const int& srcAddr, double data, int payLoadType);

    virtual int findPreparedIndex(int id);

    virtual int findEntry(int id);

    virtual int findEntryToBeReplaced(void);

    virtual bool selectRoute(const Ptr<MiximMintRoutePkt>& pdataPkt);

    virtual void chooseParent();

    virtual int  evaluateCost(int cost, int sendEst, int receiveEst);

    virtual void sendRouteBroadcast(void);

    virtual void onReceiveRoutePkt(Packet *pkt);

    virtual double  senseData(int src);

    virtual void printRcvedPktTable();

    virtual void updateDescendant(int id);

    // INET lifecycle member (F2), as in the INET port
    virtual void setDownControlInfo(Packet *packet, const MacAddress& macAddr);
};

} // namespace miximbaseline

#endif
