# Procedural material library and editable sample rooms

The 32-preset catalog, full sample room, five category rooms, nine importable material packs, 112 PNG channels, and their indices/manifests are included here. The fixed local generator produces these images without photographs, external texture downloads, or added packages.

## Load

- [material-samples.json](material-samples.json): **Open JSON** / **Load scene**; `lumiere-building` version 10.
- `scenes/{wall,fabric,metal,glass,plastic}.json`: smaller editable category rooms, also building version 10.
- `packs/*.json`: **Materials and models -> Load material pack JSON**; `lumiere-materials` version 2, up to 16 image channels per pack. Packs embed their images and need no separate files.
- [materials-library.json](materials-library.json): parameter/provenance catalog, not an importable image pack.
- [sample-index.json](sample-index.json): stable material/object IDs and sample placement.
- [texture-manifest.json](texture-manifest.json): 256 x 256 PNG files, color spaces, and SHA-256 values. All referenced `textures/` files are included for independent inspection or editing.

Color is sRGB. Normal maps use the OpenGL convention; normal/roughness/metalness are linear. Transmission, thickness, and index of refraction come from built-in preset parameters, not PNGs alone. Red/blue comparison backdrops are on +Z; view from -Z toward +Z for glass/plastic comparisons.

## Reproduce and interpret

The source artifacts are the identically named files in the historical `material-library-20261110` local collection. The tracked generator is `scripts/generate-material-library-demo.mjs`, using `catalog.js` and `material-library.js`. It writes to an ignored generation directory; these committed samples remain directly loadable without running it.

Built-in materials need only stable `materialId` values in a building. Imported custom image channels need their material pack or a complete project when saving edits. Materials change appearance; collision/traversability remain separate. The images are procedural illustrations, not measured real-product PBR scans or source-photo projections. Raw PNGs and embedded packs intentionally provide both editable image files and one-file import packages.

## Complete editable project

[material-sample-project.lumiere](material-sample-project.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `material-library-20261110/browser-material-pack.lumiere`.

All model/material data is retained, including 16 embedded material channel(s). No original floorplan image is present. This saved project is an optional nondefault example.
