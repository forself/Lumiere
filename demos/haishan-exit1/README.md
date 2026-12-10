# Haishan Station Exit 1: native reconstruction

Load [`haishan-exit1.building.json`](haishan-exit1.building.json) through the designer's **Open JSON** or the tour's **Load scene**. This is an editable `lumiere-building` version 10 example with 593 catalog objects. The application supplies its parametric components and built-in materials; this JSON does not load external files or code.

## Provenance

- Historical local generation artifact: `haishan-exit1-20261119/haishan-exit1.building.json` (an audit record, not a runtime dependency).
- Generation process: `generate-haishan-exit1.mjs`. This names the original process; source acquisition and case-specific generator scripts are not required to load this example and are not bundled here.
- Basis: Google Maps contributor panorama `CIHM0ogKEICAgICK0MvElwE` (March 2021), [station exit information](https://web.metro.taipei/pages2026/WebStation/079/1), and [OpenStreetMap Exit 1 node 2820050058](https://www.openstreetmap.org/node/2820050058). Map-derived geometry: (c) OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).

## Interpretation

The visible Exit 1 and surrounding street context are reconstructed with editable catalog pieces. Elevations and detail contain visual estimates. The escalator is a geometric illustration; a complete underground station and hidden school interiors are not represented.

The editable model is provided without source images. The plain building JSON contains no image attachments. The optional saved project described below retains its original non-floorplan references. Original floorplan source images/PDF/crops are omitted; generated geometry and materials remain included. Source links identify the modeling evidence and do not grant a license to redistribute external imagery. Numeric geometry is an illustrative reconstruction, not a current survey or an assertion of access rights.

## Complete editable project

[haishan-exit1.lumiere](haishan-exit1.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `haishan-exit1-20261119/haishan-exit1.lumiere`.

The project retains 1 non-floorplan map underlay(s), its non-floorplan reference photograph where present, and all generated model/material data. Original attribution/provenance remains applicable to the respective source records; the generic public startup does not load this example automatically.
