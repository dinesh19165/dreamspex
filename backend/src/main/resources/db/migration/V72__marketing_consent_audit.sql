ALTER TABLE customer_profiles
    ADD COLUMN marketing_consent_at DATETIME(6) NULL,
    ADD COLUMN marketing_consent_source VARCHAR(80) NULL,
    ADD COLUMN promotional_sms_consent_source VARCHAR(80) NULL;
