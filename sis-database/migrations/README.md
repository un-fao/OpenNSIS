# Database migrations

Incremental, **idempotent** SQL applied to a *live* database by the repo-root
`update.sh`, so countries can update an installed SIS without wiping the data
they uploaded.

This is the in-place counterpart to the full seed dump
(`sis-database/sis-database_latest_with_codelist.sql`): the dump is what a
*fresh* install loads once; migrations are how an *existing* install moves
forward without reloading (and thus erasing) its data.

## How it works

`update.sh` keeps a ledger table:

```sql
api.schema_migration (filename text primary key, applied_at timestamptz)
```

On each run it applies every `sis-database/migrations/NNN_*.sql` not yet in that
table, in **filename order** (by basename), each inside a single transaction
together with its bookkeeping insert. A failure rolls the whole file back and
records nothing, so re-running is safe.

## Writing a migration

1. Create the next number: `002_short_description.sql`, `003_…`, …
   Numbers are zero-padded and define the apply order — never renumber an
   existing one, and never edit a migration that may already be applied
   somewhere; add a new one instead.
2. Make it **idempotent and transaction-safe** so a re-run (or a fresh install
   that already has the change from the dump) is a harmless no-op:
   - `CREATE OR REPLACE FUNCTION/VIEW …`
   - `ALTER TABLE … ADD COLUMN IF NOT EXISTS …`
   - `CREATE TABLE/INDEX IF NOT EXISTS …`
   - `INSERT … ON CONFLICT DO NOTHING`
   - Avoid statements that can't run inside a transaction (e.g.
     `CREATE INDEX CONCURRENTLY`, some `ALTER TYPE … ADD VALUE`). If you truly
     need one, flag it — the runner uses `--single-transaction`.
3. Keep the dump in sync: also fold the change into the seed dump so fresh
   installs get it directly. (A migration then just converges older installs.)
4. Test: `./update.sh` applies it; run again — it should report `skip`.

## Scope

Migrations cover **schema, views, functions/triggers, and reference-data**
changes. They do **not** rebuild application code (that's `update.sh` doing
`up --build` on the app containers) and do **not** upgrade the Postgres / pyCSW /
MapServer base images (a deliberate manual step, with care, because of the data
volumes).

## History

- `001_hsv_colour_ramp.sql` — HSV colour-ramp triggers (`soil_data.class`,
  `soil_data.map`, `soil_data._ramp_color`); also fixes `map()`'s
  mapped_property join. Idempotent; already in fresh dumps.
- `002_vw_api_profile_mapset_id.sql` — `api.vw_api_profile` exposes `mapset_id`
  (DROP + CREATE, no dependents). Idempotent; already in fresh dumps.
- `003_mapset_locations_only.sql` — Per-project "share locations only" flag.
- `004_class_uniform_raster.sql` — `soil_data.class()` no longer fails on a
  uniform raster (minimum equal to maximum).
- `005_mapset_hide_download.sql` — Per-project "hide download" flag.
- `006_plot_profile_code_not_unique.sql` — `plot_code` / `profile_code` are
  real-world labels, not identifiers: uniqueness is dropped, the surrogate keys
  identify a row.
- `007_mapset_period_allow_equal.sql` — Allow a mapset time period to be a
  single instant: begin <= end instead of strictly begin < end.
- `008_admin_divisions.sql` — Administrative division layers: admin-uploaded
  polygon boundaries (country, provinces, municipalities, …) shown on the map
  under an "Administrative divisions" group.
- `009_admin_division_stroke_type.sql` — Stroke type for administrative
  division layers: continuous (solid), dashed, dotted or dash-dot outlines,
  editable alongside the other symbology fields.
- `010_language_setting.sql` — Seeds the `LANGUAGE` setting (instance default
  interface language) on existing installs.
- `011_raster_query_tolerance.sql` — Raster GetFeatureInfo works at any zoom
  level.
- `012_categorical_class_styles.sql` — Categorical rasters render from their
  class table.
- `013_custom_class_breaks.sql` — Custom class breaks for quantitative rasters.
- `014_layer_default_opacity.sql` — Per-layer default opacity for the map view.
- `015_profile_symbology.sql` — Per-project symbology for soil-profile layers.
- `016_profile_active_default.sql` — Soil-profile layers can be published but
  not active by default.
- `017_layer_panel_collapsed_setting.sql` — Seed the LAYER_PANEL_COLLAPSED
  setting: whether the map view's layer panel starts collapsed (just the burger
  glyph) or expanded.
- `018_layer_display_order.sql` — Admin-defined ordering for map-view layer
  lists.
- `019_wms_onlineresource.sql` — Advertise wms_onlineresource in generated
  mapfiles.
- `020_admin_division_active_default.sql` — Active (default-on) toggle for
  administrative division layers.
- `021_admin_division_min_zoom.sql` — Zoom visibility for administrative
  division layers.
- `022_admin_division_label_attribute.sql` — Text labels for administrative
  division layers.
- `023_specimen_field_lab_ids.sql` — Chain-of-custody identifiers on specimens
  (SoilFER-LIMS integration).
- `024_uploaded_dataset_source.sql` — Record where a staged dataset came from.
- `025_lims_connections.sql` — Laboratory (LIMS) API connections for the ETL.
- `026_uploaded_dataset_status_partial.sql` — Allow the 'Partial' dataset
  status the API has always written.
