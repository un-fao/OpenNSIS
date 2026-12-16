-- 050_field_texture_class.sql
-- Texture class of the fine earth, estimated in the field.
-- FAO Guidelines for Soil Description 2006, Table 25, "Key to the soil
-- textural classes": the eighteen classes a surveyor arrives at by rolling
-- and squeezing the moist soil between the fingers.
--
-- GloSIS has the property (textureFieldClassProperty, on a layer or horizon)
-- but gives it no code list, so until now it was not in the database. It is
-- added here with the GloSIS address; the categories are not part of GloSIS,
-- so their uri is left empty.
--
-- The list follows the Guidelines strictly: codes, names and order are the
-- ones printed in Table 25, nothing is added. Sandy loam (SL) and silt loam
-- (SiL) are printed twice, as clay-poor and clay-rich, with one code each:
-- they are one category each. The definition is the "~% clay" column of the
-- table. category_order holds the printed order.
--
-- A class is a category, not a measurement: it does not go to the numeric
-- observations with procedure FLDEST, which are percentages of sand, silt
-- and clay estimated by hand.
-- Idempotent.

INSERT INTO soil_data.property_desc (property_desc_id, property_name, definition, uri)
VALUES
    ('textureFieldClassProperty', 'Texture Field Class',
     'Texture class of the fine earth estimated in the field. Guidelines for Soil Description issued by the FAO: table 25',
     'http://w3id.org/glosis/model/layerhorizon/textureFieldClassProperty')
ON CONFLICT (property_desc_id) DO NOTHING;

WITH lists (property_desc_id, category_order, category_desc_id, notation, category_name, definition) AS (
    VALUES
    -- Table 25, Key to the soil textural classes
    ('textureFieldClassProperty',  1, 'textureFieldClassValueCode-S',    'S',    'Sand', 'About < 5 % clay'),
    ('textureFieldClassProperty',  2, 'textureFieldClassValueCode-US',   'US',   'Unsorted sand', 'Grain sizes are mixed; about < 5 % clay'),
    ('textureFieldClassProperty',  3, 'textureFieldClassValueCode-CS',   'CS',   'Very coarse and coarse sand', 'Most grains are very coarse (> 0.6 mm); about < 5 % clay'),
    ('textureFieldClassProperty',  4, 'textureFieldClassValueCode-MS',   'MS',   'Medium sand', 'Most grains are of medium size (0.2–0.6 mm); about < 5 % clay'),
    ('textureFieldClassProperty',  5, 'textureFieldClassValueCode-FS',   'FS',   'Fine sand', 'Most grains are of fine size (< 0.2 mm) but still grainy; about < 5 % clay'),
    ('textureFieldClassProperty',  6, 'textureFieldClassValueCode-VFS',  'VFS',  'Very fine sand', 'Most grains are of very fine size (< 0.12 mm), tending to be floury; about < 5 % clay'),
    ('textureFieldClassProperty',  7, 'textureFieldClassValueCode-LS',   'LS',   'Loamy sand', 'About < 12 % clay'),
    ('textureFieldClassProperty',  8, 'textureFieldClassValueCode-SL',   'SL',   'Sandy loam', 'Clay-poor: about < 10 % clay; clay-rich: about 10–25 % clay'),
    ('textureFieldClassProperty',  9, 'textureFieldClassValueCode-SiL',  'SiL',  'Silt loam', 'Clay-poor: about < 10 % clay; clay-rich: about 10–27 % clay'),
    ('textureFieldClassProperty', 10, 'textureFieldClassValueCode-Si',   'Si',   'Silt', 'About < 12 % clay'),
    ('textureFieldClassProperty', 11, 'textureFieldClassValueCode-L',    'L',    'Loam', 'About 8–27 % clay'),
    ('textureFieldClassProperty', 12, 'textureFieldClassValueCode-SCL',  'SCL',  'Sandy clay loam', 'About 20–35 % clay'),
    ('textureFieldClassProperty', 13, 'textureFieldClassValueCode-SC',   'SC',   'Sandy clay', 'About 35–55 % clay'),
    ('textureFieldClassProperty', 14, 'textureFieldClassValueCode-CL',   'CL',   'Clay loam', 'About 25–40 % clay'),
    ('textureFieldClassProperty', 15, 'textureFieldClassValueCode-C',    'C',    'Clay', 'About 40–60 % clay'),
    ('textureFieldClassProperty', 16, 'textureFieldClassValueCode-SiCL', 'SiCL', 'Silty clay loam', 'About 25–40 % clay'),
    ('textureFieldClassProperty', 17, 'textureFieldClassValueCode-SiC',  'SiC',  'Silty clay', 'About 40–60 % clay'),
    ('textureFieldClassProperty', 18, 'textureFieldClassValueCode-HC',   'HC',   'Heavy clay', 'About > 60 % clay')
), cat AS (
    INSERT INTO soil_data.category_desc (category_desc_id, notation, category_name, definition, uri)
    SELECT category_desc_id, notation, category_name, definition, NULL FROM lists
    ON CONFLICT (category_desc_id) DO NOTHING
)
INSERT INTO soil_data.observation_desc
       (procedure_desc_id, property_desc_id, category_desc_id, category_order, element)
SELECT 'FAO GfSD 2006', property_desc_id, category_desc_id, category_order, TRUE FROM lists
ON CONFLICT (property_desc_id, category_desc_id) DO NOTHING;
