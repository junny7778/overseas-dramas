ALTER TABLE episode ALTER COLUMN status SET DEFAULT 'draft',
 ADD COLUMN pending_media_asset_id BIGINT NULL,
 ADD COLUMN scheduled_publish_at DATETIME(3) NULL,
 ADD COLUMN scheduled_media_asset_id BIGINT NULL,
 ADD INDEX episode_publication_due(scheduled_publish_at,id);
INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status)
 SELECT de.episode_id,sd.drama_id,de.episode_no,de.media_asset_id,de.duration_sec,'draft'
 FROM studio_draft_episode de JOIN studio_drama_draft sd ON sd.id=de.draft_id
 LEFT JOIN episode e ON e.drama_id=sd.drama_id AND e.episode_no=de.episode_no WHERE e.id IS NULL;
UPDATE episode e JOIN studio_drama_draft sd ON sd.drama_id=e.drama_id
 JOIN studio_draft_episode de ON de.draft_id=sd.id AND de.episode_no=e.episode_no
 SET e.pending_media_asset_id=de.media_asset_id,e.version=e.version+1
 WHERE de.media_asset_id<>e.media_asset_id;
UPDATE media_upload SET status='superseded',superseded_at=UTC_TIMESTAMP(3),last_error='剧集管理已独立，请重新选择未完成的视频'
 WHERE draft_id IS NOT NULL AND status IN ('pending','processing','failed');
DELETE FROM studio_draft_episode;
