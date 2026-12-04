UPDATE lens_options
SET additional_cost = 0.00,
    available = TRUE
WHERE category = 'TYPE'
  AND lens_category_id = 'PRESCRIPTION_GLASSES'
  AND code IN ('SINGLE_VISION', 'BIFOCAL', 'PROGRESSIVE')
  AND available = FALSE
  AND additional_cost IS NULL;

INSERT INTO lens_options (
    id, code, name, category, benefits, additional_cost, preparation_days, available,
    display_order, parent_id, image_url, lens_category_id, created_at, updated_at
)
SELECT UUID(), seed.code, seed.name, 'TYPE', seed.benefits, 0.00, NULL, TRUE,
       seed.display_order, NULL, NULL, lens_category.id, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)
FROM lens_categories lens_category
JOIN (
    SELECT 'PRESCRIPTION_GLASSES' AS category_id, 'SINGLE_VISION' AS code, 'Single Vision' AS name,
           'One prescription power throughout each lens.' AS benefits, 10 AS display_order
    UNION ALL
    SELECT 'PRESCRIPTION_GLASSES', 'BIFOCAL', 'Bifocal',
           'Two distinct vision zones.', 20
    UNION ALL
    SELECT 'PRESCRIPTION_GLASSES', 'PROGRESSIVE', 'Progressive',
           'Multiple vision zones with a gradual transition.', 30
    UNION ALL
    SELECT 'ZERO_POWER_GLASSES', 'ZERO_POWER_SINGLE_VISION', 'Zero Power Single Vision',
           'Clear non-prescription lenses for everyday wear.', 10
    UNION ALL
    SELECT 'ZERO_POWER_GLASSES', 'ZERO_POWER_BLUE_LIGHT', 'Zero Power Blue Light',
           'Non-prescription lenses with blue light protection.', 20
    UNION ALL
    SELECT 'ZERO_POWER_GLASSES', 'ZERO_POWER_UV_PROTECTION', 'Zero Power UV Protection',
           'Non-prescription lenses with UV protection.', 30
) seed ON seed.category_id = lens_category.id
WHERE NOT EXISTS (
    SELECT 1
    FROM lens_options existing
    WHERE existing.code = seed.code
       OR (
           existing.category = 'TYPE'
           AND existing.lens_category_id = lens_category.id
           AND LOWER(existing.name) = LOWER(seed.name)
       )
);
