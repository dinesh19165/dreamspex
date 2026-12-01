ALTER TABLE customer_profiles
    ADD COLUMN promotional_sms_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN promotional_sms_consent_at DATETIME(6) NULL;

CREATE TABLE marketing_campaigns (
    id CHAR(36) NOT NULL PRIMARY KEY,
    title VARCHAR(180) NOT NULL,
    content VARCHAR(4000) NOT NULL,
    channel VARCHAR(24) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    audience_size INT UNSIGNED NOT NULL DEFAULT 0,
    created_by VARCHAR(255) NOT NULL,
    idempotency_key VARCHAR(64) NOT NULL,
    offer_code VARCHAR(64) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_marketing_campaign_idempotency (idempotency_key),
    KEY ix_marketing_campaign_channel_created (channel, created_at),
    CONSTRAINT fk_marketing_campaign_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE marketing_campaign_recipients (
    id CHAR(36) NOT NULL PRIMARY KEY,
    campaign_id CHAR(36) NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    phone_number VARCHAR(20) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    provider_message_id VARCHAR(180) NULL,
    failure_reason VARCHAR(500) NULL,
    attempts INT NOT NULL DEFAULT 0,
    next_attempt_at DATETIME(6) NOT NULL,
    sent_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_marketing_campaign_recipient (campaign_id, user_id),
    KEY ix_marketing_recipient_delivery (status, next_attempt_at),
    KEY ix_marketing_recipient_campaign_status (campaign_id, status),
    KEY ix_marketing_recipient_user_sent (user_id, sent_at),
    CONSTRAINT fk_marketing_recipient_campaign FOREIGN KEY (campaign_id) REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
    CONSTRAINT fk_marketing_recipient_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
