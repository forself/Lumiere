# Generated residence: complete editable scene

Load [residence.scene.json](residence.scene.json) through **Load scene** on the application's `#/scene` page. Load type: **scene-document** (`lumiere-scene` version 1). This is an explicitly selected example; it does not change the public application's default scene.

The file is a byte-for-byte copy of the original generated `src/frontend/scene/residence.scene.json`, also retained historically as `unified-scenes/residence-corrected.scene.json`. It contains 531 semantic entities, 3,031 nodes, 908 geometry records, 90 materials, 29 embedded textures, interactions, colliders, floor surfaces, lighting, palettes, and saved scene metadata. The shared scene editor can select and adjust the existing semantic entities; this file is not a newly inferred replacement model.

Generated room-label textures, ceiling-light wash textures, surface textures, and the generated environment sky are retained. The original floorplan raster/PDF/crops are absent: the embedded texture data does not match the original floorplan fingerprints, and the texture bindings identify generated scene/label/surface resources rather than a source-plan overlay. No scene texture or generated geometry was removed.

Geometry, scale, hidden detail, dimensions, and finishes include the original modeling assumptions. The metadata's historical source classification is retained as provenance and does not impose a new publication exclusion on generated components. This example is not a surveyed/as-built plan or a claim of current conditions. The source floorplan file itself remains excluded; generated 2D/3D model data is intentionally included.

The optional [procedural source archive](source/README.md) retains the component, material and assembly recipes, with imports pointing to the public pinned Three.js and shared runtime. No legacy page entry or original-plan image is required.

## Plans derived from the 3D geometry

- [Architectural SVG](generated-floorplan.svg)
- [Furnished SVG](generated-floorplan-furnished.svg) / [PNG preview](generated-floorplan-furnished.png)
- [Machine-readable vector geometry and provenance](generated-floorplan.json)

These drawings are generated from the serialized 3D scene itself. The generator does not read the designer's source plan, recipe coordinates, source screenshots, or original PDF. Walls are intersected with a horizontal plane at model Y=1.20m after applying every mesh's world transform. Door arcs and slider directions come from the model's closed/opened interaction transforms. The 31 actual floor meshes set the full footprint, including the side balcony omitted by the old scene bounds. Room labels use the scene's existing semantic labels. Furniture uses individual mesh footprints, excluding architectural door/window pivot branches even when they are grouped with a bed.

The drawings show model dimensions and assumptions, not a measured building survey. X runs right and Z down; no geographic north has been inferred. Window sections above or below the cut plane use dashed lines. Architectural interaction IDs and fixed-window entity IDs are explicit in [the case configuration](derived-plan.config.json); cabinet and appliance doors are not building entrances. The vector JSON preserves entity/node/interaction IDs for checking the result against the scene.

Regenerate from the repository root:

```text
node scripts/derive-scene-floorplan.mjs demos/residence/residence.scene.json demos/residence/derived-plan.config.json demos/residence
```

SVG and vector JSON are deterministic outputs; the furnished PNG is a browser-rendered preview. Open the SVG for zooming or printing.
