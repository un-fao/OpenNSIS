-- 044_withdraw_none_vegetation_crop.sql
-- Withdraws the two "None" categories that migration 043 added to the
-- vegetation and crop lists. The descriptive code lists follow the FAO
-- Guidelines for Soil Description 2006 strictly: Table 11 (vegetation) and
-- Table 9 (crops) have no such code, so it does not belong in them. A site
-- without vegetation or without crops is left without a value, as before.
--
-- 043 stays in the repository because it may already have run on a server;
-- after this migration every database is back to the lists of the
-- Guidelines (29 vegetation classes, 57 crop codes), whether it ran 043 or
-- not. A value recorded as "None" in the meantime is removed with the
-- category (the foreign keys of the result tables cascade), which leaves
-- that property empty for the site.
-- Idempotent.

DELETE FROM soil_data.observation_desc
 WHERE (property_desc_id, category_desc_id) IN (
       ('VegetationClassProperty', 'vegetationClassValueCode-N'),
       ('cropClassProperty',       'cropClassValueCode-N'));

DELETE FROM soil_data.category_desc
 WHERE category_desc_id IN ('vegetationClassValueCode-N', 'cropClassValueCode-N')
   AND uri IS NULL;
