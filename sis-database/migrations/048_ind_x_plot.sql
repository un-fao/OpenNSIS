-- 048_ind_x_plot.sql
-- Authors of a profile description: who described and sampled the plot.
-- One row per person and plot. The person is a row of soil_data.individual
-- and must also be listed under the plot's project in
-- soil_data.proj_x_org_x_ind, which gives the affiliation and puts the
-- surveyors in the project's credits. That rule is checked by the API on
-- save, not here: proj_x_org_x_ind has a seven-column key, so a foreign key
-- to it is not possible.
--
-- A person who is still the author of a plot cannot be deleted from
-- soil_data.individual (ON DELETE RESTRICT): removing them silently would
-- drop them from the credits.

CREATE TABLE IF NOT EXISTS soil_data.ind_x_plot (
    individual_id text    NOT NULL
        REFERENCES soil_data.individual(individual_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    plot_id       integer NOT NULL
        REFERENCES soil_data.plot(plot_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    PRIMARY KEY (individual_id, plot_id)
);

CREATE INDEX IF NOT EXISTS ind_x_plot_plot_id_idx
    ON soil_data.ind_x_plot (plot_id);

COMMENT ON TABLE soil_data.ind_x_plot IS
    'Authors of a plot: the people who described and sampled it. Each must also be listed under the plot''s project in proj_x_org_x_ind (checked by the API).';
COMMENT ON COLUMN soil_data.ind_x_plot.individual_id IS
    'The author, a row of soil_data.individual.';
COMMENT ON COLUMN soil_data.ind_x_plot.plot_id IS
    'The plot the person described.';
