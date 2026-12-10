# Generated interior reconstruction, version 2

This is the historical generated interior example. It is a separate, nondefault example; opening the application does not automatically load it.

| File | Use |
| --- | --- |
| [building.json](building.json) | Open JSON in the designer or Load scene in the tour; `lumiere-building` version 10 |
| [reference-photo.png](reference-photo.png) | The room photograph used for comparison; it is not a floorplan |
| [camera.json](camera.json) | Historical `lumiere-reference-camera` version 1 parameters for the same 1280 x 720 reference image |
| [provenance.json](provenance.json) | Exact original generation artifacts, SHA-256 values, and attachment audit |

The native building is copied unchanged from `interior-reconstruction-v2/design.json` in the historical local generation output. The photo and camera are the corresponding `source.png` and `camera.json`. These names record provenance, rather than creating file dependencies outside this collection. Geometry, component dimensions, material IDs/colors, and placements are generated data; the shared application supplies their parametric component and material implementations.

The example interprets the visible room, furniture, windows, lights, and decor from a photograph. Scale, depth, hidden extents, and camera parameters contain assumptions; it is not a measured interior or a pixel-level calibration certificate. No new reconstruction was performed for this publication.

The included reference was visually checked to be a room photograph. It matches SHA-256 `449907ae50dc95f215805d774133cedadb753c33524400181d265f2a1964ab19`; original floorplan source bytes, floorplan images, PDF files, and crops are absent. Existing source provenance is retained without claiming a new public license over photography. Generated models are included under the user's explicit publication instruction.
