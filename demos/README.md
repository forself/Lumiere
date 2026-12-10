# Generated models, editable examples and material data

[Machine-readable index](example-index.json) lists every loadable file, format/version, load type, normalized-text SHA-256, provenance and attachment treatment. Paths are relative to this directory. These are optional examples; the application's public default is unchanged.

## Load

- `building`: designer **Open JSON**, or tour **Load scene**. Generated component placements, dimensions, geometry parameters and material IDs are retained.
- `project`: designer **Open complete project**, or tour **Load scene**. The `.lumiere` files retain their generated models/assets/materials and non-floorplan photograph/map references where present.
- `scene-document`: open `#/scene`, then **Load scene**. The detailed residence file retains the original generated scene:531 entities,3,031 nodes and29 textures, with its actual geometry/materials/interaction data.
- `capture-workspace`: load the saved workspace in `#/capture`. The workbench example also supplies its coherent capture, command/review examples and reference camera.
- `material-pack`: **Materials and models -> Load material pack JSON**.
- `direct-three`: open the collection's `index.html` through the normal project HTTP preview. Component/material geometry source and required vector data are supplied; the import map uses the same fixed npm installation as the application.

## Collections

| Collection | Included data |
| --- | --- |
| [Generated residence](residence/README.md) | Original detailed531-entity scene document, all generated textures/materials |
| [PDF-plan rebuild](pdf-plan-rebuild/README.md) | Generated building/project and generated vector plan |
| [PDF-plan fresh](pdf-plan-fresh/README.md) | Generated building/project and generated vector plan |
| [PDF-plan balcony doors](pdf-plan-balcony-doors/README.md) | Generated building/project and generated vector plan |
| [PDF-plan ground-up](pdf-plan-ground-up/README.md) | Generated building/project and generated vector plan |
| [Interior reconstruction](interior-reconstruction/README.md) | Generated building, room photograph and comparison camera |
| [Agent workbench](agent-workbench/README.md) | Saved generated model/project, capture/workspace and coherent command/review/job examples |
| [Dihua](dihua/README.md) | Latest revision native street building |
| [NTU Palm Boulevard](ntu-palm-boulevard/README.md) | Native campus-context building |
| [NTUB gate](ntub-gate/README.md) | Native building and saved photo/map-reference project |
| [Haishan Exit 1](haishan-exit1/README.md) | Native building and saved photo/map-reference project |
| [Apartment 1A](web-apartment/README.md) | Generated native building and project with only original plan image removed |
| [Fuyang alley](fuyang-alley/README.md) | Native building and saved photo/map-reference project |
| [Population bars](population-bars/README.md) | Building/project, CSV and original numeric snapshot/index |
| [Population pie](population-pie/README.md) | Building/project, CSV and matching numeric snapshot/index |
| [Vehicles](vehicles/README.md) | Three showroom buildings using shared parametric components |
| [Materials](material-library/README.md) | Sample project/rooms, catalog, nine packs,112 PNGs and manifests |
| [Street photo inference](street-visual-inference/README.md) | Final native street model |
| [Taipei street photo](taipei-street-photo/README.md) | Final native model and complete photo-reference project with existing attribution |
| [NTUB direct Three.js](ntub-direct/README.md) | Original geometry/material source, vector data and adapted viewer |
| [Fuzhong direct Three.js](fuzhong-direct/README.md) | Original geometry/context/material source, vector data and adapted viewer |

Previously committed collections remain in [BL18](bl18/README.md), [East Plaza 2](east-plaza-2/README.md), `larkin/`, and [East Mall](east-mall-editable/README.md). Their own documentation describes their formats and use.

## Original-floorplan boundary and provenance

The excluded source is the original residential/apartment floorplan file or its image/PDF/crop bytes. Existing station plans remain included under the user's stated scope. Generated residential/interior geometry, inferred layouts, components, materials, generated 2D vector plans and3D models are included. The four PDF-plan projects and the apartment project had only their original plan underlay removed; all other model/project data remains intact. The rich residence scene never contained that original plan image. Its [new architectural and furnished drawings](residence/README.md#plans-derived-from-the-3d-geometry) are independently derived from the actual serialized 3D mesh sections; its [source recipes](residence/source/README.md) preserve the procedural component/material generators.

Non-floorplan photographs, saved reference/capture data, required OSM-derived vector data, and procedural textures are included where used by the selected complete examples. Existing attribution, license notices and source provenance are retained for their respective material. Source/generator names explain original evidence and generation history; they are provenance records, not dependencies on the historical output folders. The direct viewers omit optional photo-overlay UI while retaining the actual geometry/material code; native saved projects retain their available non-floorplan reference media.

The index's `coverage` section makes the selected canonical artifacts and exact original plan removals explicit. Superseded iterations, duplicate runtime/HTML/ZIP bundles, old comparison renders and debugging caches are not copied repeatedly. They are not a privacy-based exclusion of generated case models. Shared parametric component and material implementations remain in the tracked application source. Reconstruction dimensions and hidden details may be estimates; source observations and generated geometry are distinguished in each collection's provenance.
