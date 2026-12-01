-- Align campaign UUID columns with the VARCHAR mappings used by the JPA entities.

ALTER TABLE marketing_campaign_recipients
    DROP FOREIGN KEY fk_marketing_recipient_campaign;

ALTER TABLE marketing_campaigns
    MODIFY id VARCHAR(36) NOT NULL;

ALTER TABLE marketing_campaign_recipients
    MODIFY id VARCHAR(36) NOT NULL,
    MODIFY campaign_id VARCHAR(36) NOT NULL;

ALTER TABLE marketing_campaign_recipients
    ADD CONSTRAINT fk_marketing_recipient_campaign
        FOREIGN KEY (campaign_id) REFERENCES marketing_campaigns(id) ON DELETE CASCADE;
