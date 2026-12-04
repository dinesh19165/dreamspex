ALTER TABLE lens_options
    ADD COLUMN parent_id VARCHAR(255) NULL,
    ADD COLUMN image_url VARCHAR(1000) NULL,
    ADD CONSTRAINT fk_lens_options_parent
        FOREIGN KEY (parent_id) REFERENCES lens_options(id) ON DELETE CASCADE,
    ADD KEY ix_lens_options_parent_available (parent_id, available, display_order);

INSERT INTO lens_options (
    id, code, name, category, benefits, additional_cost, preparation_days, available,
    display_order, created_at, updated_at, parent_id, image_url
)
SELECT UUID(), CONCAT('DEFAULT_', parent.code), CONCAT('Standard ', parent.name), 'MODEL',
       parent.benefits, COALESCE(parent.additional_cost, 0), parent.preparation_days,
       parent.available, 10, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), parent.id, NULL
FROM lens_options parent
WHERE parent.category = 'TYPE'
  AND NOT EXISTS (
      SELECT 1 FROM lens_options existing
      WHERE existing.code = CONCAT('DEFAULT_', parent.code)
  );

UPDATE lens_options parent
JOIN lens_options model ON model.parent_id = parent.id
    AND model.code = CONCAT('DEFAULT_', parent.code)
SET parent.additional_cost = 0
WHERE parent.category = 'TYPE';

UPDATE cart_items item
JOIN lens_options parent ON parent.category = 'TYPE'
    AND FIND_IN_SET(parent.code, item.selected_lens_codes) > 0
JOIN lens_options model ON model.parent_id = parent.id
    AND model.code = CONCAT('DEFAULT_', parent.code)
SET item.selected_lens_codes = CONCAT_WS(',', NULLIF(item.selected_lens_codes, ''), model.code)
WHERE item.selected_lens_codes IS NOT NULL
  AND FIND_IN_SET(model.code, item.selected_lens_codes) = 0;

UPDATE order_items item
JOIN lens_options parent ON parent.category = 'TYPE'
    AND FIND_IN_SET(parent.code, item.selected_lens_codes) > 0
JOIN lens_options model ON model.parent_id = parent.id
    AND model.code = CONCAT('DEFAULT_', parent.code)
SET item.selected_lens_codes = CONCAT_WS(',', NULLIF(item.selected_lens_codes, ''), model.code)
WHERE item.selected_lens_codes IS NOT NULL
  AND FIND_IN_SET(model.code, item.selected_lens_codes) = 0;

UPDATE prescriptions prescription
JOIN lens_options parent ON parent.category = 'TYPE'
    AND FIND_IN_SET(parent.code, prescription.selected_lens_codes) > 0
JOIN lens_options model ON model.parent_id = parent.id
    AND model.code = CONCAT('DEFAULT_', parent.code)
SET prescription.selected_lens_codes = CONCAT_WS(',', NULLIF(prescription.selected_lens_codes, ''), model.code)
WHERE prescription.selected_lens_codes IS NOT NULL
  AND FIND_IN_SET(model.code, prescription.selected_lens_codes) = 0;
