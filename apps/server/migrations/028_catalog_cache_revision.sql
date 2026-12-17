CREATE TABLE catalog_cache_revision(id TINYINT PRIMARY KEY,revision BIGINT NOT NULL DEFAULT 1);
INSERT INTO catalog_cache_revision(id,revision) VALUES(1,1);
CREATE INDEX reward_device_claim_day ON reward_device_claim(day);
CREATE INDEX reward_risk_flag_day ON reward_risk_flag(day);
