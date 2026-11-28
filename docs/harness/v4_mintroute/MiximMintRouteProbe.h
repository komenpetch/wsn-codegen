//
// MiximMintRouteProbe: MiximMintRoute plus a finish() that records the tree it built
// (mx:* scalars), for scratch/mixim_port_2026-11-22/tools/port_tree.mjs. Measurement code,
// NOT part of the scored port (plan 2026-11-22 Task 4): it overrides only finish() and adds
// no event and no random draw.
//
#ifndef __V4_MINTROUTE_MIXIMMINTROUTEPROBE_H
#define __V4_MINTROUTE_MIXIMMINTROUTEPROBE_H

#include "MiximMintRoute.h"

namespace miximbaseline {

class MiximMintRouteProbe : public MiximMintRoute {
public:
    virtual void finish() override;
};

} // namespace miximbaseline

#endif
