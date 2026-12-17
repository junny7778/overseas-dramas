CREATE TABLE studio_operation(id BIGINT PRIMARY KEY, admin_id BIGINT NOT NULL, site_id BIGINT NULL, drama_id BIGINT NOT NULL, kind VARCHAR(20) NOT NULL, dedupe_key CHAR(64) NOT NULL UNIQUE, input_hash CHAR(64) NOT NULL, payload JSON NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'pending', result JSON NULL, last_error TEXT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3), INDEX(drama_id,site_id,created_at));
CREATE TABLE identity_studio_receipt(command_id BIGINT PRIMARY KEY, input_hash CHAR(64) NOT NULL, result JSON NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3));
ALTER TABLE media_upload ADD COLUMN superseded_at DATETIME(3) NULL, ADD COLUMN client_key VARCHAR(100) NULL, ADD COLUMN expected_episode_version INT NOT NULL DEFAULT 0, ADD UNIQUE KEY admin_client_key(admin_id,client_key);

UPDATE media_upload u LEFT JOIN episode e ON e.drama_id=u.drama_id AND e.episode_no=u.episode_no SET u.expected_episode_version=COALESCE(e.version,0);

CREATE TABLE studio_cover(object_key VARCHAR(180) PRIMARY KEY, content_hash CHAR(64) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3));
