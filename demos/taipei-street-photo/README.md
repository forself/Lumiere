# Taipei street photo: editable visual interpretation

Load [building.json](building.json) through **Open JSON** in the designer or **Load scene** in the tour. This is an editable `lumiere-building` version 10, containing 71 catalog objects. Its component/material definitions come from the tracked shared catalogs; no source-photo attachment or separate model file is required.

## Provenance and interpretation

- Historical local artifact: `street-photo-vr-20261109/building.json`; generation process: `generate-street-photo-vr.mjs`. These are provenance names, not runtime dependencies.
- Photograph: Holly Cheng, [Taipei street scene.jpg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Taipei_street_scene.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The plain building JSON contains no source photograph; the saved project retains the non-floorplan reference photograph. SAM masks/overlays are not copied separately.

The existing scene uses generic editable geometry, inferred dimensions and photo-comparison assumptions. It is not a survey, pixel-level calibration, identity reconstruction, or current-condition guarantee. The historical final building is used rather than its iteration/round-trip duplicates.

The final native model and saved project below are included. Large intermediate comparisons/debug outputs, duplicate runtimes, and older iterations are omitted; the saved project retains its non-floorplan reference photograph and capture metadata. No license grant over omitted user-provided photographs is asserted.

## Complete editable project

[street-photo.lumiere](street-photo.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `street-photo-vr-20261109/street-photo.lumiere`.

The project retains 0 non-floorplan map underlay(s), its non-floorplan reference photograph where present, and all generated model/material data. Original attribution/provenance remains applicable to the respective source records; the generic public startup does not load this example automatically.
