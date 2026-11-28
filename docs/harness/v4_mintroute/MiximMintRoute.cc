//
// MiximMintRoute: a faithful INET 4.5 port of the MiXiM MintRoute (MiximMintRoute.h says
// what it is). The functions keep MiXiM's order and bodies statement for statement; every
// changed statement is one of the F2 substitutions of design/MintRoute_MiXiM_Port_Design.md
// and carries MiXiM's original in a trailing comment where the two differ. MiXiM's
// commented-out code is left out (F1: it is not code); its live dead code, bugs and
// hard-coded values stay (F3), each noted.
//
//   debugEV -> EV_DEBUG, EV -> EV_INFO (same text; MiXiM's debugEV also tests `debug`,
//   the port leaves log filtering to OMNeT++'s log level)
//   LAddress::L3BROADCAST -> -1, LAddress::L2BROADCAST -> MacAddress::BROADCAST_ADDRESS (F4)
//   arp->getMacAddr(a) -> macOf(a)                                                   (F2)
//   new MintRoutePkt(name, kind) -> new Packet(name, kind) + makeShared<MiximMintRoutePkt>(),
//   the chunk inserted into the Packet right before it is sent; setByteLength(headerLength)
//   -> setChunkLength(B(headerLength))                                               (F2)
//

#include "MiximMintRoute.h"

#include <limits>
#include <algorithm>
#include <cassert>
#include <bitset>
#include <cstring>

#include "inet/common/ModuleAccess.h"
#include "inet/common/ProtocolGroup.h"
#include "inet/common/ProtocolTag_m.h"
#include "inet/linklayer/common/MacAddressTag_m.h"
#include "inet/mobility/contract/IMobility.h"
#include "inet/networklayer/common/L3AddressTag_m.h"
#include "inet/networklayer/common/ModuleIdAddress.h"
#include "inet/networklayer/common/NetworkInterface.h"
#include "inet/physicallayer/wireless/common/contract/packetlevel/SignalTag_m.h"

