# Apartment 1A: native floorplan interpretation

Load [`apartment-1a.json`](apartment-1a.json) through the designer's **Open JSON** or the tour's **Load scene**. This is an editable `lumiere-building` version 10 example with 11 catalog objects. The application supplies its parametric components and built-in materials; this JSON does not load external files or code.

## Provenance

- Historical local generation artifact: `web-apartment-20261112/apartment-1a.json` (an audit record, not a runtime dependency).
- Generation process: `generate-web-apartment.mjs`. This names the original process; source acquisition and case-specific generator scripts are not required to load this example and are not bundled here.
- Basis: Crest Nicholson Upper Longcross Apartment 1A / Type A1 marketing brochure, page 6. [Source brochure](https://www.crestnicholson.com/uploads/pdf/media/brochures/20959-development-brochure.pdf).

## Interpretation

The source labels informed a single-unit interpretation: 8 floor regions, 25 walls/rails, 10 openings, and 11 equipment/storage objects. Height, sill/door dimensions, surface finishes, and unsized details are assumptions. The marketing plan is not a construction/as-built survey. Its PDF and cropped image are not included.

The editable model is provided without source images. The plain building JSON contains no image attachments. The optional saved project described below retains its original non-floorplan references. Original floorplan source images/PDF/crops are omitted; generated geometry and materials remain included. Source links identify the modeling evidence and do not grant a license to redistribute external imagery. Numeric geometry is an illustrative reconstruction, not a current survey or an assertion of access rights.

## Complete editable project

[apartment-1a.lumiere](apartment-1a.lumiere) is a `lumiere-project` version 2 with building version 10; load it through **Open complete project** or **Load scene**. Original artifact: `web-apartment-20261112/apartment-1a.lumiere`.

Only the original marketing floorplan image at `underlays[0].data` was removed (`underlays` is empty). Every other project field, generated model/component, material, frame, and setting is preserved. The plain building and this cleaned project retain the same generated geometry.
