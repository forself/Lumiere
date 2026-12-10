# Editable examples and material data

[Machine-readable index](example-index.json) lists each new loadable file, format/version, load type, SHA-256, and original generation artifact. Paths are relative to this directory. Open a building JSON in the designer or tour; load a material pack from **Materials and models**. These examples use the application's shared parametric components and built-in materials.

| Collection | Entry data | Notes |
| --- | --- | --- |
| [Dihua](dihua/README.md) | Latest revision native building | Inferred street geometry |
| [NTU Palm Boulevard](ntu-palm-boulevard/README.md) | Native building | Inferred campus context |
| [NTUB gate](ntub-gate/README.md) | Native building | Street View + OSM evidence |
| [Haishan Exit 1](haishan-exit1/README.md) | Native building | Visible exit/street illustration |
| [Apartment 1A](web-apartment/README.md) | Native building | Marketing-plan interpretation |
| [Fuyang alley](fuyang-alley/README.md) | Native building | Photo + OSM evidence |
| [Population bars](population-bars/README.md) | Building, CSV, values/index | Fixed October 2026 snapshot |
| [Population pie](population-pie/README.md) | Building, CSV, values/index | Same source population values |
| [Street photo inference](street-visual-inference/README.md) | Final native street building | Photo bytes/capture process omitted |
| [Taipei street photo](taipei-street-photo/README.md) | Final native building + attribution | Existing CC BY-SA 3.0 derivative record |
| [Vehicles](vehicles/README.md) | Three showroom buildings | Shared parametric vehicle catalog |
| [NTUB direct Three.js](ntub-direct/README.md) | Source geometry/materials, vector data, viewer | Original independent scene |
| [Fuzhong direct Three.js](fuzhong-direct/README.md) | Source geometry/context/materials, vector data, viewer | Original independent scene |
| [Materials](material-library/README.md) | Rooms, catalog, packs, PNGs/manifests | Entire procedural texture collection |

Previously committed collections remain in [BL18](bl18/README.md), [East Plaza 2](east-plaza-2/README.md), `larkin/`, and [East Mall](east-mall-editable/README.md). Their own documentation describes their content and loading steps.

## Source boundary

The new building files retain editable placements, dimensions, material IDs, and native component parameters. Original source photographs, Google Street View screenshots, map/floorplan images, private residential cases, capture/review image attachments, ODS/PDF originals, ZIP caches, duplicate browser round-trips, and large self-contained HTML runtimes are not copied into these collections. Per-example source links document evidence; they do not grant permission to redistribute third-party pictures. Reconstruction dimensions, unseen details, and finishes may be estimates; these examples are not surveys or proof of current conditions.

Historical artifact/generator names in the index and READMEs explain where each file came from. They are provenance records, not file dependencies. Case-specific source-acquisition scripts are not required to load the committed examples. Built-in assets are resolved from the application's tracked catalogs and geometry/material generators; scene JSON cannot select executable source files.

## Direct JavaScript experiments

The historical NTUB and Fuzhong experiments are included as [ntub-direct](ntub-direct/README.md) and [fuzhong-direct](fuzhong-direct/README.md). Their original locally authored geometry/material code and required OSM-derived vector data remain available with adapted static viewers. The import maps are byte-identical to the main application and use the existing pinned npm installation, including Three.js 0.187.0; photo/map-image overlays and source pictures are omitted. These are `direct-three` source examples, rather than newly converted native editor documents. Their readmes distinguish browser viewing, source editing, historical estimates, and external-library requirements.

## Coverage and exclusions

The index's `coverage` section maps each audited source collection to its committed data or an explicit exclusion reason. Final street models are included; their photo/capture/review/matching attachments and superseded iterations are omitted. The saved agent-workbench case derives from an interior image with no established public provenance, and the tour-HUD regression models derive from a private residential plan. Those case payloads are excluded even where a bare JSON file exists. This does not remove their generic workbench/component/material implementations from the tracked application source.
