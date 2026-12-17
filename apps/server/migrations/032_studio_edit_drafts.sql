CREATE TABLE studio_drama_draft (
 drama_id BIGINT PRIMARY KEY,
 id BIGINT NOT NULL UNIQUE,
 base_drama_version INT NOT NULL,
 version INT NOT NULL DEFAULT 1,
 fields JSON NOT NULL,
 created_by BIGINT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);
CREATE TABLE studio_draft_episode (
 draft_id BIGINT NOT NULL,
 episode_no INT NOT NULL,
 episode_id BIGINT NOT NULL,
 media_asset_id BIGINT NOT NULL,
 duration_sec INT NOT NULL,
 status VARCHAR(20) NOT NULL,
 version INT NOT NULL,
 base_episode_version INT NOT NULL,
 PRIMARY KEY(draft_id,episode_no),
 UNIQUE(draft_id,episode_id)
);
ALTER TABLE media_upload ADD COLUMN draft_id BIGINT NULL, ADD INDEX draft_upload(draft_id,status);
CREATE INDEX studio_list_order ON drama(updated_at,id);
