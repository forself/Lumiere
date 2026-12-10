# Generated saved model and workbench example

These are canonical generated saved-model/workbench artifacts, supplied as a nondefault example. Nothing here changes the application's initial model.

| File | Format and use |
| --- | --- |
| [designer-project.lumiere](designer-project.lumiere) | `lumiere-project` version 2; Open complete project in the designer or load it in the tour. Includes the generated model and its room-photo reference |
| [building.json](building.json) | The exact saved project's building extracted as `lumiere-building` version 10; Open JSON / Load scene |
| [workspace.json](workspace.json) | `lumiere-capture-workspace` version 1; load in the capture/workbench page. Contains the saved capture and the matching non-floorplan photo attachment |
| [capture.json](capture.json) | `lumiere-capture` version 5, capture ID `capture-agent-workbench-demo`, revision 2; metadata/model without embedded photo bytes |
| [command-template.json](command-template.json) | `lumiere-capture-report` version 1, a revision-2 command example adding/configuring a demonstration placeholder |
| [review-template.json](review-template.json) | `lumiere-workbench` version 1, a revision-2 review example referencing the saved observations/view |
| [fixed-view-job.json](fixed-view-job.json) | `lumiere-reference-review-job` version 1, historical fixed-view comparison parameters |
| [provenance.json](provenance.json) | Source artifact hashes and explicit attachment audit |

All saved files came from the historical `agent-workbench-demo` generation collection; `building.json` is an extraction of the existing project data, not a regenerated model. The saved capture, project, and workspace carry the same revision-2 model. Each small command/review template is a separate example against a freshly loaded revision-2 capture: applying one changes the revision, so do not blindly apply the other afterward. The existing observations are already represented in the capture. The old base-revision-0 observations packet and large comparison/replay images are omitted as stale or duplicate process outputs.

The model uses generated component placements, dimensions, colors, and material IDs from the application's shared implementations. Its photograph-based geometry and camera contain assumptions; review statuses are workflow records, not automatic accuracy certification.

The complete project has no floorplan underlays, imported GLB assets, custom material channels, or IFC. Its only embedded reference is the same 68,612-byte room photograph in `workspace.json`, SHA-256 `449907ae50dc95f215805d774133cedadb753c33524400181d265f2a1964ab19`. It was visually checked to be a photograph, not a plan; it differs from the excluded original floorplan source. Original floorplan files/images/PDF/crops are not included. Source-photo provenance is preserved without inventing a public license. Generated case data and non-floorplan references are included under the user's explicit instruction.
