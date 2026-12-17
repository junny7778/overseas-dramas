ALTER TABLE person_merge ADD COLUMN phase VARCHAR(40) NOT NULL DEFAULT 'pending';
CREATE TABLE asset_merge_receipt(merge_id BIGINT PRIMARY KEY,source_id BIGINT NOT NULL,target_id BIGINT NOT NULL,status VARCHAR(30) NOT NULL DEFAULT 'frozen',transferred_at DATETIME(3),released_at DATETIME(3));
CREATE TABLE engagement_merge_receipt(merge_id BIGINT PRIMARY KEY,source_id BIGINT NOT NULL,target_id BIGINT NOT NULL,completed_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3));
