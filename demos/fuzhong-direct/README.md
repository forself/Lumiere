# Fuzhong Station Exit 3: direct Three.js components

[Open the static viewer](index.html). Load type: **direct-three**, not a native editable building/project. The original geometry and material definitions are supplied as source: `geometry.mjs`, `context-buildings.mjs`. Edit those modules to change components; no new reconstruction or format conversion was made.

## Run

Use the repository's normal preview after installing its pinned dependencies:

```text
npm ci
npm run dev
```

Open `http://127.0.0.1:8137/demos/fuzhong-direct/`. The import map is byte-identical to `src/frontend/index.html` and resolves the fixed project npm packages from the repository's installed dependencies. In particular, Three.js remains exactly **0.187.0**, as pinned by the root package/lockfile. The geometry/viewer imports bare `three`; no CDN or new dependency version is introduced. Three.js is MIT licensed; [license text](LICENSE.three.txt) is retained. The source demo needs the project dependency installation and an HTTP server; it does not claim to be a self-contained HTML runtime.

WASD/arrows move; drag to look; Shift speeds movement; 1 restores the start; 2 switches overview/walk; double-click the drawn map to relocate to valid ground; V requests or ends WebXR when a compatible HTTPS browser/device is available.

## Included component/material data

- `geometry.mjs`, `context-buildings.mjs`: original locally authored mesh assemblies, materials, fixed-seed canvas texture generation, scene lighting, ground surfaces, and colliders.
- `map-geometry.json`: required OSM-derived vector geometry, projection, source IDs, and provenance. It contains no image or external file dependency.
- `tour.js`, `index.html`, `style.css`: adapted original viewer. Photo overlays, source-image/map-image fetches, and their controls were removed; the small map draws the included vector data directly.

Source artifact collection: `newtaipei-metro-20261119`. The viewer/geometry derive from those same filenames; vector data came from its `source/map-geometry.json`. These are provenance names, not runtime paths. No vendored Three.js directory, Google screenshot, map image, original OSM download, ZIP, debug log, or validation cache is copied.

Contains information from OpenStreetMap, copyright OpenStreetMap contributors, made available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The OSM-derived vector dataset is supplied in machine-readable form as `map-geometry.json`; its original attribution/source records are retained. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright).

Visible forms, building heights, facades, windows, colors, steps, vegetation, and other unsourced detail include historical Street View visual estimates. They are illustrative, not a current survey or a complete hidden interior/station reconstruction. Source-photo copyright remains with its owners; omitting those photographs does not assert a grant to redistribute them. This collection has not been converted into `lumiere-building` or `lumiere-scene` editing semantics.