namespace miximbaseline {

Define_Module(MiximMintRoute);

// In INET's non-standard ethertype block, beside the DSR baseline (0x86FA), the generated
// eventb (0x86FB) and mintRoute (0x86FC); free in ProtocolGroup.cc / EtherType.msg.
static const int MIXIM_ETHERTYPE = 0x86F9;

const Protocol *MiximMintRoute::miximProtocol()
{
    ProtocolGroup *group = ProtocolGroup::getEthertypeProtocolGroup();
    const Protocol *p = group->findProtocol(MIXIM_ETHERTYPE);
    if (p == nullptr) {
        p = new Protocol("miximmintroute", "MiXiM MintRoute (faithful INET port)");
        group->addProtocol(MIXIM_ETHERTYPE, p);
    }
    return p;
}

std::map<int, MacAddress>& MiximMintRoute::macTable()
{
    static std::map<int, MacAddress> table;
    return table;
}

MacAddress MiximMintRoute::macOf(int addr)
{
    return macTable().at(addr);
}

std::map<int, int>& MiximMintRoute::netwAddrTable()
{
    static std::map<int, int> table;
    return table;
}

int MiximMintRoute::netwAddrOf(const L3Address& addr)
{
    return netwAddrTable().at(addr.toModulePath().getId());
}

void MiximMintRoute::initialize(int stage)
{
    NetworkProtocolBase::initialize(stage);    // BaseNetwLayer::initialize(stage);
    EV_DEBUG << "stage=" << stage << endl;

    // F2: MiXiM's stage 1 (BaseNetwLayer has set myNetwAddr) is INET's network-layer stage.
    if(stage == INITSTAGE_NETWORK_LAYER) {

        // BaseNetwLayer::initialize, stage 1: myNetwAddr. F4: the netwAddr parameter.
        myNetwAddr              = par("netwAddr");
        // F2: this node's entry in the table macOf reads (arp->getMacAddr in MiXiM).
        macTable()[myNetwAddr]  = interfaceTable->findFirstNonLoopbackInterface()->getMacAddress();
        // F2 (Task 4): this node's entry in the table netwAddrOf reads (the upper layer's
        // L3AddressReq -> MiXiM's int address).
        netwAddrTable()[interfaceTable->findFirstNonLoopbackInterface()->getId()] = myNetwAddr;

        /************* for parameter in omnetpp.ini *************************************/
        sinkAddress             = int( par("sinkAddress").intValue() ); // 0   (MiXiM: LAddress::L3Type( par("sinkAddress").longValue() ))
        headerLength            = par ("headerLength");
        routeFloodsInterval     = par("routeFloodsInterval");
        stats                   = par("stats");
        trace                   = par("trace");
        debug                   = par("debug");
        useSimTracer            = par("useSimTracer");
        estimateToRouteRatio    = par("estimateToRouteRatio");   // F3: read, never used (ESTIMATE_TO_ROUTE_RATIO is)
        routeFloodsInterval     = par("routeFloodsInterval");    // F3: read twice, as in MiXiM
        printConnMap            = par("printConnMap");
        linkQtyThreshold        = par("linkQtyThreshold");
        alpha                   = par("alpha");
        beaconFloodsInterval    = par("beaconFloodsInterval");
        dead                    = par("dead");
        deadTime                = par("deadTime");
        enDeadNode              = par("enDeadNode");
        enDeadT                 = par("enDeadT");
        enDead                  = par("enDead");
        EV_DEBUG << "deadNode = " << enDeadNode << endl;
        EV_DEBUG << "deadT = " << enDeadT<< endl;
        EV_DEBUG << "endDead=" << enDead << endl;
        printConnMap2           = false;
        isDead                  = false;
        EV_DEBUG << "isDead = " << isDead << endl;

        floodTblIdx             = 0;
        last_entry_sent         = -1;

        gpCurrentParent         = NULL;
        gbCurrentSeqNo          = 1;
        gbCurrentHopCount       = 0; //0;
        gbCurrentFloodHopCount  = 0;
        gbCurrentFloodSeqNo     = 1;
        gwEstTicks              = 0;
        gbCurrentBeaconSeqNo    = 1;

        rcvPktTblIdx = 0;

        memset((void *)NeighborTbl,0,(sizeof(TableEntry) * ROUTE_TABLE_SIZE));
        memset((void *)rcvedPktTbl,0,(sizeof(RcvedTableEntry) * ROUTE_TABLE_SIZE));


        macaddress              = macOf(myNetwAddr);    // arp->getMacAddr(myNetwAddr);
        initialSrcAddr          = myNetwAddr;



        BaseStation.id          = sinkAddress;
        BaseStation.parent      = sinkAddress;
        BaseStation.flags       = NBRFLAG_VALID;
        BaseStation.hop         = 0;

        if (myNetwAddr == sinkAddress)
        {
            gpCurrentParent     = &BaseStation;
            gbCurrentHopCount   = 0;
            gbCurrentCost       = 0;
        }


        floodSeqNumber          = 1;
        maxbeacon               = 5; //change to 6   (F3: only logged, in updateEst)

        nbDataPacketsSent       = 0;
        nbDataPacketsForwarded  = 0;
        nbDataPacketsReceived   = 0;

        /************* for debug state of variable *************************************/
        EV_DEBUG << "Host index=" << getContainingNode(this)->getIndex() << ", Id=" << getContainingNode(this)->getId() << endl;   // findHost()

        EV_DEBUG << "  host IP address=" << myNetwAddr << endl;
        EV_DEBUG << "  host macaddress=" << macOf(myNetwAddr) << endl;   // arp->getMacAddr(myNetwAddr)


        /************* set timer for flooding beacon by a sink *************************/
        beaconFloodTimer = new cMessage("beacon-flood-timer", BEACON_FLOOD_TIMER);

        // F3: MiXiM overwrites beaconFloodsInterval with the first beacon's time, so every
        // later beacon follows the previous one by that value (5.1-5.9 s), not by the
        // configured interval.
        if(myNetwAddr==sinkAddress){
            beaconFloodsInterval = uniform(0.1, 0.9) +  beaconFloodsInterval;
            scheduleAt(beaconFloodsInterval, beaconFloodTimer);
        }

        /************* set timer for flooding route table *************************/
        // F3: the first route flood is hard-coded by address, whatever routeFloodsInterval is.
       switch(myNetwAddr){
               case 0: routingFloodTime = 220; break;
               case 2: routingFloodTime = 222; break;
               case 5: routingFloodTime = 222.000003; break;
               default: routingFloodTime = uniform(0.000003, 0.000009) + 225; break;
               }

        routeFloodTimer = new cMessage("route-flood-timer", SEND_ROUTE_FLOOD_TIMER);
        scheduleAt(routingFloodTime, routeFloodTimer);

        /************* set timer for node dead*************************/
        if(dead){
            deadTimer = new cMessage("dead-timer", NODE_DEAD_TIMER);
            scheduleAt(deadTime, deadTimer);
        }

        if(useSimTracer) {
          // F5 / D1: MiXiM gets a handle to the SimTracer module here and calls
          // error("No SimTracer module found ...") without one. INET has no SimTracer: the
          // lookup and its `if (!tracer)` are removed and the position is logged instead.
          // log node position
          IMobility *ptrMobility = dynamic_cast<IMobility *>(getContainingNode(this)->getSubmodule("mobility"));   // ChannelMobilityAccessType().get()
          if (ptrMobility) {
            Coord pos = ptrMobility->getCurrentPosition();
            EV_INFO << "position " << myNetwAddr << " " << pos.x << " " << pos.y << " " << pos.z << endl;   // tracer->logPosition(myNetwAddr, pos.x, pos.y, pos.z);
          }
        }
    }
}

// F3: deadTimer is not deleted, and every route-flood timer but the last leaks
// (handleSelfMessage), as in MiXiM.
MiximMintRoute::~MiximMintRoute()
{
    cancelAndDelete(routeFloodTimer);
    cancelAndDelete(beaconFloodTimer);
}

void MiximMintRoute::handleSelfMessage(cMessage* msg)
{
    Ptr<MiximMintRoutePkt> pkt;   // MintRoutePkt * pkt;
    Packet *         packet;      // F2: the inet::Packet that carries pkt
    double           data;        // F3: unused, as in MiXiM
    bool             result;      // F3: unused
    int              nextHop;     // F3: unused

    if(isDead){
        delete msg;
        return;
    }else{
    simtime_t nextFloodTime =  simTime() + beaconFloodsInterval;
    simtime_t nextSensingTime =  simTime() + 10 + uniform(0.0001, 0.0009);   // F3: unused, but draws a random number

    switch(msg->getKind())
    {
        case BEACON_FLOOD_TIMER:


            // Send route flood packet and restart the timer
                  packet = new Packet("beacon", BEACON_FLOOD);   // pkt = new MintRoutePkt("beacon", BEACON_FLOOD);
                  pkt = makeShared<MiximMintRoutePkt>();
                  pkt->setChunkLength(B(headerLength));          // pkt->setByteLength(headerLength);
                  pkt->setInitialSrcAddr(myNetwAddr);
                  pkt->setFinalDestAddr(-1);                     // LAddress::L3BROADCAST
                  pkt->setSrcAddr(myNetwAddr);
                  pkt->setDestAddr(-1);                          // LAddress::L3BROADCAST
                  pkt->setNbHops(0);
                  pkt->setHopCount(0);
                  pkt->setPayloadType(BEACON_PACKET);
                  pkt->setSeqNum(gbCurrentBeaconSeqNo);
                  gbCurrentBeaconSeqNo++;
                  EV_DEBUG << "creating a beacon packet #" << gbCurrentFloodSeqNo << endl;
                  pkt->setIsFlood(1);


                  //path field initialize
                  for (int i = 0; i < pkt->getPathArraySize(); i++) {

                          pkt->setPath( i, 0 );
                          EV_INFO << "he, ";
                  }
                  EV_INFO << "\n";

                  pkt->setPath(0, myNetwAddr); // first node in the path is me!

                  for (int i = 0; i < pkt->getPathArraySize(); i++) {

                       EV_INFO << pkt->getPath( i ) << ", ";
                   }

                  EV_INFO << "\n\n";
                  packet->insertAtFront(pkt);                    // F2: the chunk into its Packet
                  setDownControlInfo(packet, MacAddress::BROADCAST_ADDRESS);   // setDownControlInfo(pkt, LAddress::L2BROADCAST);
                  EV_DEBUG << "starting sending beacon... " << endl;
                  sendDown(packet);
                  EV_DEBUG << "next time for broadcasting beacon = " << nextFloodTime << endl;
                      EV_DEBUG << "start next schedule timer: " << nextFloodTime << endl;
                  scheduleAt(nextFloodTime, beaconFloodTimer);

            break;

        case SEND_ROUTE_FLOOD_TIMER:
            EV_DEBUG << "sending route flood timer" << endl;
            EV_DEBUG << "table before choosing parent" << endl;
            printNeighborTable();

            updateNeighborTable();
            chooseParent();
                EV_DEBUG << "sending route broadcast by " << myNetwAddr << endl;
                sendRouteBroadcast();
            EV_DEBUG << "table after choosing parent" << endl;
            printNeighborTable();


            // F3: a new timer every period; the one that just fired (msg) is not deleted.
            routeFloodTimer = new cMessage("route-flood-timer", SEND_ROUTE_FLOOD_TIMER);

            routingFloodTime = routingFloodTime + routeFloodsInterval;
            EV_DEBUG << "next routingFloodTime= " << routingFloodTime << endl;
            scheduleAt(routingFloodTime, routeFloodTimer);

            break;
        case NODE_DEAD_TIMER:
            EV_DEBUG << "I am dead now:: Bye" << endl;
            isDead = true;
            EV_DEBUG << "is dead = " << isDead << endl;
           break;
        default:
            EV_INFO << "MintRoute - handleSelfMessage: got unexpected message of kind " << msg->getKind() << endl;
                   delete msg;
                   break;

      }
    }
}


// MiXiM writes `if((isDuplicate==ROUTE_INVALID))` three times below; the doubled parentheses
// are kept as MiXiM wrote them, and clang's -Wparentheses-equality warning on them is
// silenced for this function only (no effect on the code).
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wparentheses-equality"
// F2: MiXiM's netwMsg (the MintRoutePkt itself) is the chunk taken off the front of the
// Packet; where MiXiM passes netwMsg on (onReceiveRoutePkt, setDownControlInfo/sendDown,
// sendUp) the chunk is put back into the Packet first.
void MiximMintRoute::handleLowerPacket(Packet* msg)
{
    int isDuplicate = ROUTE_INVALID;
    int id;                           // F3: unused, as in MiXiM
    int seqNo;

    int hopCount;
    TableEntry *pNbr;                 // F3: unused
    EV_DEBUG << "handleLowerMsg..." <<endl;
    Ptr<MiximMintRoutePkt> netwMsg         = msg->removeAtFront<MiximMintRoutePkt>();   // check_and_cast<MintRoutePkt*>(msg)
    initialSrcAddr                         = netwMsg->getInitialSrcAddr();
    const int& finalDestAddr               = netwMsg->getFinalDestAddr();   // const LAddress::L3Type&
    const int& srcAddr                     = netwMsg->getSrcAddr();         // const LAddress::L3Type&
    data                                   = netwMsg->getData();
    hopCount                               = netwMsg->getHopCount();


    // F2: MacToNetwControlInfo -> the radio's INET tags. F3: both unused, as in MiXiM.
    double rssi = msg->getTag<SignalPowerInd>()->getPower().get();   // static_cast<MacToNetwControlInfo*>(netwMsg->getControlInfo())->getRSSI();
    double ber = msg->getTag<ErrorRateInd>()->getBitErrorRate();     // static_cast<MacToNetwControlInfo*>(netwMsg->getControlInfo())->getBitErrorRate();
    int payloadType = netwMsg->getPayloadType();
    EV_DEBUG << "receive a message :: initAddr=" << initialSrcAddr << " finalAddr=" << finalDestAddr;
    EV_INFO << " srcAddr=" << srcAddr << " desAddr=" << netwMsg->getDestAddr();
    EV_INFO << " hopCount=" << hopCount << " with data= " << data;

    int iNbr;
    //edited by pom 05/11/2012
    if(isDead){
        EV_DEBUG << "I am dead !! " << endl;
        delete msg;
        return;
    }else{

    switch(payloadType)
    {
      case BEACON_PACKET:
          gbCurrentFloodHopCount = netwMsg->getHopCount();

          EV_DEBUG << "BEACON_PACKET with seq num=" <<  netwMsg->getSeqNum() << " with hop count=" <<  gbCurrentFloodHopCount<< endl;
          // F3: passes gbCurrentFloodSeqNo (this node's own route-flood counter), not the
          // beacon's sequence number, as in MiXiM.
          updateNbrCounters(srcAddr,payloadType,gbCurrentFloodSeqNo,gbCurrentFloodHopCount,&iNbr );
          printNeighborTable();

          // F3: the received beacon is never deleted (MiXiM's `delete netwMsg` is commented out).

          break;
      case ROUTE_PACKET:
          msg->insertAtFront(netwMsg);                 // F2: the chunk back into its Packet
          onReceiveRoutePkt(msg);                      // onReceiveRoutePkt(netwMsg);
          break;
      case SENSING_PACKET:

          EV_DEBUG << "SENSING_PACKET" << endl;
              seqNo    = netwMsg->getSeqNum();
              EV_DEBUG << "received data packet: intialSrcAddr=" << initialSrcAddr << " srcAddr= " << srcAddr;
              EV_INFO << " netwMsg->getDestAddr()=" << netwMsg->getDestAddr() ;
              EV_INFO << " seqNo = " << seqNo << "hopCount= " << hopCount << " gbCurrentHopCount= " << gbCurrentHopCount;
              EV_INFO << " data = " << data << endl;


              if(netwMsg->getDestAddr()==-1){
                  updateNbrCounters(srcAddr,payloadType,seqNo, gbCurrentHopCount, &iNbr );
                  printNeighborTable();
                  isDuplicate = findRcvedPktTblEntry(initialSrcAddr,srcAddr,data, payloadType);

                  if((isDuplicate==ROUTE_INVALID)){
                       updateRcvPktTbl(initialSrcAddr, srcAddr, data, payloadType);
                       printRcvedPktTable();
                  }
              }

              // F3: a duplicate (isDuplicate != ROUTE_INVALID) is never deleted, as in MiXiM.
              if((isDuplicate==ROUTE_INVALID)){

              if(finalDestAddr==myNetwAddr){
                 EV_DEBUG << "it is my message, send up data=" << data << endl;
                 EV_DEBUG << "getSRc=" << netwMsg->getSrcAddr() << endl;
                 netwMsg->setInitialSrcAddr(initialSrcAddr);
                 netwMsg->setData(data);
                 netwMsg->setHopCount(gbCurrentHopCount);
                 nbDataPacketsReceived++;
                 msg->insertAtFront(netwMsg);          // F2: the chunk back into its Packet
                 // F2 (tags only): MiXiM's sendUp writes to the one upper gate; INET's
                 // NetworkProtocolBase::sendUp picks the socket by PacketProtocolTag and reads
                 // L3AddressInd. The upper protocol is SensorApp's (Protocol::manet, the only
                 // upper layer in these harnesses); the addresses are MiXiM's ints (F4). MiXiM
                 // sends the MintRoutePkt itself up (decapsMsg is never called), so does this.
                 msg->addTagIfAbsent<PacketProtocolTag>()->setProtocol(&Protocol::manet);
                 msg->addTagIfAbsent<L3AddressInd>()->setSrcAddress(ModuleIdAddress(netwMsg->getInitialSrcAddr()));
                 msg->addTagIfAbsent<L3AddressInd>()->setDestAddress(ModuleIdAddress(myNetwAddr));
                 sendUp(msg);                          // sendUp(netwMsg);
              }else{
                 EV_DEBUG << "initial src addr 2 = " << netwMsg->getInitialSrcAddr() << endl;
                 const cObject* pCtrlInfo = NULL;       // F3: unused once removeControlInfo is a tag clear

                 if(netwMsg->getDestAddr()!=-1){
                     isDuplicate = findRcvedPktTblEntry(initialSrcAddr,srcAddr,data, payloadType);

                     if((isDuplicate==ROUTE_INVALID)){
                       updateRcvPktTbl(initialSrcAddr, srcAddr, data, payloadType);
                       printRcvedPktTable();
                     }else{
                      EV_DEBUG << "cycling changing new Parent" << endl;

                      printNeighborTable();
                      chooseParent();
                      sendRouteBroadcast();
                      EV_DEBUG << "cycling-gbCurrentSeqNo (before)=" << gbCurrentSeqNo << endl;
                      gbCurrentSeqNo--;
                      EV_DEBUG << "cycling-gbCurrentSeqNo (after)=" << gbCurrentSeqNo << endl;
                     }
                 }

                 bool result = selectRoute(netwMsg);   // F3: result unused, as in MiXiM

                 int nextHop = netwMsg->getDestAddr();  // LAddress::L3Type
                 EV_DEBUG << "initial src addr 3 = " << netwMsg->getInitialSrcAddr() << endl;
                 MacAddress macAddr;                    // LAddress::L2Type

                 EV_DEBUG << "getRoute=" << finalDestAddr << endl;
                 EV_DEBUG << "int src=" << netwMsg->getInitialSrcAddr() << " fwd=" << netwMsg->getDestAddr() << endl;
                 EV_DEBUG << "sending data to " << nextHop << endl;
                 netwMsg->setSrcAddr(myNetwAddr);

                 if(nextHop == -1) {                    // LAddress::isL3Broadcast( nextHop ) (== L3BROADCAST, F4)
                         EV_DEBUG << "sendDown: nHop=L3BROADCAST -> message has to be broadcasted"
                         << " -> set destMac=L2BROADCAST\n";
                         macAddr = MacAddress::BROADCAST_ADDRESS;   // LAddress::L2BROADCAST
                  }else{
                        macAddr = macOf(nextHop);       // arp->getMacAddr(nextHop);
                        EV_DEBUG << "nextHopAddr= " << macAddr << endl;
                 }
                 msg->clearTags();                      // pCtrlInfo = netwMsg->removeControlInfo();

                 msg->insertAtFront(netwMsg);           // F2: the chunk back into its Packet
                 setDownControlInfo(msg, macAddr);      // setDownControlInfo(netwMsg, macAddr);
                 EV_DEBUG << "sendDown " << endl;
                 sendDown(msg);                         // sendDown(netwMsg);
                 nbDataPacketsForwarded++;
                 }

                 }
          break;

       }
    }
}
#pragma clang diagnostic pop

// route the packet
// F2: pdataPkt is the mutable header chunk (MiXiM: the MintRoutePkt). MiXiM's
// `const LAddress::L3Type& finalDestAddr` aliases the message's field; here the getter
// returns a copy. Checked unobservable: finalDestAddr is never read in this function, and
// the callers never write finalDestAddr after selectRoute (MiXiM sets it only at lines
// 255 and 806, outside every path through here). F3: iNbr, pNbr, id, isDuplicate,
// finalDestAddr and payloadType are unused, as in MiXiM; `gpCurrentParent->id !=
// TOS_UART_ADDR` is MiXiM's TinyOS test, always true here.
bool MiximMintRoute::selectRoute(const Ptr<MiximMintRoutePkt>& pdataPkt)
{
    EV_DEBUG << " ::selecting route..." << endl;

   int iNbr;
   TableEntry *pNbr;
   int id;
   bool fIsDuplicate;
   bool Result = true;
   int isDuplicate;
   int nbHopCount;

   const int& finalDestAddr  = pdataPkt->getFinalDestAddr();   // const LAddress::L3Type&
   int payloadType = pdataPkt->getPayloadType();

   EV_DEBUG << "pdataPkt->Init = " << pdataPkt->getInitialSrcAddr() << " pdata->src=" << pdataPkt->getSrcAddr() << endl;




      if (gpCurrentParent == NULL) {
          // If the msg is locally generated, then send it to the broadcast address
          // This is necessary to seed the network.
          EV_DEBUG << " check point::no routing table...so broadcasting a message..." << endl;
          EV_DEBUG << " data = " << data << endl;
          EV_DEBUG << " InitialSrcAddr()= " << pdataPkt->getInitialSrcAddr() << endl;
          EV_DEBUG << " srcAddr()= " << pdataPkt->getSrcAddr() << endl;
          if ((pdataPkt->getInitialSrcAddr()== myNetwAddr) &&
              (pdataPkt->getSrcAddr() == myNetwAddr)) {
              pdataPkt->setSrcAddr(myNetwAddr);
              pdataPkt->setHopCount(gbCurrentHopCount);
              EV_DEBUG << "gbCurrentSeqNo=" << gbCurrentSeqNo << endl;
              pdataPkt->setSeqNum(gbCurrentSeqNo);
              pdataPkt->setData(data);
              pdataPkt->setNbHops(0);
              gbCurrentSeqNo++;
              EV_DEBUG << "broadcast address = " << -1;   // LAddress::L3BROADCAST
              EV_INFO << " data = " << data;
              EV_INFO << " gbCurrentHopCount=" << gbCurrentHopCount;
              EV_INFO << " nbHops=" << pdataPkt->getNbHops();
              EV_INFO << " gbCurrentSeqNo=" << gbCurrentSeqNo << endl;
              pdataPkt->setDestAddr(-1);                  // LAddress::L3BROADCAST
              return true;
          }

          else {
              nbHopCount = pdataPkt->getNbHops();
              EV_DEBUG << " nbHopCount-1=" << nbHopCount+1;
              pdataPkt->setNbHops(nbHopCount+1);
              return false;
          }
      }else{
          EV_DEBUG << "gpCurrent id = " << gpCurrentParent->id << endl;



      EV_DEBUG << "gbCurrentHopCount=" << gbCurrentHopCount << " pdataPkt->getHopCount()=" << pdataPkt->getHopCount() << endl;
      EV_DEBUG << "nbHopCount=" << pdataPkt->getNbHops() << endl;
      nbHopCount = pdataPkt->getNbHops();

      fIsDuplicate = false;
       if ((pdataPkt->getInitialSrcAddr() == myNetwAddr) &&
           (pdataPkt->getSrcAddr() == myNetwAddr)) {
           EV_DEBUG << "fIsDuplicate=false" << endl;
           fIsDuplicate = false;
       }
       else {
          fIsDuplicate = updateNbrCounters(pdataPkt->getSrcAddr(),pdataPkt->getPayloadType(), pdataPkt->getSeqNum(),pdataPkt->getHopCount(),  &iNbr);
       }

       if (!fIsDuplicate) {
           pdataPkt->setSrcAddr(myNetwAddr);
           pdataPkt->setHopCount(gbCurrentHopCount);
           pdataPkt->setData(data);
           if ((pdataPkt->getInitialSrcAddr() == myNetwAddr) && (pdataPkt->getSrcAddr() == myNetwAddr)) pdataPkt->setNbHops(0);
           else pdataPkt->setNbHops(nbHopCount+1);
           if (gpCurrentParent->id != TOS_UART_ADDR) {
               EV_DEBUG << "gbCurrentSeqNo=" << gbCurrentSeqNo << endl;
               pdataPkt->setSeqNum(gbCurrentSeqNo);
               gbCurrentSeqNo++;
           }

           EV_DEBUG << " check point sending packet to " << gpCurrentParent->id  ;
           EV_INFO << " initial src = " << pdataPkt->getInitialSrcAddr() ;
           EV_INFO << " src = " << pdataPkt->getSrcAddr();
           EV_INFO << " data = " << data;
           EV_INFO << " hopCount=" << gbCurrentHopCount;
           EV_INFO << " gbCurrentSeqNo=" << gbCurrentSeqNo;
           EV_DEBUG << " nbHopCount-2=" << pdataPkt->getNbHops() <<endl;
           pdataPkt->setDestAddr(gpCurrentParent->id);
           if(pdataPkt->getInitialSrcAddr() != myNetwAddr){
               updateDescendant(pdataPkt->getInitialSrcAddr());
           }


       }
       else {
            pdataPkt->setNbHops(nbHopCount+1);
            EV_DEBUG << " nbHopCount-3=" << pdataPkt->getNbHops()<< endl;
           Result = false;
        }
      }
   return Result;

}

// when receive a packet, it means that the src node is my child;
// so I will update my neighbor table if he is in the table
void MiximMintRoute::updateDescendant(int id)
{
    EV_DEBUG << "updateDescendant id =" << id << endl;
    int indes = findEntry(id);
    if (indes == (int) ROUTE_INVALID) { return;}
    else{
        NeighborTbl[indes].childLiveliness = MAX_DESCENDANT_LIVE;
    }
}

void MiximMintRoute::onReceiveRoutePkt(Packet *pkt)
{
   EV_DEBUG <<  " :: (check) on receive route pkt" << endl;
   Ptr<const MiximMintRoutePkt> rcvPacket;               // MintRoutePkt *rcvPacket;
    rcvPacket = pkt->peekAtFront<MiximMintRoutePkt>();   // check_and_cast<MintRoutePkt *>(pkt);

    int senderID        = rcvPacket->getSrcAddr();
    int destinationID   = rcvPacket->getDestAddr();      // F3: unused, as in MiXiM
    int sequenceNumber  = rcvPacket->getSeqNum();
    int payloadType     = rcvPacket->getPayloadType();
    int hopCount        = rcvPacket->getHopCount();
    EV_DEBUG <<  " :: hopCount="  << hopCount << endl;
    int iNbr;
    EV_DEBUG << "before nbr" << endl;
    printNeighborTable();
    updateNbrCounters(senderID,payloadType,sequenceNumber,hopCount, &iNbr );
    printNeighborTable();

    NeighborTbl[iNbr].parent = rcvPacket->getParent();
    NeighborTbl[iNbr].hop = hopCount;
    NeighborTbl[iNbr].cost = rcvPacket->getCost();
    EV_DEBUG <<   " id is " <<  NeighborTbl[iNbr].id << " :: my parent is" <<  NeighborTbl[iNbr].parent << endl;

    // If it is no longer my child, clear it
    if ( NeighborTbl[iNbr].childLiveliness > 0 && rcvPacket->getParent() != myNetwAddr )
        NeighborTbl[iNbr].childLiveliness = 0;

    // find out my address, extract the estimation
    for ( int i = 0; i < rcvPacket->getEstEntries(); i++ )
    {
        if (rcvPacket->getEstList( i ).id == myNetwAddr)
        {
            NeighborTbl[iNbr].sendEst = rcvPacket->getEstList( i ).receiveEst;// update my send link estimate from neighbor's receive link estimate
            NeighborTbl[iNbr].liveliness = LIVELINESS;
        }
    }
    EV_DEBUG << "table after update sendEST" << endl;
    printNeighborTable();
    delete pkt;
}


void MiximMintRoute::handleLowerCommand(cMessage *msg)
{
    delete msg;
}

// F2: msg is INET's SensorApp packet (MiXiM: an ApplPkt). SensorApp carries no sensed value,
// sequence number or source field (a ByteCountChunk only), so the three ApplPkt reads below
// are substituted; see the design's F2 table and task-4-report Concern 1 for `data`.
void MiximMintRoute::handleUpperPacket(Packet* msg)
{
    bool result;                      // F3: unused, as in MiXiM

    if(isDead){
        EV_DEBUG << "I am dead !! " << endl;
        delete msg;
        return;
    }else{

    Packet *m = msg;                  // ApplPkt *m = static_cast<ApplPkt *>(msg);
    EV_DEBUG << "handleUpperMsg data = " << 0.0 << endl;              // m->getData(): none in SensorApp
    EV_DEBUG << "with seq Num = " << "-" << endl;                     // m->getSeqNum(): none in SensorApp
    EV_DEBUG << "from source id =" << myNetwAddr << endl;             // m->getSrcAddr(): MiXiM's myAppAddr = the host index = myNetwAddr
    EV_DEBUG << "size=" << m->getTotalLength().get() <<endl;          // m->getBitLength()
    initialSrcAddr = myNetwAddr;

    int finalDestAddr;                // LAddress::L3Type
    int nextHopAddr;                  // LAddress::L3Type
    MacAddress nextHopMacAddr;        // LAddress::L2Type
    Packet *packet = new Packet(msg->getName(), DATA);   // MintRoutePkt* pkt = new MintRoutePkt(msg->getName(), DATA);
    Ptr<MiximMintRoutePkt> pkt = makeShared<MiximMintRoutePkt>();
    Ptr<L3AddressReq> cInfo = msg->removeTagIfPresent<L3AddressReq>();   // cObject* cInfo = msg->removeControlInfo();

    pkt->setChunkLength(B(headerLength));               // pkt->setByteLength(headerLength);
    data = 0.0;                                         // data = m->getData(); (F2 gap: SensorApp has no data; 0.0 as INET's MintRoute port)
    updateRcvPktTbl(initialSrcAddr, myNetwAddr, data, SENSING_PACKET);


    if ( cInfo == nullptr ) {         // cInfo == NULL
        EV_INFO << "MintRoute warning: Application layer did not specifiy a destination L3 address\n"
           << "\tusing broadcast address instead\n";
        finalDestAddr = -1;           // LAddress::L3BROADCAST
    }
    else {
        // F2/F4: NetwControlInfo::getAddressFromControlInfo(cInfo) -> netwAddrOf(the
        // L3AddressReq tag's destination), MiXiM's integer address (see the header).
        EV_INFO <<"MintRoute: CInfo removed, netw addr="<< netwAddrOf(cInfo->getDestAddress()) <<endl;
        finalDestAddr = netwAddrOf(cInfo->getDestAddress());
        // delete cInfo;  (the tag is a Ptr, freed with it)
    }
    pkt->setInitialSrcAddr(initialSrcAddr);
    pkt->setFinalDestAddr(finalDestAddr);
    pkt->setSrcAddr(myNetwAddr);
    pkt->setHopCount(ROUTE_INVALID);
    pkt->setPayloadType(SENSING_PACKET);
    pkt->setData(data);

    // F3: MiXiM's dangling else, kept: `nextHopAddr = pkt->getDestAddr();` runs on both
    // branches, so a broadcast final destination takes the header's unset destAddr.
    if (finalDestAddr == -1)          // LAddress::isL3Broadcast(finalDestAddr)
        nextHopAddr = -1;             // LAddress::L3BROADCAST
    else
    result = selectRoute(pkt);
    nextHopAddr = pkt->getDestAddr();
    EV_DEBUG << "sending data to next hop=" << nextHopAddr << endl;

    if (nextHopAddr == -1) {          // LAddress::isL3Broadcast(nextHopAddr)
        // it's a flood.
        nextHopMacAddr = MacAddress::BROADCAST_ADDRESS;   // LAddress::L2BROADCAST
        pkt->setIsFlood(1);
        pkt->setSeqNum(floodSeqNumber);
        floodSeqNumber++;
        EV_DEBUG << "floodSeqNumber=" << floodSeqNumber << endl;
    }
    else {
        pkt->setIsFlood(0);
        nextHopMacAddr = macOf(nextHopAddr);   // arp->getMacAddr(nextHopAddr);
    }
    EV_DEBUG << "sending data down to Mac " << nextHopAddr << endl;

    setDownControlInfo(packet, nextHopMacAddr);         // setDownControlInfo(pkt, nextHopMacAddr);
    assert(msg);                                        // assert(static_cast<cPacket*>(msg));
    packet->insertAtBack(msg->peekData());              // pkt->encapsulate(static_cast<cPacket*>(msg));
    delete msg;                                         //   (F2: the upper data now lives in packet)
    packet->insertAtFront(pkt);                         // F2: the chunk into its Packet
    sendDown(packet);                                   // sendDown(pkt);
    nbDataPacketsSent++;
    }
}

void MiximMintRoute::finish()
{
    if (stats) {
        recordScalar("nbDataPacketsForwarded", nbDataPacketsForwarded);
        recordScalar("nbDataPacketsReceived", nbDataPacketsReceived);
        recordScalar("nbDataPacketsSent", nbDataPacketsSent);
    }
    printNeighborTable();
    if(gpCurrentParent == NULL) EV_DEBUG << "my parent id = NULL \n\n"  << endl;
    else EV_DEBUG << "my parent id = " << gpCurrentParent->id << "\n\n"<< endl;

    EV_DEBUG << "\n\n nbDataPacketsSent = " << nbDataPacketsSent;
    EV_INFO << " nbDataPacketsForwarded = " << nbDataPacketsForwarded ;
    EV_INFO << " nbDataPacketsReceived = " << nbDataPacketsReceived;
    EV_INFO << " gbCurrentSeqNo=" << gbCurrentSeqNo << endl;

    printRcvedPktTable();



}

// F3: the old/new parent decision below sits INSIDE the for loop, as in MiXiM (its braces
// close the loop after it), so it runs once per candidate neighbour.
void MiximMintRoute::chooseParent()
{
    EV_DEBUG << "\n\n choosing Parent  " << endl;

    TableEntry *pNbr;
    int ulNbrLinkCost = 0xffff;
    int ulNbrTotalCost = 0xffff;
    int oldParentCost = 0xffff;
    int oldParentLinkCost = 0xffff;
    int ulMinTotalCost = 0xffff;
    TableEntry* pNewParent = NULL;
    TableEntry* pOldParent = NULL;

    if (myNetwAddr == sinkAddress) return;

    // Choose the parent based on minimal hopcount and cost.
    // There is a special case for choosing a base-station as it's
    // receiveEst may be zero (it's not sending any packets)
    for (int i = 0;i < ROUTE_TABLE_SIZE;i++) {
        pNbr = &NeighborTbl[i];
        if (!(pNbr->flags & NBRFLAG_VALID)) continue;       // not valid entry
        EV_DEBUG << "neighbour id = " << pNbr->id<< endl;
        EV_DEBUG << "isDead = " << isDead << endl;
        simtime_t duration = simTime() - (simtime_t)enDeadT;   // F3: unused
        EV_DEBUG << "simTime=" << simTime() << " deadTime=" << enDeadT << endl;
        if((enDead == true) && (simTime() >= enDeadT )){
            if(pNbr->id == enDeadNode) {EV_DEBUG << "this dead node can't be my parent" << endl; continue;}
        }
        if (pNbr->parent == myNetwAddr){EV_DEBUG << "my child can't be my parent" << endl; continue;}
        if (pNbr->hop == ROUTE_INVALID){EV_DEBUG << "his hop to sink is unknown, so... " << endl; continue;}           // his hop to sink is unknown, so...
        if (pNbr->cost ==  ROUTE_INVALID){EV_DEBUG << "his cost to sink is unknown, so " << endl; continue;}         // his cost to sink is unknown, so...
        if (pNbr->sendEst < linkQtyThreshold || pNbr->receiveEst < linkQtyThreshold){EV_DEBUG << "he is not a good neighbor " << endl; continue;}// he is not a good neighbor

        if (pNbr->childLiveliness > 0) {
            EV_DEBUG << "neighbour id = " << pNbr->id << " I was his parent recently, so... " << endl;
            continue;
        }            // I was his parent recently, so... (avoid cycle?)

        // cost to the neighbor
        ulNbrLinkCost = evaluateCost(0, pNbr->sendEst,pNbr->receiveEst);

        // cost to the sink via the  neighbor
        ulNbrTotalCost = evaluateCost(pNbr->cost, pNbr->sendEst,pNbr->receiveEst);

       EV_DEBUG << "neighbour id = " << pNbr->id << " ";


       if (pNbr == gpCurrentParent) {
                pOldParent = pNbr;
                oldParentCost = ulNbrTotalCost;
                oldParentLinkCost = ulNbrLinkCost;
                continue;
       }
       EV_DEBUG << " ulNbrLinkCost = " << ulNbrLinkCost << " ulNbrTotalCost = " << ulNbrTotalCost;

       // find min cost
       if (ulMinTotalCost > ulNbrTotalCost) {
           EV_INFO << "ulMinTotalCost > ulNbrTotalCost" << "\n";
           ulMinTotalCost = ulNbrTotalCost;
           pNewParent = pNbr;
       }else{
           EV_INFO << "\n";
       }


            EV_DEBUG << "ulMinTotalCost = " << ulMinTotalCost << " ulNbrTotalCost= " <<  ulNbrTotalCost << endl;
            //now pick between old and new.
            if(pNewParent == NULL) {
                //use the old parent unless it is null;
                pNewParent = pOldParent;
                ulMinTotalCost = oldParentCost;
            } else if((pOldParent != NULL) &&
                (oldParentCost < (SWITCH_THRESHOLD + ulMinTotalCost))){
                //both valid, but use the old parent
                EV_DEBUG << "both valid, but use the old parent" << endl;
                pNewParent = pOldParent;
                ulMinTotalCost = oldParentCost;
            }

            if (pNewParent) {

                gpCurrentParent = pNewParent;
                gbCurrentHopCount = pNewParent->hop + 1;
                gbCurrentCost = ulMinTotalCost >> 6; //cost of parent

                EV_DEBUG << "choosing a parent with gbCurrentHopCount = " << gbCurrentHopCount << endl;

            } else {

                gpCurrentParent = NULL;
                gbCurrentHopCount = ROUTE_INVALID;
                gbCurrentCost = ROUTE_INVALID;
            }

    }
    if(gpCurrentParent == NULL) EV_DEBUG << "my parent id = NULL"  << endl;
    else {EV_DEBUG << "my parent id = " << gpCurrentParent->id << endl;
    EV_DEBUG << "1. choosing a parent with gbCurrentHopCount = " << gbCurrentHopCount << endl;
    EV_DEBUG << "ulMinTotolCost = " <<ulMinTotalCost << endl;
    EV_DEBUG << "gCurrentCost=" << gbCurrentCost << endl;
    EV_DEBUG << "gCurrentCost<<6=" << ((int)gbCurrentCost << 6) << endl;}

}

// broadcast route packet to seed and maintain the network;
// the route packet will inlcude my parent, my hopcount to sink and my neighbors' infomation;
// in fact, it uses distance vector algorithm
void MiximMintRoute::sendRouteBroadcast(void)
{
    EV_DEBUG <<  "sending route broadcast" << endl;
    EV_DEBUG << " (check) send route broadcast" << gbCurrentHopCount << endl;
    int i,j;
    int last_index_added = 0;

    Ptr<MiximMintRoutePkt> packet2Mac;   // MintRoutePkt *packet2Mac;
    Packet *packet = new Packet("Route-broadcast-packet", ROUTE_FLOOD);   // packet2Mac = new MintRoutePkt("Route-broadcast-packet", ROUTE_FLOOD);
    packet2Mac = makeShared<MiximMintRoutePkt>();

    // record my parent and cost
    int parent = (gpCurrentParent) ? gpCurrentParent->id : ROUTE_INVALID;
    packet2Mac->setParent( parent );
    packet2Mac->setCost( gbCurrentCost );

    // record my neighbors (only 'good' neighbors)
   for (i = 0,j = 0;i < ROUTE_TABLE_SIZE && j < MAX_RPESTENTRIES; i++)
    {
        int table_index = i + last_entry_sent + 1;  // from the entry after the last sending
        if(table_index >= ROUTE_TABLE_SIZE) table_index -=ROUTE_TABLE_SIZE;

        if (NeighborTbl[table_index].flags & NBRFLAG_VALID && NeighborTbl[table_index].receiveEst > 30) //100
        {
          RPEstEntry rpe;
            rpe.id = NeighborTbl[table_index].id;
            rpe.receiveEst = NeighborTbl[table_index].receiveEst;
            packet2Mac->setEstList(j,rpe);

            j ++;
           last_index_added = table_index;
           EV_INFO << "rpe.id = " << rpe.id << "\t" \
                   << "rpe.recieveEst = " << rpe.receiveEst << endl;
   }
   }

   last_entry_sent = last_index_added;
    packet2Mac->setEstEntries( j );

    packet2Mac->setInitialSrcAddr(myNetwAddr);
    packet2Mac->setSrcAddr(myNetwAddr);
    packet2Mac->setDestAddr(-1); //broadcast   (LAddress::L3BROADCAST)

    packet2Mac->setHopCount(gbCurrentHopCount);
    packet2Mac->setSeqNum(gbCurrentFloodSeqNo);

    gbCurrentFloodSeqNo++;
    packet2Mac->setPayloadType(ROUTE_PACKET);
    packet2Mac->setChunkLength(B(headerLength));    // not true lenghth, only for test   (setByteLength(headerLength))
    packet->insertAtFront(packet2Mac);              // F2: the chunk into its Packet
    setDownControlInfo(packet, MacAddress::BROADCAST_ADDRESS);   // setDownControlInfo(packet2Mac, LAddress::L2BROADCAST);
    EV_DEBUG << "starting sending route... " << endl;
    sendDown(packet);

}

int  MiximMintRoute::evaluateCost(int cost, int sendEst, int receiveEst) {
    int transEst = (int) sendEst * (int) receiveEst;
    EV_DEBUG << "sendEst=" << sendEst << " receiveEst=" << receiveEst << " cost = " << cost << endl;
    EV_DEBUG << "transEst = " << transEst << endl;
    int immed = ((int) 1 << 24); //assigns immed the result of shifting 1 to the left by  24 bits
    EV_DEBUG << "immed 0 = " <<  immed << endl;
    if (transEst == 0) return ((int) 1 << (int) 16);
    // DO NOT change this LINE! mica compiler is WEIRD!
    immed = immed / transEst;
    EV_DEBUG << "immed 1 = " << immed << endl;
    EV_DEBUG << "cost = " << ((int) cost << 6) << endl;
    immed += ((int) cost << 6);
    EV_DEBUG << "immed 2 = " << immed << endl;
    return immed;
}

void MiximMintRoute::updateNeighborTable(void)
{
    EV_DEBUG << "updateNieghborTable..." <<endl;
    TableEntry *pNbr;
    int i = 0;

    gwEstTicks++;
    gwEstTicks %= ESTIMATE_TO_ROUTE_RATIO;  // estimate every ESTIMATE_TO_ROUTE_RATIO ticks

    for(i = 0; i < ROUTE_TABLE_SIZE; i++) {
        pNbr = &NeighborTbl[i];
        int a = (pNbr->flags & NBRFLAG_VALID);   // F3: unused
        if (pNbr->flags & NBRFLAG_VALID) {
            if (gwEstTicks == 0)
            {
                updateEst(pNbr);
            }

        }
    }
}

// F3: rcvPktTblIdx is never bounded or wrapped, as in MiXiM: past ROUTE_TABLE_SIZE (1000)
// entries this writes beyond rcvedPktTbl (MiXiM's overrun, kept; the probe records the index).
void MiximMintRoute::updateRcvPktTbl(const int& initialSrcAddr, const int& srcAddr, double data, int payLoadType)
{
    EV_DEBUG << "updateRcvPktTbl...:: initialAddr=" << initialSrcAddr << " srcAddr=" << srcAddr << " data=" << data << endl;
    RcvedTableEntry *pNbr;

    pNbr = &rcvedPktTbl[rcvPktTblIdx];
    pNbr->initialSrcAddr = initialSrcAddr;
    pNbr->srcAddr = srcAddr;
    pNbr->data = data;
    pNbr->flags = (NBRFLAG_VALID | NBRFLAG_NEW);
    pNbr->payloadType = payLoadType;
    rcvPktTblIdx++;
}

// F3: srcAddr is not compared (MiXiM's srcAddr test is commented out), so the duplicate key
// is (initialSrcAddr, data, payloadType).
int MiximMintRoute::findRcvedPktTblEntry(const int& initialSrcAddr, const int& srcAddr, double data, int payLoadType)
{
    EV_DEBUG << "findRcvedPktTblEntry...initialSrcAddr = " << initialSrcAddr  << " payLoadType=" << payLoadType <<endl;
    for (int i = 0; i < ROUTE_TABLE_SIZE; i++) {
        if ((rcvedPktTbl[i].flags & NBRFLAG_VALID) && (rcvedPktTbl[i].initialSrcAddr == initialSrcAddr) && (rcvedPktTbl[i].data==data) && (rcvedPktTbl[i].payloadType== payLoadType)) {
            return i;
        }
    }

    return ROUTE_INVALID;
}

// update my neighbor table when I receive a packet
// F3: for a ROUTE_PACKET nothing is counted (the whole body is under
// `payLoadType != ROUTE_PACKET`); only the index is returned, as in MiXiM.
bool MiximMintRoute::updateNbrCounters(int saddr, int payLoadType, int seqno, int hopCount, int *NbrIndex)
{
    EV_DEBUG << "updateNbrCounters...:: saddr=" << saddr << " seqno=" << seqno << endl;
    TableEntry *pNbr;
    int sDelta;
    int iNbr;
    bool Result = false;                // Result is TRUE if message is a duplicate

    iNbr = findPreparedIndex(saddr);
    pNbr = &NeighborTbl[iNbr];
    sDelta = (seqno - NeighborTbl[iNbr].lastSeqno - 1);

    EV_DEBUG << "updateNbrCounters...:: node id=" << pNbr->id << endl;
    EV_DEBUG << "updateNbrCounters...:: saddr=" << saddr << " NeighborTbl[iNbr].lastSeqno=" << NeighborTbl[iNbr].lastSeqno << endl;
    EV_DEBUG << " seqno = " << seqno << endl;
    EV_DEBUG << "updateNbrCounters...:: sDelta=" << sDelta << endl;
    EV_DEBUG << "payLoadType = " << payLoadType << endl;

    if(payLoadType != ROUTE_PACKET){
    if(NeighborTbl[iNbr].lastSeqno > seqno){
       NeighborTbl[iNbr].missed = 0;
       NeighborTbl[iNbr].received = 0;
       NeighborTbl[iNbr].flags = (NBRFLAG_VALID | NBRFLAG_NEW) ^ NBRFLAG_EST_INIT ;

   }

        EV_DEBUG << " pNbr->flags = " << pNbr->flags << endl;

        if (pNbr->flags & NBRFLAG_NEW) {
            pNbr->received++;
            pNbr->lastSeqno = seqno;
            EV_DEBUG << "old pNbr->flags NBRFLAG_NEW = " << pNbr->flags << endl;
            pNbr->flags ^= NBRFLAG_NEW;
            pNbr->hop  = hopCount;
            EV_DEBUG << " NBRFLAG_NEW NBRFLAG_NEW = " << NBRFLAG_NEW << endl;
            EV_DEBUG << "new pNbr->flags NBRFLAG_NEW = " << pNbr->flags << endl;
            EV_DEBUG << "not update pNbr->missed = " <<  endl;

        }
        else if (sDelta >= 0) {
            pNbr->missed += sDelta;
            pNbr->received++;
            pNbr->lastSeqno = seqno;
            pNbr->hop  = hopCount;
            EV_DEBUG << "update pNbr->missed = " << pNbr->missed << endl;


        }
        else if (sDelta < ACCEPTABLE_MISSED) {
        // Something happend to this node.  Reinitialize it's state
            newEntry(iNbr,saddr);
            pNbr->received++;
            pNbr->lastSeqno = seqno;
            pNbr->hop  = hopCount;
            EV_DEBUG << "old pNbr->flags = " << pNbr->flags << endl;
            pNbr->flags ^= NBRFLAG_NEW;
            EV_DEBUG << " NBRFLAG_NEW = " << NBRFLAG_NEW << endl;
            EV_DEBUG << "new pNbr->flags = " << pNbr->flags << endl;
            EV_DEBUG << "not update pNbr->missed = " <<  endl;

      }
        else {
            EV_DEBUG << "not update pNbr->missed result= true" <<  endl;

            Result = true;
        }
    }
    *NbrIndex = iNbr;
    return Result;

}



/**
* Get neighbor table entry corresponding to the given address.
* If current entry doesn't exist, then create one, possibly
* evicting a previous entry.
* XXX - what if it evicts the parent???
*
* @author terence
* @param id, node id
* @return index
*/
int MiximMintRoute::findPreparedIndex(int id)
{
    EV_DEBUG << "findPreparedIndex..." <<endl;
    int indes = findEntry(id);
    if (indes == (int) ROUTE_INVALID) {
        indes = findEntryToBeReplaced();
        newEntry(indes, id);
    }
    return indes;
}

/**
* This function determines which entry should be replace
* in this case, we find the one with the lease send estimate
* @author terence
* @param void
* @return index of the table
*/
int MiximMintRoute::findEntryToBeReplaced()
{
    EV_DEBUG << "findEntryToBeReplaced..." <<endl;
    int minSendEst = 0xffff;
    int minSendEstIndex = ROUTE_INVALID;
    for (int i = 0; i < ROUTE_TABLE_SIZE; i++) {
        if ((NeighborTbl[i].flags & NBRFLAG_VALID) == 0) {
            return i;
        }

        if (minSendEst >= NeighborTbl[i].sendEst) {
            minSendEst = NeighborTbl[i].sendEst;
            minSendEstIndex = i;
        }
    }
    return minSendEstIndex;
}

/**
* Return index into neighbor table of the given node addr
* @author terence
* @param id
* @return index, if not found return ROUTE_INVALID
*/
int MiximMintRoute::findEntry(int id)
{
    EV_DEBUG << "findEntry..." <<endl;
    for (int i = 0; i < ROUTE_TABLE_SIZE; i++) {
        if ((NeighborTbl[i].flags & NBRFLAG_VALID) && NeighborTbl[i].id == id) {
            return i;
        }
    }
    return ROUTE_INVALID;
}


// update the receive estimate of the neighbor
// using WMEWMA algorithm
void MiximMintRoute::updateEst(TableEntry *Nbr)
{
    EV_DEBUG << "updateEst..." <<endl;
    int usExpTotal, usActTotal, newAve;
    int a = Nbr->flags & NBRFLAG_NEW;   // F3: unused

    usExpTotal = ESTIMATE_TO_ROUTE_RATIO;   //
    usActTotal = Nbr->received + Nbr->missed;

    if (usActTotal < usExpTotal) {
        usActTotal = usExpTotal;
    }

    newAve = ((int) 255 * (int)Nbr->received) / (int)usActTotal;

    EV_DEBUG << "test=" << (255 * Nbr->received) << endl;
    EV_DEBUG << "num recieved = " << (int)Nbr->received << " usActTotal = " << (int)usActTotal << " maxbeacon=" << maxbeacon << endl;
    EV_DEBUG << "newAve = " << newAve << endl;

    // prepare for next estimate
    Nbr->missed = 0;
    Nbr->received = 0;

    // If we haven't seen a recieveEst for us from our neighbor, decay our sendEst
    // exponentially
    if (Nbr->liveliness  == 0) {
        Nbr->sendEst >>= 1;
    }else{
        Nbr->liveliness --;
    }

    if (Nbr->flags & NBRFLAG_EST_INIT) {
        int tmp;

        tmp =  ((int)Nbr->receiveEst * (1-alpha)) + ((int)newAve * alpha); // alpha == 6/8
        EV_DEBUG << "calculate alpha 6/8: " << tmp << endl;
        Nbr->receiveEst = (int)tmp;
    }
    else {  // first estimate
        EV_DEBUG << "using newAve " << newAve << endl;
        EV_DEBUG << "first used: Nbr->flags= " << Nbr->flags << " NBRFLAG_EST_INIT=  " << NBRFLAG_EST_INIT;
        EV_DEBUG << " xOr= "<< (Nbr->flags ^ NBRFLAG_EST_INIT) << endl;

        Nbr->receiveEst = (int) newAve;
        Nbr->flags ^= NBRFLAG_EST_INIT;

    }

    if(Nbr->childLiveliness > 0) Nbr->childLiveliness --;
}


/**
* This is going to make a new entry give an index and a id
* @author terence
* @param index, the index of the table
* @param id, the node id
* @return void
*/
void MiximMintRoute::newEntry(int indes, const int& id)   // const LAddress::L3Type& id
{
    EV_DEBUG << "adding newEntry..." <<endl;
    EV_DEBUG << "node id = " << indes << " neighbour id=" << id  << " newEntry with parent=" << ROUTE_INVALID << endl;

    NeighborTbl[indes].id = id;
    NeighborTbl[indes].flags = (NBRFLAG_VALID | NBRFLAG_NEW);
    EV_DEBUG << "node id = " << indes << " neighbour id=" << id  << " flag =" << NeighborTbl[indes].flags << endl;
    NeighborTbl[indes].liveliness = 0;
    NeighborTbl[indes].parent = ROUTE_INVALID;
    NeighborTbl[indes].cost = 0;//ROUTE_INVALID; //0;
    NeighborTbl[indes].childLiveliness = 0;
    NeighborTbl[indes].hop = 0;//ROUTE_INVALID;//0;
    NeighborTbl[indes].missed = 0;
    NeighborTbl[indes].received = 0;
    NeighborTbl[indes].receiveEst = 0;
    NeighborTbl[indes].sendEst = 0;



}

// F3: never called, as in MiXiM. F2: decapsulate -> the header popped and the rest of the
// Packet's data in a new Packet; setUpControlInfo(m, src) -> an L3AddressInd tag (F4 ints).
cMessage* MiximMintRoute::decapsMsg(Packet *msg)
{
    Ptr<const MiximMintRoutePkt> hdr = msg->popAtFront<MiximMintRoutePkt>();   // (the MintRoutePkt msg's own fields)
    Packet *m = new Packet(msg->getName(), msg->peekData());                   // cMessage *m = msg->decapsulate();
    m->addTagIfAbsent<L3AddressInd>()->setSrcAddress(ModuleIdAddress(hdr->getSrcAddr()));   // setUpControlInfo(m, msg->getSrcAddr());
    // delete the netw packet
    delete msg;
    return m;
}

// print neighbor table, for debug
void MiximMintRoute::printNeighborTable()
{
    if(printConnMap)
    {
        EV_DEBUG <<"'s NeighborTable at time " << simTime() << ":\n";

        for (int i = 0;i < ROUTE_TABLE_SIZE; i++)
        {
            if (NeighborTbl[i].flags & NBRFLAG_VALID)
            {
                EV_INFO << "Neighbor ID:" << NeighborTbl[i].id << "\t" \
                    << "parent: " << NeighborTbl[i].parent << "\t" \
                    << "cost: " << NeighborTbl[i].cost << "\t" \
                    << "missed: " << NeighborTbl[i].missed << "\t" \
                    << "received: " << NeighborTbl[i].received << "\t" \
                    << "lastSeqno: " << NeighborTbl[i].lastSeqno << "\t" \
                    << "hop: " << NeighborTbl[i].hop << "\t" \
                    << "receiveEst: " << NeighborTbl[i].receiveEst << "\t" \
                    << "flags: " << NeighborTbl[i].flags << "\t" \
                    << "childLiveliness: " << NeighborTbl[i].childLiveliness << "\t" \
                    << "sendEst: " << NeighborTbl[i].sendEst << "\n";
            }
        }

        EV_INFO << "\n\n";

    }
}


// print neighbor table, for debug
// (ported in Task 2, though the plan lists it in Task 4: finish() calls it, so a stub
// would end every run with "not ported yet")
void MiximMintRoute::printRcvedPktTable()
{
    if(printConnMap2)
    {
        EV_DEBUG <<"'s rcvedPktTable at time " << simTime() << ":\n";

        for (int i = 0;i < ROUTE_TABLE_SIZE; i++)
        {
            if (rcvedPktTbl[i].flags & NBRFLAG_VALID)
            {
                EV_INFO << "Initial Source ID:" << rcvedPktTbl[i].initialSrcAddr<< "\t" \
                    << "Source ID: " << rcvedPktTbl[i].srcAddr << "\t" \
                    << "seqno:  " << rcvedPktTbl[i].data << "\t" \
                    << "payloadType: " << rcvedPktTbl[i].payloadType << "\n";
            }
        }

        EV_INFO << "\n\n";

    }
}

// F3: never called, as in MiXiM (its SensorApplLayer has its own senseData).
double MiximMintRoute::senseData(int src) {
    double data;
    switch (src) {
    case 1:
        data = 11.11;
        break;
    case 2:
        data = 22.22;
        break;
    case 3:
        data = 33.33;
        break;
    case 4:
        data = 44.44;
        break;
    case 5:
        data = 55.55;
        break;
    default:
        data = 0.0;
        break; // unknown src
    }
    return data;
}

// INET lifecycle member (F2), as in the INET port: the MAC address and the protocol the
// MAC carries as an ethertype (MiXiM: NetwToMacControlInfo::setControlInfo)
void MiximMintRoute::setDownControlInfo(Packet *packet, const MacAddress& macAddr)
{
    packet->addTagIfAbsent<MacAddressReq>()->setDestAddress(macAddr);
    packet->addTagIfAbsent<PacketProtocolTag>()->setProtocol(&getProtocol());
    packet->addTagIfAbsent<DispatchProtocolInd>()->setProtocol(&getProtocol());
}

} // namespace miximbaseline
