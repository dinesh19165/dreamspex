ALTER TABLE marketing_campaign_recipients
    MODIFY COLUMN status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ADD COLUMN submission_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ADD COLUMN delivery_status VARCHAR(16) NOT NULL DEFAULT 'UNKNOWN',
    ADD COLUMN provider_request_id VARCHAR(180) NULL,
    ADD COLUMN provider_http_status SMALLINT NULL,
    ADD COLUMN provider_response MEDIUMTEXT NULL,
    ADD COLUMN submitted_at DATETIME(6) NULL,
    ADD COLUMN delivered_at DATETIME(6) NULL,
    ADD KEY ix_marketing_recipient_provider_request (provider_request_id);

UPDATE marketing_campaign_recipients
SET status = 'QUEUED', submission_status = 'QUEUED'
WHERE status = 'PENDING';

UPDATE marketing_campaign_recipients
SET submission_status = 'FAILED'
WHERE status = 'FAILED';

UPDATE marketing_campaign_recipients
SET submission_status = 'SKIPPED'
WHERE status = 'SKIPPED';

UPDATE marketing_campaign_recipients
SET status = 'UNKNOWN', submission_status = 'UNKNOWN'
WHERE status IN ('SENT', 'DELIVERY_UNKNOWN');

UPDATE marketing_campaign_recipients
SET submission_status = 'QUEUED'
WHERE status = 'PROCESSING';

UPDATE marketing_campaigns c
SET c.status = 'SUBMISSION_UNKNOWN'
WHERE c.channel = 'PROMOTIONAL_SMS'
  AND c.status = 'COMPLETED'
  AND EXISTS (
      SELECT 1
      FROM marketing_campaign_recipients r
      WHERE r.campaign_id = c.id
        AND r.status = 'UNKNOWN'
        AND r.submission_status = 'UNKNOWN'
  );
