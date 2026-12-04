UPDATE lens_options child
JOIN lens_options parent ON parent.id = child.parent_id
SET child.available = TRUE,
    child.updated_at = UTC_TIMESTAMP(6)
WHERE child.category = 'MODEL'
  AND child.code = CONCAT('DEFAULT_', parent.code)
  AND child.name = CONCAT('Standard ', parent.name)
  AND child.available = FALSE
  AND child.additional_cost = 0.00
  AND child.display_order = 10
  AND child.benefits = parent.benefits
  AND parent.category = 'TYPE'
  AND parent.available = TRUE;

INSERT INTO lens_options (
    id, code, name, category, benefits, additional_cost, preparation_days, available,
    display_order, parent_id, image_url, lens_category_id, created_at, updated_at
)
SELECT UUID(), seed.code, seed.name, 'MODEL', seed.benefits, 0.00, NULL, parent.available,
       seed.display_order, parent.id, NULL, NULL, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)
FROM lens_options parent
JOIN (
    SELECT 'SINGLE_VISION' AS parent_code, 'SINGLE_VISION_BLUE_CUT' AS code, 'Blue Cut' AS name,
           'Single vision lenses with blue light filtering.' AS benefits, 20 AS display_order
    UNION ALL
    SELECT 'SINGLE_VISION', 'SINGLE_VISION_ANTI_GLARE', 'Anti-Glare',
           'Single vision lenses with glare-reducing treatment.', 30
    UNION ALL
    SELECT 'BIFOCAL', 'BIFOCAL_FLAT_TOP', 'Flat Top Bifocal',
           'Bifocal lenses with a flat-top near-vision segment.', 20
    UNION ALL
    SELECT 'PROGRESSIVE', 'PROGRESSIVE_PREMIUM', 'Premium Progressive',
           'Progressive lenses with premium zone design.', 20
    UNION ALL
    SELECT 'ZERO_POWER_SINGLE_VISION', 'ZERO_POWER_SINGLE_VISION_STANDARD', 'Standard',
           'Standard clear non-prescription lenses.', 10
    UNION ALL
    SELECT 'ZERO_POWER_BLUE_LIGHT', 'ZERO_POWER_BLUE_LIGHT_STANDARD', 'Standard',
           'Standard non-prescription blue light lenses.', 10
    UNION ALL
    SELECT 'ZERO_POWER_UV_PROTECTION', 'ZERO_POWER_UV_PROTECTION_STANDARD', 'Standard',
           'Standard non-prescription UV protection lenses.', 10
) seed ON seed.parent_code = parent.code
WHERE parent.category = 'TYPE'
  AND NOT EXISTS (
      SELECT 1
      FROM lens_options existing
      WHERE existing.code = seed.code
         OR (
             existing.category = 'MODEL'
             AND existing.parent_id = parent.id
             AND LOWER(existing.name) = LOWER(seed.name)
         )
  );
