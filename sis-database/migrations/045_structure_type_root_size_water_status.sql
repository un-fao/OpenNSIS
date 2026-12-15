-- 045_structure_type_root_size_water_status.sql
-- Three code lists of the FAO Guidelines for Soil Description 2006 that the
-- field description lacked, because GloSIS (the source of the other lists)
-- does not carry them:
--
--   Structure type      Table 49  Codes for types of soil structure       23
--   Roots size          Table 79  Classification of the diameter of roots  7
--   Soil-water status   Table 57  Classification of moisture status of soil 6
--
-- All three are described per horizon (element level), next to the lists
-- already there: structure grade and size (Tables 47 and 50), roots
-- abundance (Table 80).
--
-- The lists follow the Guidelines strictly: codes, names and order are the
-- ones printed in the tables, nothing is added.
--   - Table 49 prints no definitions, so the structure types have none.
--   - Table 79: four classes, and the three combined codes of its note.
--   - Table 57 prints no codes, only the names: the name is the code. The
--     definition is the row of the table (the four field tests and pF).
-- category_order holds the printed order (the older lists have none and sort
-- by code, which would put the moisture classes in alphabetical order).
--
-- The three properties and their categories are not part of GloSIS, so
-- their uri is left empty (every GloSIS property and category carries one).
-- Idempotent.

INSERT INTO soil_data.property_desc (property_desc_id, property_name, definition, uri)
VALUES
    ('structureTypeProperty', 'Structure Type',
     'Codes for types of soil structure. Guidelines for Soil Description issued by the FAO: table 49', NULL),
    ('rootsSizeProperty', 'Roots Size',
     'Classification of the diameter of roots. Guidelines for Soil Description issued by the FAO: table 79', NULL),
    ('soilWaterStatusProperty', 'Soil-water Status',
     'Moisture condition of a horizon at the time the profile is described. Guidelines for Soil Description issued by the FAO: table 57', NULL)
ON CONFLICT (property_desc_id) DO NOTHING;

