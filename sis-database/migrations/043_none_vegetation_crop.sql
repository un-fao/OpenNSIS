-- 043_none_vegetation_crop.sql
-- "None" in the vegetation and crop lists. The two lists come from the FAO
-- Guidelines for Soil Description 2006 (Table 11, vegetation; Table 9, crops)
-- through GloSIS, and neither has a value for a site without vegetation or
-- without crops, so such a site could only be left empty, which reads as
-- "not described". National forms do record it (for instance "sem vegetação"
-- and "sem culturas" on the profile form used in Mozambique).
--
-- The two categories follow the naming of the other lists that have a
-- "None" (code N). They are additions of OpenNSIS: they are not part of
-- GloSIS, so their uri is left empty (every GloSIS category carries one).
-- category_order 0 puts them at the top of their list; the other categories
-- have no order and keep sorting by code.
-- Idempotent.

INSERT INTO soil_data.category_desc (category_desc_id, notation, category_name, definition, uri)
VALUES
    ('vegetationClassValueCode-N', 'N', 'None',
     'No vegetation. Added by OpenNSIS: not in Table 11 of the FAO Guidelines for Soil Description 2006, nor in GloSIS.',
     NULL),
    ('cropClassValueCode-N', 'N', 'None',
     'No crops. Added by OpenNSIS: not in Table 9 of the FAO Guidelines for Soil Description 2006, nor in GloSIS.',
     NULL)
ON CONFLICT (category_desc_id) DO NOTHING;

-- Same procedure and same levels (plot, surface, profile, element) as the
-- rest of each list, read from the list itself.
INSERT INTO soil_data.observation_desc
       (procedure_desc_id, property_desc_id, category_desc_id, category_order,
        plot, surface, profile, element)
SELECT l.procedure_desc_id, l.property_desc_id, n.category_desc_id, 0,
       l.plot, l.surface, l.profile, l.element
  FROM (VALUES ('VegetationClassProperty', 'vegetationClassValueCode-N'),
               ('cropClassProperty',       'cropClassValueCode-N'))
       AS n (property_desc_id, category_desc_id)
  JOIN LATERAL (
        SELECT o.procedure_desc_id, o.property_desc_id,
               bool_or(o.plot) AS plot, bool_or(o.surface) AS surface,
               bool_or(o.profile) AS profile, bool_or(o.element) AS element
          FROM soil_data.observation_desc o
         WHERE o.property_desc_id = n.property_desc_id
         GROUP BY o.procedure_desc_id, o.property_desc_id
         ORDER BY count(*) DESC
         LIMIT 1) l ON TRUE
ON CONFLICT (property_desc_id, category_desc_id) DO NOTHING;
