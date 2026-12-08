ALTER TABLE users
    ADD COLUMN google_oauth_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN google_profile_picture_url VARCHAR(2048) NULL;
