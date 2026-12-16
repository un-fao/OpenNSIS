-- 046_gfsd_1990_site_lists.sql
-- Site code lists of the FAO Guidelines for Soil Description, 3rd edition
-- (revised), Rome 1990, that the fourth edition (2006) no longer prints.
-- Soil surveys described with the 1990 edition, or with a national manual
-- that follows it, record these properties and had no place for them:
--
--   Topography               1.3.1   8
--   Land element             1.3.3  18
--   Micro-topography         1.3.6  15
--   Grass cover              1.4.3   5
--   Effective soil depth     1.5.2   5
--   Drainage class           1.7.1   7 + 2 intermediate classes of the text
--   Internal drainage        1.7.2   6  (saturation)
--   External drainage        1.7.3   5
--   Flood frequency          1.7.4  10  (existing GloSIS property, list empty)
--   Flood duration           1.7.4   7  (existing GloSIS property, list empty)
--   Flood depth              1.7.4   5
--   Groundwater depth class  1.7.5   6
--   Phreatic water depth     1.7.5   5
--   Groundwater quality      1.7.5   6
--
-- All are recorded for the site (plot level) under the procedure
-- 'FAO GfSD 1990', which existed without any list, so the two editions stay
-- apart. Codes, names and order are the ones printed in the 1990 edition,
-- with these three notes:
--   - Micro-topography: the book prints the code GI twice, for "Gilgai
--     (unspecified)" and for "Low gilgai". Two values need two codes: low
--     gilgai is GL here (as HL is low hummocks).
--   - Drainage class: the list has seven classes; the text of the section
--     adds "intermediate classes, such as well to moderately well drained
--     (WM) and imperfectly to poorly drained (IP)". Both are included, each
--     placed between its two neighbours.
--   - Not included: the hydraulic conductivity classes of 1.7.2 (hydraulic
--     conductivity is a numeric property, HYDCOND), and the minimum and
--     maximum groundwater levels of 1.7.5 (the class is recorded for the
--     present level).
--
-- The new properties and all the categories are not part of GloSIS, so their
-- uri is left empty. floodFrequencyProperty and floodDurationProperty are
-- GloSIS properties and keep theirs.
--
-- The reference of the procedure said "Fourth Edition, 1990"; the 1990
-- edition is the third (revised), the fourth is the 2006 one.
-- Idempotent.

UPDATE soil_data.procedure_desc
   SET reference = 'Food and Agriculture Organisation of the United Nations, Guidelines for Soil Description, Third Edition (Revised), 1990'
 WHERE procedure_desc_id = 'FAO GfSD 1990'
   AND reference LIKE '%Fourth Edition, 1990%';

INSERT INTO soil_data.property_desc (property_desc_id, property_name, definition, uri)
VALUES
    ('topographyProperty', 'Topography',
     'Differences in elevation of the land surface on a broad scale, derived from the most representative slope gradient of the area around the site. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.3.1', NULL),
    ('landElementProperty', 'Land Element',
     'Geomorphology of the immediate surroundings of the site; in most cases a subdivision of the landform. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.3.3', NULL),
    ('microTopographyProperty', 'Micro-topography',
     'Natural or artificial differences in height over short distances. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.3.6', NULL),
    ('grassCoverProperty', 'Grass Cover',
     'Estimated cover of the ground by grass. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.4.3', NULL),
    ('effectiveSoilDepthProperty', 'Effective Soil Depth',
     'Depth of the soil at which root growth of grasses or crops is strongly inhibited. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.5.2', NULL),
    ('drainageClassProperty', 'Drainage Class',
     'Frequency and duration of the periods when the soil is free of saturation or partial saturation. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.1', NULL),
    ('internalDrainageSaturationProperty', 'Internal Drainage (Saturation)',
     'Period during which the soil near the surface is saturated by groundwater or a perched water table. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.2', NULL),
    ('externalDrainageProperty', 'External Drainage',
     'Relative position of the site in the landscape and the consequent movement of surface water: receiving or shedding. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.3', NULL),
    ('floodDepthProperty', 'Flood Depth',
     'Estimated depth of flooding, or temporary inundation. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.4', NULL),
    ('groundwaterDepthClassProperty', 'Groundwater Depth Class',
     'Depth class of the groundwater table in the soil at the time of the description. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.5', NULL),
    ('phreaticWaterDepthProperty', 'Phreatic Water Depth',
     'Depth class of a deeper groundwater table (phreatic water), when it is known. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.5', NULL),
    ('groundwaterQualityProperty', 'Groundwater Quality',
     'Quality of the groundwater. Guidelines for Soil Description issued by the FAO, 3rd edition (revised) 1990: section 1.7.5', NULL)
