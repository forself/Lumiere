# Taiwan county population: 3D pie

Load [`population-pie.json`](population-pie.json) through the designer's **Open JSON** or the tour's **Load scene**. This is an editable `lumiere-building` version 10 example with 71 catalog objects. The application supplies its parametric components and built-in materials; this JSON does not load external files or code.

## Provenance

- Historical local generation artifact: `population-pie-20261110/population-pie.json` (an audit record, not a runtime dependency).
- Generation process: `generate-population-pie.mjs`. This names the original process; source acquisition and case-specific generator scripts are not required to load this example and are not bundled here.
- Basis: The same end-of-October-2026 Ministry of the Interior population snapshot as the bar example. [Official source](https://www.ris.gov.tw/info-popudata/app/awFastDownload/view?type=ods&m4c=m0s1&d5c=11510).

## Interpretation

All sectors share a radius and thickness; angles encode unrounded population proportions. Rounded display percentages may sum to 100.02%. Editing sector geometry does not rewrite population values. This is a historical example, not a live data feed.

The editable model is provided without source images. The plain building JSON contains no image attachments. The optional saved project described below retains its original non-floorplan references. Original floorplan source images/PDF/crops are omitted; generated geometry and materials remain included. Source links identify the modeling evidence and do not grant a license to redistribute external imagery. Numeric geometry is an illustrative reconstruction, not a current survey or an assertion of access rights.

The included CSV, `population-data.json`, and chart index retain the numeric snapshot and source mapping. The original ODS/extraction cache is omitted; its source URL and recorded SHA-256 remain provenance. No additional redistribution grant for the external source document is asserted.

## Complete editable project

[population-pie.lumiere](population-pie.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `population-pie-20261110/population-pie.lumiere`.

All model/material data is retained, including 0 embedded material channel(s). No original floorplan image is present. This saved project is an optional nondefault example.
