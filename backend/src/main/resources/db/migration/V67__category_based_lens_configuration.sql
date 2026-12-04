CREATE TABLE lens_categories (
    id VARCHAR(255) NOT NULL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(1000) NOT NULL,
    image_url VARCHAR(1000) NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INT NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_lens_categories_name (name),
    KEY ix_lens_categories_active_order (active, display_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO lens_categories (
    id, name, description, active, requires_prescription, display_order, created_at, updated_at
) VALUES
    ('PRESCRIPTION_GLASSES', 'Prescription Glasses', 'Lenses made to match a customer prescription.', TRUE, TRUE, 10, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('ZERO_POWER_GLASSES', 'Zero Power Glasses', 'Non-prescription lenses for customers who do not need corrective power.', TRUE, FALSE, 20, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));

ALTER TABLE lens_options
    ADD COLUMN lens_category_id VARCHAR(255) NULL,
    ADD KEY ix_lens_options_lens_category (lens_category_id, category, available, display_order),
    ADD CONSTRAINT fk_lens_options_lens_category
        FOREIGN KEY (lens_category_id) REFERENCES lens_categories(id) ON DELETE RESTRICT;

UPDATE lens_options option_item
JOIN lens_categories lens_category ON lens_category.id = 'PRESCRIPTION_GLASSES'
SET option_item.lens_category_id = lens_category.id
WHERE option_item.category = 'TYPE';

ALTER TABLE prescriptions
    ADD COLUMN lens_category_id VARCHAR(255) NULL,
    ADD KEY ix_prescriptions_lens_category (lens_category_id),
    ADD CONSTRAINT fk_prescriptions_lens_category
        FOREIGN KEY (lens_category_id) REFERENCES lens_categories(id) ON DELETE RESTRICT;

UPDATE prescriptions SET lens_category_id = 'PRESCRIPTION_GLASSES';

INSERT INTO lens_options (
    id, code, name, category, benefits, additional_cost, preparation_days, available,
    display_order, parent_id, image_url, lens_category_id, created_at, updated_at
) VALUES (
    UUID(), 'ZERO_POWER_SINGLE_VISION', 'Zero Power Single Vision', 'TYPE',
    'Clear non-prescription lenses for everyday wear.', 0.00, NULL, TRUE,
    10, NULL, NULL, 'ZERO_POWER_GLASSES', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)
);

CREATE TABLE lens_option_applicabilities (
    id VARCHAR(255) NOT NULL PRIMARY KEY,
    lens_option_id VARCHAR(255) NOT NULL,
    lens_category_id VARCHAR(255) NOT NULL,
    lens_type_id VARCHAR(255) NULL,
    created_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_lens_applicability (lens_option_id, lens_category_id, lens_type_id),
    KEY ix_lens_applicability_category_type (lens_category_id, lens_type_id),
    CONSTRAINT fk_lens_applicability_option FOREIGN KEY (lens_option_id) REFERENCES lens_options(id) ON DELETE CASCADE,
    CONSTRAINT fk_lens_applicability_category FOREIGN KEY (lens_category_id) REFERENCES lens_categories(id) ON DELETE CASCADE,
    CONSTRAINT fk_lens_applicability_type FOREIGN KEY (lens_type_id) REFERENCES lens_options(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO lens_option_applicabilities (id, lens_option_id, lens_category_id, lens_type_id, created_at)
SELECT UUID(), option_item.id, 'PRESCRIPTION_GLASSES', NULL, UTC_TIMESTAMP(6)
FROM lens_options option_item
WHERE option_item.category IN ('COATING', 'MATERIAL');