ON CONFLICT (property_desc_id) DO NOTHING;

WITH lists (property_desc_id, category_order, category_desc_id, notation, category_name, definition) AS (
    VALUES
    -- 1.3.1 Topography
    ('topographyProperty', 1, 'topographyValueCode-F', 'F', 'Flat', '0 - 0.5%'),
    ('topographyProperty', 2, 'topographyValueCode-A', 'A', 'Almost flat', '0.5 - 2%'),
    ('topographyProperty', 3, 'topographyValueCode-G', 'G', 'Gently undulating', '2 - 5%'),
    ('topographyProperty', 4, 'topographyValueCode-U', 'U', 'Undulating', '5 - 10%'),
    ('topographyProperty', 5, 'topographyValueCode-R', 'R', 'Rolling', '10 - 15%'),
    ('topographyProperty', 6, 'topographyValueCode-H', 'H', 'Hilly', '15 - 30%'),
    ('topographyProperty', 7, 'topographyValueCode-S', 'S', 'Steeply dissected', '> 30%, moderate range of elevation'),
    ('topographyProperty', 8, 'topographyValueCode-M', 'M', 'Mountainous', '> 30%, great range of elevation (> 300 m)'),
    -- 1.3.3 Land element ("some examples of land elements and their suggested codes")
    ('landElementProperty',  1, 'landElementValueCode-IF', 'IF', 'Interfluve', NULL),
    ('landElementProperty',  2, 'landElementValueCode-VA', 'VA', 'Valley', NULL),
    ('landElementProperty',  3, 'landElementValueCode-VF', 'VF', 'Valley floor', NULL),
    ('landElementProperty',  4, 'landElementValueCode-CH', 'CH', 'Channel', NULL),
    ('landElementProperty',  5, 'landElementValueCode-LE', 'LE', 'Levee', NULL),
    ('landElementProperty',  6, 'landElementValueCode-TE', 'TE', 'Terrace', NULL),
    ('landElementProperty',  7, 'landElementValueCode-FP', 'FP', 'Floodplain', NULL),
    ('landElementProperty',  8, 'landElementValueCode-LA', 'LA', 'Lagoon', NULL),
    ('landElementProperty',  9, 'landElementValueCode-PA', 'PA', 'Pan', NULL),
    ('landElementProperty', 10, 'landElementValueCode-CO', 'CO', 'Coral reef', NULL),
    ('landElementProperty', 11, 'landElementValueCode-CA', 'CA', 'Caldera', NULL),
    ('landElementProperty', 12, 'landElementValueCode-DE', 'DE', 'Depression', NULL),
    ('landElementProperty', 13, 'landElementValueCode-DU', 'DU', 'Dune', NULL),
    ('landElementProperty', 14, 'landElementValueCode-LD', 'LD', 'Longitudinal dune', NULL),
    ('landElementProperty', 15, 'landElementValueCode-ID', 'ID', 'Interdunal depression', NULL),
    ('landElementProperty', 16, 'landElementValueCode-SL', 'SL', 'Slope', NULL),
    ('landElementProperty', 17, 'landElementValueCode-RI', 'RI', 'Ridge', NULL),
    ('landElementProperty', 18, 'landElementValueCode-BR', 'BR', 'Beachridge', NULL),
    -- 1.3.6 Micro-topography (GL: printed GI, see the header)
    ('microTopographyProperty',  1, 'microTopographyValueCode-LE', 'LE', 'No micro-relief', 'Surface is (nearly) level'),
    ('microTopographyProperty',  2, 'microTopographyValueCode-GI', 'GI', 'Gilgai (unspecified)', NULL),
    ('microTopographyProperty',  3, 'microTopographyValueCode-GL', 'GL', 'Low gilgai',
     'Height difference (within 10 m) < 20 cm. The 1990 edition prints the code GI, the same as Gilgai (unspecified); GL is used so that the two can be told apart'),
    ('microTopographyProperty',  4, 'microTopographyValueCode-GM', 'GM', 'Medium gilgai', 'Height difference (within 10 m) 20 - 40 cm'),
    ('microTopographyProperty',  5, 'microTopographyValueCode-GH', 'GH', 'High gilgai', 'Height difference (within 10 m) > 40 cm'),
    ('microTopographyProperty',  6, 'microTopographyValueCode-TM', 'TM', 'Termite or ant mounds', NULL),
    ('microTopographyProperty',  7, 'microTopographyValueCode-AT', 'AT', 'Animal tracks', NULL),
    ('microTopographyProperty',  8, 'microTopographyValueCode-AB', 'AB', 'Animal burrows', NULL),
    ('microTopographyProperty',  9, 'microTopographyValueCode-HU', 'HU', 'Hummocks (unspecified)', NULL),
    ('microTopographyProperty', 10, 'microTopographyValueCode-HL', 'HL', 'Low hummocks', 'Height difference < 20 cm'),
    ('microTopographyProperty', 11, 'microTopographyValueCode-HM', 'HM', 'Medium hummocks', 'Height difference 20 - 40 cm'),
    ('microTopographyProperty', 12, 'microTopographyValueCode-HH', 'HH', 'High hummocks', 'Height difference > 40 cm'),
    ('microTopographyProperty', 13, 'microTopographyValueCode-SS', 'SS', 'Shifting sands', NULL),
    ('microTopographyProperty', 14, 'microTopographyValueCode-TS', 'TS', 'Terracettes', NULL),
    ('microTopographyProperty', 15, 'microTopographyValueCode-RI', 'RI', 'Ripples', NULL),
    -- 1.4.3 Vegetation: grass cover
    ('grassCoverProperty', 1, 'grassCoverValueCode-0', '0', 'No cover', NULL),
    ('grassCoverProperty', 2, 'grassCoverValueCode-1', '1', '0 - 15%', NULL),
    ('grassCoverProperty', 3, 'grassCoverValueCode-2', '2', '15 - 40%', NULL),
    ('grassCoverProperty', 4, 'grassCoverValueCode-3', '3', '40 - 80%', NULL),
    ('grassCoverProperty', 5, 'grassCoverValueCode-4', '4', '> 80%', NULL),
    -- 1.5.2 Effective soil depth
    ('effectiveSoilDepthProperty', 1, 'effectiveSoilDepthValueCode-1', '1', 'Very shallow', '< 30 cm'),
    ('effectiveSoilDepthProperty', 2, 'effectiveSoilDepthValueCode-2', '2', 'Shallow', '30 - 50 cm'),
    ('effectiveSoilDepthProperty', 3, 'effectiveSoilDepthValueCode-3', '3', 'Moderately deep', '50 - 100 cm'),
    ('effectiveSoilDepthProperty', 4, 'effectiveSoilDepthValueCode-4', '4', 'Deep', '100 - 150 cm'),
    ('effectiveSoilDepthProperty', 5, 'effectiveSoilDepthValueCode-5', '5', 'Very deep', '> 150 cm'),
    -- 1.7.1 Drainage classes (WM and IP: intermediate classes of the text)
    ('drainageClassProperty', 1, 'drainageClassValueCode-E', 'E', 'Excessively drained',
     'Water is removed from the soil very rapidly. The soils are commonly very coarse textured or rocky, shallow or on steep slopes.'),
    ('drainageClassProperty', 2, 'drainageClassValueCode-S', 'S', 'Somewhat excessively drained',
     'The water is removed from soil rapidly. The soils are commonly sandy and very pervious.'),
    ('drainageClassProperty', 3, 'drainageClassValueCode-W', 'W', 'Well drained',
     'Water is removed from the soil readily but not rapidly. The soils commonly retain optimal amounts of moisture, but wetness does not inhibit growth of roots for significant periods.'),
    ('drainageClassProperty', 4, 'drainageClassValueCode-WM', 'WM', 'Well to moderately well drained',
     'Intermediate class, named in the text of section 1.7.1.'),
    ('drainageClassProperty', 5, 'drainageClassValueCode-M', 'M', 'Moderately well drained',
     'Water is removed from the soil somewhat slowly during some periods of the year. The soils are wet for short periods within the rooting depth. They commonly have an almost impervious layer, or periodically receive heavy rainfall.'),
    ('drainageClassProperty', 6, 'drainageClassValueCode-I', 'I', 'Somewhat poorly (imperfectly) drained',
     'Water is removed slowly so that the soil is wet at a shallow depth for significant periods. The soils commonly have an almost impervious layer, a high water table, additions of water by seepage, or very frequent rainfall.'),
    ('drainageClassProperty', 7, 'drainageClassValueCode-IP', 'IP', 'Imperfectly to poorly drained',
     'Intermediate class, named in the text of section 1.7.1.'),
    ('drainageClassProperty', 8, 'drainageClassValueCode-P', 'P', 'Poorly drained',
     'Water is removed so slowly that the soils are commonly wet at a shallow depth for considerable periods. The soils commonly have a shallow water table which is usually the result of an almost impervious layer, seepage, or very frequent rainfall.'),
    ('drainageClassProperty', 9, 'drainageClassValueCode-V', 'V', 'Very poorly drained',
     'Water is removed so slowly that the soils are wet at shallow depths for long periods. The soils have a very shallow water table and are commonly in level or depressed sites or have very high rainfall falling almost every day.'),
    -- 1.7.2 Internal drainage: saturation
    ('internalDrainageSaturationProperty', 1, 'internalDrainageSaturationValueCode-W', 'W', 'Never saturated (well drained)', NULL),
    ('internalDrainageSaturationProperty', 2, 'internalDrainageSaturationValueCode-R', 'R', 'Rarely saturated (a few days in some years)', NULL),
    ('internalDrainageSaturationProperty', 3, 'internalDrainageSaturationValueCode-S', 'S', 'Saturated for short periods in most years (up to 30 days)', NULL),
    ('internalDrainageSaturationProperty', 4, 'internalDrainageSaturationValueCode-L', 'L', 'Saturated for long periods every year', NULL),
    ('internalDrainageSaturationProperty', 5, 'internalDrainageSaturationValueCode-V', 'V', 'Always saturated (very poorly drained)', NULL),
    ('internalDrainageSaturationProperty', 6, 'internalDrainageSaturationValueCode-NK', 'NK', 'Not known', NULL),
    -- 1.7.3 External drainage
    ('externalDrainageProperty', 1, 'externalDrainageValueCode-P', 'P', 'Ponded (run-on site)', NULL),
    ('externalDrainageProperty', 2, 'externalDrainageValueCode-N', 'N', 'Neither receiving nor shedding water', NULL),
    ('externalDrainageProperty', 3, 'externalDrainageValueCode-S', 'S', 'Slow run-off', NULL),
    ('externalDrainageProperty', 4, 'externalDrainageValueCode-M', 'M', 'Moderately rapid run-off', NULL),
    ('externalDrainageProperty', 5, 'externalDrainageValueCode-R', 'R', 'Rapid run-off', NULL),
    -- 1.7.4 Flooding: frequency
    ('floodFrequencyProperty',  1, 'floodFrequencyValueCode-N', 'N', 'None', NULL),
    ('floodFrequencyProperty',  2, 'floodFrequencyValueCode-D', 'D', 'Daily', NULL),
    ('floodFrequencyProperty',  3, 'floodFrequencyValueCode-W', 'W', 'Weekly', NULL),
    ('floodFrequencyProperty',  4, 'floodFrequencyValueCode-M', 'M', 'Monthly', NULL),
    ('floodFrequencyProperty',  5, 'floodFrequencyValueCode-A', 'A', 'Annually', NULL),
    ('floodFrequencyProperty',  6, 'floodFrequencyValueCode-B', 'B', 'Biennially', NULL),
    ('floodFrequencyProperty',  7, 'floodFrequencyValueCode-F', 'F', 'Once every 2-4 years', NULL),
    ('floodFrequencyProperty',  8, 'floodFrequencyValueCode-T', 'T', 'Once every 5-10 years', NULL),
    ('floodFrequencyProperty',  9, 'floodFrequencyValueCode-R', 'R', 'Rare (less than once in 10 years)', NULL),
    ('floodFrequencyProperty', 10, 'floodFrequencyValueCode-NK', 'NK', 'Not known', NULL),
    -- 1.7.4 Flooding: duration
    ('floodDurationProperty', 1, 'floodDurationValueCode-1', '1', 'Less than 1 day', NULL),
    ('floodDurationProperty', 2, 'floodDurationValueCode-2', '2', '1 - 15 days', NULL),
    ('floodDurationProperty', 3, 'floodDurationValueCode-3', '3', '15 - 30 days', NULL),
    ('floodDurationProperty', 4, 'floodDurationValueCode-4', '4', '30 - 90 days', NULL),
    ('floodDurationProperty', 5, 'floodDurationValueCode-5', '5', '90 - 180 days', NULL),
    ('floodDurationProperty', 6, 'floodDurationValueCode-6', '6', '180 - 360 days', NULL),
    ('floodDurationProperty', 7, 'floodDurationValueCode-7', '7', 'Continuous', NULL),
    -- 1.7.4 Flooding: depth
    ('floodDepthProperty', 1, 'floodDepthValueCode-1', '1', 'Very shallow', '0 - 25 cm'),
    ('floodDepthProperty', 2, 'floodDepthValueCode-2', '2', 'Shallow', '25 - 50 cm'),
    ('floodDepthProperty', 3, 'floodDepthValueCode-3', '3', 'Moderately deep', '50 - 100 cm'),
    ('floodDepthProperty', 4, 'floodDepthValueCode-4', '4', 'Deep', '100 - 150 cm'),
    ('floodDepthProperty', 5, 'floodDepthValueCode-5', '5', 'Very deep', '> 150 cm'),
    -- 1.7.5 Groundwater: depth
    ('groundwaterDepthClassProperty', 1, 'groundwaterDepthClassValueCode-N', 'N', 'Not observed', NULL),
    ('groundwaterDepthClassProperty', 2, 'groundwaterDepthClassValueCode-V', 'V', 'Very shallow', '0 - 25 cm'),
    ('groundwaterDepthClassProperty', 3, 'groundwaterDepthClassValueCode-S', 'S', 'Shallow', '25 - 50 cm'),
    ('groundwaterDepthClassProperty', 4, 'groundwaterDepthClassValueCode-M', 'M', 'Moderately deep', '50 - 100 cm'),
    ('groundwaterDepthClassProperty', 5, 'groundwaterDepthClassValueCode-D', 'D', 'Deep', '100 - 150 cm'),
    ('groundwaterDepthClassProperty', 6, 'groundwaterDepthClassValueCode-E', 'E', 'Very deep', '> 150 cm'),
    -- 1.7.5 Groundwater: deeper tables (phreatic water)
    ('phreaticWaterDepthProperty', 1, 'phreaticWaterDepthValueCode-S', 'S', 'Shallow phreatic water', '2 - 3 m'),
    ('phreaticWaterDepthProperty', 2, 'phreaticWaterDepthValueCode-M', 'M', 'Moderately deep phreatic water', '3 - 5 m'),
    ('phreaticWaterDepthProperty', 3, 'phreaticWaterDepthValueCode-D', 'D', 'Deep phreatic water', '5 - 8 m'),
    ('phreaticWaterDepthProperty', 4, 'phreaticWaterDepthValueCode-E', 'E', 'Extremely deep phreatic water', '> 8 m'),
    ('phreaticWaterDepthProperty', 5, 'phreaticWaterDepthValueCode-NK', 'NK', 'Not known', NULL),
    -- 1.7.5 Groundwater: quality
    ('groundwaterQualityProperty', 1, 'groundwaterQualityValueCode-SA', 'SA', 'Saline', NULL),
    ('groundwaterQualityProperty', 2, 'groundwaterQualityValueCode-BR', 'BR', 'Brackish', NULL),
    ('groundwaterQualityProperty', 3, 'groundwaterQualityValueCode-FR', 'FR', 'Fresh', NULL),
    ('groundwaterQualityProperty', 4, 'groundwaterQualityValueCode-PO', 'PO', 'Polluted', NULL),
    ('groundwaterQualityProperty', 5, 'groundwaterQualityValueCode-OX', 'OX', 'Oxygenated', NULL),
    ('groundwaterQualityProperty', 6, 'groundwaterQualityValueCode-SG', 'SG', 'Stagnating', NULL)
), cat AS (
    INSERT INTO soil_data.category_desc (category_desc_id, notation, category_name, definition, uri)
    SELECT category_desc_id, notation, category_name, definition, NULL FROM lists
    ON CONFLICT (category_desc_id) DO NOTHING
)
INSERT INTO soil_data.observation_desc
       (procedure_desc_id, property_desc_id, category_desc_id, category_order, plot)
SELECT 'FAO GfSD 1990', property_desc_id, category_desc_id, category_order, TRUE FROM lists
ON CONFLICT (property_desc_id, category_desc_id) DO NOTHING;
