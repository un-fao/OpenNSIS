-- 041_vw_observation_num.sql
-- A readable list of the numeric observations: soil_data.observation_num
-- (one row per soil property + analytical method, with its unit and bounds)
-- carries only codes; this view adds the name of the property and the name
-- of the method next to their codes, for browsing in a database client and
-- for exports. Read only: edit the tables, not the view.
-- Idempotent.

CREATE OR REPLACE VIEW soil_data.vw_observation_num AS
SELECT o.observation_num_id,
       o.property_num_id,
       p.property_name,
       o.procedure_num_id,
       pr.procedure_name,
       o.unit_of_measure_id,
       o.value_min,
       o.value_max,
       o.typical_min,
       o.typical_max,
       o.uncertainty,
       o.uncertainty_is_relative,
       o.coverage_factor,
       o.limit_of_detection,
       o.limit_of_quantification
  FROM soil_data.observation_num o
  LEFT JOIN soil_data.property_num  p  ON p.property_num_id   = o.property_num_id
  LEFT JOIN soil_data.procedure_num pr ON pr.procedure_num_id = o.procedure_num_id
 ORDER BY p.property_name, pr.procedure_name, o.observation_num_id;

COMMENT ON VIEW soil_data.vw_observation_num IS
    'soil_data.observation_num with the names of the soil property and of the analytical method next to their codes. Read only.';

GRANT SELECT ON TABLE soil_data.vw_observation_num TO sis_r;
