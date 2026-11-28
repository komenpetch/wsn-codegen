//
// MiximMintRouteProbe: MiximMintRoute with a finish() that records the tree (mx:* scalars).
// Measurement code, not part of the scored port. Selected with
// `**.generic.np.typename = "MiximMintRouteProbe"` (the wrapper's np is parametric).
//
simple MiximMintRouteProbe extends MiximMintRoute
{
    parameters:
        @class(miximbaseline::MiximMintRouteProbe);
}
