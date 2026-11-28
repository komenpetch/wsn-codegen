//
// MiximMintRouteProbe (see the header): the port's finish(), then the tree.
//   mx:parent        gpCurrentParent->id, or -1 without a parent (the sink: BaseStation, 0)
//   mx:hop           gbCurrentHopCount
//   mx:cost          gbCurrentCost (MiXiM leaves it uninitialised on a sensor until
//                    chooseParent sets it; recorded as it is)
//   mx:neighbours    valid NeighborTbl entries
//   mx:rcvPktTblIdx  entries written to rcvedPktTbl (MiXiM never bounds it; > 1000 would
//                    mean the array overrun was reached)
//
#include "MiximMintRouteProbe.h"

namespace miximbaseline {

Define_Module(MiximMintRouteProbe);

void MiximMintRouteProbe::finish()
{
    MiximMintRoute::finish();
    int neighbours = 0;
    for (int i = 0; i < ROUTE_TABLE_SIZE; i++)
        if (NeighborTbl[i].flags & NBRFLAG_VALID)
            neighbours++;
    recordScalar("mx:parent", gpCurrentParent ? gpCurrentParent->id : -1);
    recordScalar("mx:hop", gbCurrentHopCount);
    recordScalar("mx:cost", gbCurrentCost);
    recordScalar("mx:neighbours", neighbours);
    recordScalar("mx:rcvPktTblIdx", rcvPktTblIdx);
}

} // namespace miximbaseline
