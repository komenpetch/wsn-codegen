# Licences of the stored protocol logic

The rest of this repository is under the MIT licence ([LICENSE](../../../LICENSE)). The files in
this folder are **not**: each is ported or derived from existing software and keeps that
software's licence.

| File | Source | Licence |
|---|---|---|
| `flooding.json` | MintRoute port for INET, `MintRoute.cc` (itself ported from the MiXiM MintRoute) | [LGPL-3.0-or-later](../../../LICENSES/LGPL-3.0.txt) |
| `aodv.json` | INET 4.5 `src/inet/routing/aodv/Aodv.cc`, Copyright (C) OpenSim Ltd. | [LGPL-3.0-or-later](../../../LICENSES/LGPL-3.0.txt) |
| `dsr.json` | DSR-UU, Copyright (C) 2002 Uppsala University and 2007 Malaga University | [GPL-2.0-or-later](../../../LICENSES/GPL-2.0.txt) |

The LGPL-3.0 adds permissions to the [GPL-3.0](../../../LICENSES/GPL-3.0.txt), so both texts apply.

**Generated modules.** A module to which this logic is added contains it, so the same licence
applies to that module: a MintRoute or AODV module is LGPL-3.0-or-later, and **a DSR module is
GPL-2.0-or-later**. A module generated without the logic (`--no-logic`, or a model that names
no sink) contains none of it. The test fixtures under `tests/fixtures/protocolLogic/` are such
generated modules and follow the same table.
