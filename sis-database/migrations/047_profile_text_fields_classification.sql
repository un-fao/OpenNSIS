-- 047_profile_text_fields_classification.sql
-- Free text and soil classification for a described profile. The field
-- description so far only took a category from a code list, so what a
-- surveyor writes down in words, and the name of the soil, had no place.
--
-- 1. Text columns (all optional):
--      soil_data.plot      location      where the site is, in words
--                          map_sheet_id  number of the map sheet
--                          remarks       anything beyond the code lists
--      soil_data.element   remarks       notes on one horizon or layer
--      soil_data.specimen  remarks       notes on one sample
--    location, map sheet and remarks of the plot correspond to the GloSIS
--    attributes location, mapSheetID and remarks (Site and Plot). GloSIS
--    has no remarks for the layer / horizon or for the sample.
--
-- 2. soil_data.profile_classification: the classification of a profile,
--    one row per system and version, so that the same profile can be named
--    in several systems (WRB, Soil Taxonomy, the FAO legend, a national
--    system, a local name):
--      profile_id, system, version, name
--    The key is profile + system + version, so the version is always
--    given; for a local name without a version, "local" is written there
--    too. Rows go with their profile.
--    The soil typological unit tables are not used for this: they describe
--    the units of a soil map legend and link profiles to them as typical
--    profiles.
-- Idempotent.

ALTER TABLE soil_data.plot
    ADD COLUMN IF NOT EXISTS location     text,
    ADD COLUMN IF NOT EXISTS map_sheet_id text,
    ADD COLUMN IF NOT EXISTS remarks      text;
COMMENT ON COLUMN soil_data.plot.location     IS 'Where the site is, in words (GloSIS location)';
COMMENT ON COLUMN soil_data.plot.map_sheet_id IS 'Number of the map sheet the site is on (GloSIS mapSheetID)';
COMMENT ON COLUMN soil_data.plot.remarks      IS 'Free-text remarks on the site and profile (GloSIS remarks)';

ALTER TABLE soil_data.element
    ADD COLUMN IF NOT EXISTS remarks text;
COMMENT ON COLUMN soil_data.element.remarks IS 'Free-text remarks on the horizon or layer';

ALTER TABLE soil_data.specimen
    ADD COLUMN IF NOT EXISTS remarks text;
COMMENT ON COLUMN soil_data.specimen.remarks IS 'Free-text remarks on the sample';

CREATE TABLE IF NOT EXISTS soil_data.profile_classification (
    profile_id integer NOT NULL
               REFERENCES soil_data.profile(profile_id) ON UPDATE CASCADE ON DELETE CASCADE,
    system     text NOT NULL CHECK (btrim(system)  <> ''),
    version    text NOT NULL CHECK (btrim(version) <> ''),
    name       text NOT NULL CHECK (btrim(name)    <> ''),
    PRIMARY KEY (profile_id, system, version)
);
COMMENT ON TABLE soil_data.profile_classification IS
    'Classification of a soil profile: one row per classification system and version';
COMMENT ON COLUMN soil_data.profile_classification.system  IS 'Classification system, e.g. WRB, Soil Taxonomy, FAO, local';
COMMENT ON COLUMN soil_data.profile_classification.version IS 'Version or edition of the system, e.g. 2006; "local" for a local name';
COMMENT ON COLUMN soil_data.profile_classification.name    IS 'Name of the soil in that system';