- `027_specimen_field_id_not_unique.sql` — `sample_field_id` is an identifier,
  not a global uniqueness domain.
- `028_property_classification_keywords.sql` — Controlled classification
  keywords on the soil-property catalogue.
- `029_glosis_view_grants.sql` — Restore the sis_glosis read grants on the
  federation data views.
- `030_glosis_hub_settings.sql` — Settings for the "Connect to GloSIS Discovery
  Hub" flow.
- `031_positional_accuracy_comment.sql` — Document the unit convention for
  plot.positional_accuracy.
- `032_method_quality.sql` — Per-procedure measurement quality + censored
  results.
- `033_site_cms.sql` — Public landing page content (issue #13, v1 as amended).
- `034_sampling_design.sql` — Sampling design (SoilFER three-stage CSC) —
  designs and their features.
- `035_sampling_design_publish.sql` — Sampling designs become publishable map
  layers.
- `036_site_single_version.sql` — Drop site versioning — one published copy
  instead of snapshots.
- `037_news_posts.sql` — News — blog-style posts on the public website (/news).
- `038_news_tags.sql` — Tags on news posts (lowercase strings; filter pills on
  /news).
- `039_site_live_by_default.sql` — The public website is live by default: flips
  the stored `SITE_LANDING_ENABLED` on installs that never published a site.
- `040_profile_database.sql` — Database tab: descriptive results are deleted
  with their plot / profile / element (`ON DELETE CASCADE`), profile
  photographs (`api.profile_photo`), and the `can_edit_data` permission on
  `api.user`.
- `041_vw_observation_num.sql` — View `soil_data.vw_observation_num`: the
  observations (property + method, unit, bounds) with the names of the
  property and of the method next to their codes.
- `042_rgb_image_rasters.sql` — Scanned paper maps: a raster with 3 or 4
  bands of 8 bits is an RGB image, and `soil_data.map()` writes it a mapfile
  without colour classes (drawn in its own colours, averaged resampling).
  Single-band rasters are generated as before.
- `043_none_vegetation_crop.sql` — A *None* category at the top of the
  vegetation and crop lists (additions of OpenNSIS: not in the FAO Guidelines
  for Soil Description 2006 nor in GloSIS, so they carry no `uri`).
- `044_withdraw_none_vegetation_crop.sql` — Withdraws the two *None*
  categories of 043: the descriptive code lists follow the FAO Guidelines for
  Soil Description 2006 strictly, and Tables 9 and 11 have no such code.
- `045_structure_type_root_size_water_status.sql` — Three horizon code lists
  of the FAO Guidelines for Soil Description 2006 that GloSIS does not carry:
  structure type (Table 49), roots size (Table 79) and soil-water status
  (Table 57). Codes, names and order as printed; no `uri` (not in GloSIS).
- `046_gfsd_1990_site_lists.sql` — Fourteen site code lists of the FAO
  Guidelines for Soil Description, 3rd edition (revised) 1990, that the 2006
  edition no longer prints: topography, land element, micro-topography,
  grass cover, effective soil depth, drainage class, internal and external
  drainage, flood frequency, duration and depth, groundwater depth, phreatic
  water depth and groundwater quality. Recorded under the procedure
  `FAO GfSD 1990` (its reference is corrected to "Third Edition (Revised)").
  Codes, names and order as printed, except low gilgai (GL; the book prints
  GI twice) and the two intermediate drainage classes named in the text
  (WM, IP).
- `047_profile_text_fields_classification.sql` — Free text and soil
  classification for profiles. New text columns `plot.location`,
  `plot.map_sheet_id`, `plot.remarks`, `element.remarks` and
  `specimen.remarks`, and the table `soil_data.profile_classification`
  (`profile_id`, `system`, `version`, `name`; primary key on the first
  three), so one profile can carry its name in several systems (for example
  FAO 1990, WRB 2006 and a local name). All three are compulsory; a local
  name is recorded with `local` as system and as version.
- `048_ind_x_plot.sql` — Authors of a profile. New table
  `soil_data.ind_x_plot` (`individual_id`, `plot_id`; primary key on both)
  links the people who described and sampled a plot to it. The API only
  accepts people listed under the plot's project in `proj_x_org_x_ind`, so
  every author has an organisation and appears in the project's credits. A
  person who is still an author cannot be deleted from `individual`.
- `049_element_colour.sql` — Soil colour of a horizon. New table
  `soil_data.element_colour` (`element_id`, `condition`, `hue`, `value`,
  `chroma`; primary key on the first two) holds the Munsell colour of the
  soil matrix, one for the moist and one for the dry condition, as the
  Guidelines for Soil Description 2006 ask. Not a code list: the Guidelines
  print none, so hue, value and chroma are stored as read from the chart.
- `050_field_texture_class.sql` — Field texture class. The GloSIS property
  `textureFieldClassProperty` (horizon level), which GloSIS leaves without a
  code list, gets the eighteen classes of Table 25 of the Guidelines for
  Soil Description 2006 (S, US, CS, MS, FS, VFS, LS, SL, SiL, Si, L, SCL, SC,
  CL, C, SiCL, SiC, HC) under procedure `FAO GfSD 2006`.

Each file's own header holds the full rationale.
