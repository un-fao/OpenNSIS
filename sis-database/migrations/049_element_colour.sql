-- 049_element_colour.sql
-- Colour of the soil matrix of a horizon, as Munsell notation.
-- FAO Guidelines for Soil Description 2006, chapter 4, "Soil colour
-- (matrix)": the colour is recorded in the moist condition, or in both the
-- dry and the moist condition, with the notations for hue, value and chroma
-- of the Munsell Soil Color Charts. The Guidelines print no list of colours,
-- so this is not a code list: the three parts are stored as they are read
-- from the chart. "10YR 5/3" is hue 10YR, value 5, chroma 3.
--
-- One colour per horizon and condition.
--
-- hue     the number and letters of the chart page. Whole and half steps are
--         accepted, which covers the standard pages (2.5, 5, 7.5, 10) and the
--         intermediate hues the Guidelines name (3.5, 4, 6, 6.5, 8.5, 9 YR).
--         N is a neutral colour (no hue); its chroma is stored as 0.
-- value   lightness. Intermediate values such as 3.5 can be recorded.
-- chroma  strength of the colour.
--
-- The colour of mottles is not here: the 2006 Guidelines ask for general
-- terms only.

CREATE TABLE IF NOT EXISTS soil_data.element_colour (
    element_id integer      NOT NULL
        REFERENCES soil_data.element(element_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    condition  text         NOT NULL
        CONSTRAINT element_colour_condition_check
        CHECK (condition IN ('dry', 'moist')),
    hue        text         NOT NULL
        CONSTRAINT element_colour_hue_check
        CHECK (hue ~ '^(N|([1-9](\.5)?|10)(R|YR|Y|GY|G|BG|B|PB|P|RP))$'),
    value      numeric(3,1) NOT NULL
        CONSTRAINT element_colour_value_check
        CHECK (value BETWEEN 0 AND 10),
    chroma     numeric(3,1) NOT NULL
        CONSTRAINT element_colour_chroma_check
        CHECK (chroma BETWEEN 0 AND 8),
    CONSTRAINT element_colour_neutral_check
        CHECK (hue <> 'N' OR chroma = 0),
    PRIMARY KEY (element_id, condition)
);

COMMENT ON TABLE soil_data.element_colour IS
    'Colour of the soil matrix of a horizon in Munsell notation (FAO Guidelines for Soil Description 2006), one per horizon and condition.';
COMMENT ON COLUMN soil_data.element_colour.element_id IS
    'The horizon or layer.';
COMMENT ON COLUMN soil_data.element_colour.condition IS
    'Moisture condition in which the colour was read: dry or moist.';
COMMENT ON COLUMN soil_data.element_colour.hue IS
    'Munsell hue, for example 10YR or 7.5YR; N for a neutral colour.';
COMMENT ON COLUMN soil_data.element_colour.value IS
    'Munsell value (lightness).';
COMMENT ON COLUMN soil_data.element_colour.chroma IS
    'Munsell chroma (strength of the colour); 0 for a neutral colour.';