WITH lists (property_desc_id, category_order, category_desc_id, notation, category_name, definition) AS (
    VALUES
    -- Table 49, Codes for types of soil structure
    ('structureTypeProperty',  1, 'structureTypeValueCode-RS', 'RS', 'Rock structure', NULL),
    ('structureTypeProperty',  2, 'structureTypeValueCode-SS', 'SS', 'Stratified structure', NULL),
    ('structureTypeProperty',  3, 'structureTypeValueCode-SG', 'SG', 'Single grain', NULL),
    ('structureTypeProperty',  4, 'structureTypeValueCode-MA', 'MA', 'Massive', NULL),
    ('structureTypeProperty',  5, 'structureTypeValueCode-PM', 'PM', 'Porous massive', NULL),
    ('structureTypeProperty',  6, 'structureTypeValueCode-BL', 'BL', 'Blocky', NULL),
    ('structureTypeProperty',  7, 'structureTypeValueCode-AB', 'AB', 'Angular blocky', NULL),
    ('structureTypeProperty',  8, 'structureTypeValueCode-AP', 'AP', 'Angular blocky (parallelepiped)', NULL),
    ('structureTypeProperty',  9, 'structureTypeValueCode-AS', 'AS', 'Angular and subangular blocky', NULL),
    ('structureTypeProperty', 10, 'structureTypeValueCode-AW', 'AW', 'Angular blocky (wedge-shaped)', NULL),
    ('structureTypeProperty', 11, 'structureTypeValueCode-SA', 'SA', 'Subangular and angular blocky', NULL),
    ('structureTypeProperty', 12, 'structureTypeValueCode-SB', 'SB', 'Subangular blocky', NULL),
    ('structureTypeProperty', 13, 'structureTypeValueCode-SN', 'SN', 'Nutty subangular blocky', NULL),
    ('structureTypeProperty', 14, 'structureTypeValueCode-PR', 'PR', 'Prismatic', NULL),
    ('structureTypeProperty', 15, 'structureTypeValueCode-PS', 'PS', 'Subangular prismatic', NULL),
    ('structureTypeProperty', 16, 'structureTypeValueCode-WE', 'WE', 'Wedge-shaped', NULL),
    ('structureTypeProperty', 17, 'structureTypeValueCode-CO', 'CO', 'Columnar', NULL),
    ('structureTypeProperty', 18, 'structureTypeValueCode-GR', 'GR', 'Granular', NULL),
    ('structureTypeProperty', 19, 'structureTypeValueCode-WC', 'WC', 'Worm casts', NULL),
    ('structureTypeProperty', 20, 'structureTypeValueCode-PL', 'PL', 'Platy', NULL),
    ('structureTypeProperty', 21, 'structureTypeValueCode-CL', 'CL', 'Cloddy', NULL),
    ('structureTypeProperty', 22, 'structureTypeValueCode-CR', 'CR', 'Crumbly', NULL),
    ('structureTypeProperty', 23, 'structureTypeValueCode-LU', 'LU', 'Lumpy', NULL),
    -- Table 79, Classification of the diameter of roots (and the codes of its note)
    ('rootsSizeProperty', 1, 'rootsSizeValueCode-VF', 'VF', 'Very fine', '< 0.5 mm'),
    ('rootsSizeProperty', 2, 'rootsSizeValueCode-F',  'F',  'Fine',      '0.5–2 mm'),
    ('rootsSizeProperty', 3, 'rootsSizeValueCode-M',  'M',  'Medium',    '2–5 mm'),
    ('rootsSizeProperty', 4, 'rootsSizeValueCode-C',  'C',  'Coarse',    '> 5 mm'),
    ('rootsSizeProperty', 5, 'rootsSizeValueCode-FF', 'FF', 'Very fine and fine', 'Additional code (note to table 79)'),
    ('rootsSizeProperty', 6, 'rootsSizeValueCode-FM', 'FM', 'Fine and medium',    'Additional code (note to table 79)'),
    ('rootsSizeProperty', 7, 'rootsSizeValueCode-MC', 'MC', 'Medium and coarse',  'Additional code (note to table 79)'),
    -- Table 57, Classification of moisture status of soil (no codes printed: the name is the code)
    ('soilWaterStatusProperty', 1, 'soilWaterStatusValueCode-VeryDry', 'Very dry', 'Very dry',
     'Crushing: dusty or hard; forming (to a ball): not possible, seems to be warm; moistening: going very dark; rubbing (in the hand): not lighter; pF 5'),
    ('soilWaterStatusProperty', 2, 'soilWaterStatusValueCode-Dry', 'Dry', 'Dry',
     'Crushing: makes no dust; forming (to a ball): not possible, seems to be warm; moistening: going dark; rubbing (in the hand): hardly lighter; pF 4'),
    ('soilWaterStatusProperty', 3, 'soilWaterStatusValueCode-SlightlyMoist', 'Slightly moist', 'Slightly moist',
     'Crushing: makes no dust; forming (to a ball): possible (not sand); moistening: going slightly dark; rubbing (in the hand): obviously lighter; pF 3'),
    ('soilWaterStatusProperty', 4, 'soilWaterStatusValueCode-Moist', 'Moist', 'Moist',
     'Crushing: is sticky; forming (to a ball): finger moist and cool, weakly shiny; moistening: no change of colour; rubbing (in the hand): obviously lighter; pF 2'),
    ('soilWaterStatusProperty', 5, 'soilWaterStatusValueCode-Wet', 'Wet', 'Wet',
     'Crushing: free water; forming (to a ball): drops of water; moistening: no change of colour; pF 1'),
    ('soilWaterStatusProperty', 6, 'soilWaterStatusValueCode-VeryWet', 'Very wet', 'Very wet',
     'Crushing: free water; forming (to a ball): drops of water without crushing; moistening: no change of colour; pF 0')
), cat AS (
    INSERT INTO soil_data.category_desc (category_desc_id, notation, category_name, definition, uri)
    SELECT category_desc_id, notation, category_name, definition, NULL FROM lists
    ON CONFLICT (category_desc_id) DO NOTHING
)
INSERT INTO soil_data.observation_desc
       (procedure_desc_id, property_desc_id, category_desc_id, category_order, element)
SELECT 'FAO GfSD 2006', property_desc_id, category_desc_id, category_order, TRUE FROM lists
ON CONFLICT (property_desc_id, category_desc_id) DO NOTHING;
