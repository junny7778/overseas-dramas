ALTER TABLE ticket ADD COLUMN source_key VARCHAR(190) NULL UNIQUE;
ALTER TABLE home_config MODIFY drama_id BIGINT NULL;
ALTER TABLE published_home_config MODIFY drama_id BIGINT NULL;
