CREATE TABLE promotion_creation_request (
 request_key CHAR(64) PRIMARY KEY,
 promo_link_id BIGINT NOT NULL UNIQUE,
 completed BOOLEAN NOT NULL DEFAULT FALSE,
 payload_hash CHAR(64) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
