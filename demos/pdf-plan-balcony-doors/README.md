# Generated PDF-plan reconstruction: balcony-door revision

This historical generated case is included as a non-default example. Load [building.json](building.json) through **Open JSON** in the designer or **Load scene** in the native tour (`lumiere-building` version 10). Alternatively open [project-without-source-plan.lumiere](project-without-source-plan.lumiere) as a complete project (`lumiere-project` version 2).

The model contains 6 room/floor regions, 44 walls, 22 openings, and 47 catalog objects. The project's generated geometry, component/material parameters, object state, frame/sheet fields, and other metadata are preserved. It is a historical interpretation, distinct from the other PDF-plan revisions and from the richer `residence/residence.scene.json` scene representation.

## Provenance and exact attachment removal

- Plain generated source: `pdf-plan-balcony-doors-20261109/A-D-11-fresh-building.json`. The copied `building.json` is byte-identical.
- Complete project source: `pdf-plan-balcony-doors-20261109/A-D-11-fresh.lumiere`.
- Generated reading plan source: `pdf-plan-balcony-doors-20261109/plan.svg`; copied byte-for-byte as [generated-plan.svg](generated-plan.svg). It is the model's generated vector projection, with no embedded image or external source file.
- The only project-data change is removal of the actual original floorplan attachment at **`$.underlays[0]`**. Its decoded PNG has SHA-256 `8ccfed0adf9c399949c9de2020d6ef8549c1b4a7971b5d2fd905a9bd429bc6d8` (409,182 bytes). The resulting `underlays` array is empty. Every other top-level field is unchanged; generated 2D/3D geometry and materials are retained.

Original floorplan image/PDF/crops and image-bearing source overlays are not copied. This removal applies to original source-plan files, not to generated models, generated vector plans, components, or textures. Historical artifact names above are provenance records, not runtime dependencies.

Dimensions, scale interpretation, room boundaries, height, finishes, and less visible details include modeling assumptions. The generated geometry is not a surveyed/as-built document or a current-condition guarantee. Use the standalone JSON/project to inspect or edit it; opening this collection does not replace the application's public default scene.
