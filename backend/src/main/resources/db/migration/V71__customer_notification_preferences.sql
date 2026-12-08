ALTER TABLE customer_profiles
    ADD COLUMN essential_notifications_enabled BOOLEAN NULL,
    ADD COLUMN order_updates_enabled BOOLEAN NULL,
    ADD COLUMN payment_notifications_enabled BOOLEAN NULL,
    ADD COLUMN prescription_status_updates_enabled BOOLEAN NULL,
    ADD COLUMN security_alerts_enabled BOOLEAN NULL,
    ADD COLUMN service_notifications_enabled BOOLEAN NULL;
