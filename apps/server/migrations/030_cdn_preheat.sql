CREATE TABLE cdn_preheat (
 id BIGINT PRIMARY KEY,
 drama_id BIGINT NOT NULL,
 requested_by BIGINT NOT NULL,
 dedupe_key CHAR(64) NOT NULL UNIQUE,
 plan_hash CHAR(64) NOT NULL,
 urls JSON NOT NULL,
 receipts JSON NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'pending',
 last_error TEXT,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX(drama_id,created_at)
);
