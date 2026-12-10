# Taipei street photo: editable visual interpretation

Load [building.json](building.json) through **Open JSON** in the designer or **Load scene** in the tour. This is an editable `lumiere-building` version 10, containing 71 catalog objects. Its component/material definitions come from the tracked shared catalogs; no source-photo attachment or separate model file is required.

## Provenance and interpretation

- Historical local artifact: `street-photo-vr-20261109/building.json`; generation process: `generate-street-photo-vr.mjs`. These are provenance names, not runtime dependencies.
- Photograph: Holly Cheng, [Taipei street scene.jpg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Taipei_street_scene.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The source photograph and SAM masks/overlays are not included.

The existing scene uses generic editable geometry, inferred dimensions and photo-comparison assumptions. It is not a survey, pixel-level calibration, identity reconstruction, or current-condition guarantee. The historical final building is used rather than its iteration/round-trip duplicates.

Only the plain native model is copied. Capture workspaces, photograph bytes, masks, source overlays, calibration/review images, photo-comparison bundles, debug outputs, intermediate iterations, and duplicate HTML runtimes are omitted. No license grant over omitted user-provided photographs is asserted.
