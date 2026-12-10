# Fuyang Street Lane 152: native reconstruction

Load [`fuyang-alley.building.json`](fuyang-alley.building.json) through the designer's **Open JSON** or the tour's **Load scene**. This is an editable `lumiere-building` version 10 example with 725 catalog objects. The application supplies its parametric components and built-in materials; this JSON does not load external files or code.

## Provenance

- Historical local generation artifact: `urban-alley-20261118/fuyang-alley.building.json` (an audit record, not a runtime dependency).
- Generation process: `generate-urban-alley.mjs`. This names the original process; source acquisition and case-specific generator scripts are not required to load this example and are not bundled here.
- Basis: Visual interpretation of [FuYang Street Lane 152, Taipei](https://commons.wikimedia.org/wiki/File:FuYang_Street_Lane_152,_Taipei.jpg), Kiyoteru Awaji, January 24 2021, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the plain building JSON omits the photograph; the saved project below retains its non-floorplan reference image. Centerline source: [OpenStreetMap way 50212679](https://www.openstreetmap.org/way/50212679), (c) OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).

## Interpretation

The road centerline informed the layout. Road width, building shells/heights, facades, vehicle placement, and obscured background are visual assumptions. It is not photogrammetry, current-condition verification, or a reconstruction of unknown private interiors.

The editable model is provided without source images. The plain building JSON contains no image attachments. The optional saved project described below retains its original non-floorplan references. Original floorplan source images/PDF/crops are omitted; generated geometry and materials remain included. Source links identify the modeling evidence and do not grant a license to redistribute external imagery. Numeric geometry is an illustrative reconstruction, not a current survey or an assertion of access rights.

## Complete editable project

[fuyang-alley.lumiere](fuyang-alley.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `urban-alley-20261118/fuyang-alley.lumiere`.

The project retains 1 non-floorplan map underlay(s), its non-floorplan reference photograph where present, and all generated model/material data. Original attribution/provenance remains applicable to the respective source records; the generic public startup does not load this example automatically.
