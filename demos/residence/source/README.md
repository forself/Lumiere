# Generated residence recipes

This optional source archive preserves the procedural recipes that produced the detailed residence components and generated materials. It is not a legacy application entry, and nothing here changes the application's default scene. To open the frozen, editable example, load [the complete scene document](../residence.scene.json) in the shared scene editor.

The scene document already contains the rendered geometry, node hierarchy, materials, generated texture pixels, interactive references, collision surfaces, palettes, and lighting metadata. These recipe files retain the additional authoring logic: how the component assemblies, concave fixtures, hardware, fabrics, wood, stone, lighting runs, and texture patterns were generated. Serialized meshes and texture pixels do not contain those construction algorithms.

## Files

| Source | Purpose |
| --- | --- |
| `plan-data.js`, `navigation-spaces.js` | Generated case coordinates, wall/opening configuration, room regions, scale assumptions, and named camera positions. |
| `plan-interior.js` | Compose the generated architecture, balconies, door/window assemblies, floor surfaces, cabinet shells, collision shapes, room-light switches, and material palette. |
| `plan-furniture.js`, `plan-cats.js`, `plan-massage.js` | Detailed furniture, appliances, multifunction cat furniture, and the massage-chair assembly. |
| `plan-baths.js`, `plan-sanitary.js`, `plan-faucets.js` | Concave bathtub/sink/toilet geometry, hardware, faucet assemblies, and water-state parameters. |
| `plan-coves.js`, `plan-downlights.js` | Case-specific ceiling-light runs, coves, and downlight layouts. |
| `textures.js` | Seeded Canvas generation of the original wood, stone, fabric, and rug textures. No external texture file is fetched. |
| `extract-residence-document.js` | Assign semantic assembly ownership and capture these generated objects as a shared `lumiere-scene` document. |

## Using the recipes

Install and restore the repository's documented dependencies first. The imports use the existing pinned Three.js package and shared scene-document implementation. The generators run in a browser environment with DOM Canvas support; they are not a standalone Node CLI or a newly published website.

```js
import {buildInterior} from './demos/residence/source/plan-interior.js';
import {createResidenceSceneDocument} from './demos/residence/source/extract-residence-document.js';

const generatedInterior = buildInterior();
// Attach generatedInterior.group to an existing Three.js preview as needed.
// Release it when finished:
generatedInterior.dispose();

const generatedDocument = createResidenceSceneDocument();
```

`createResidenceSceneDocument()` captures the component graph, editable assembly identities, palette variants, interactions, and collision/floor records. The frozen example additionally retains its captured lighting/environment profile and saved view. Regenerating from recipes is not a promise of a byte-identical copy of that historical export. Use the shared [`withSceneLightingProfile`](../../../src/frontend/runtime/scene-lighting-profile.js) integration when capturing a configured preview's lighting.

## Shared implementations

Shared runtime algorithms are linked rather than copied into this directory:

- [Scene document serialization and interaction replay](../../../src/frontend/runtime/scene-document.js), including moving doors, paired sliders, room lights, and faucet/water references.
- [Generic dimension-driven interior assemblies](../../../src/frontend/runtime/interior-assets.js). These are the public reusable asset generators. The case recipes retain their distinct historical dimensions, assembly details, and geometry sampling.
- [Renderer and postprocessing](../../../src/frontend/runtime/SceneRenderCore.js), [environment/weather](../../../src/frontend/runtime/SceneEnvironment.js), [sound synthesis](../../../src/frontend/runtime/SceneSound.js), and [navigation](../../../src/frontend/runtime/SceneNavigation.js).

This archive contains generated model configuration and generated component/material algorithms. It contains no original floorplan raster, PDF, crop, source-image overlay, or legacy page bootstrap. Those source-media files are not needed to run these procedural recipes.

The geometric, finish, and construction assumptions remain illustrative. Publishing the generated recipes does not turn their dimensions into surveyed or construction-certified specifications.
