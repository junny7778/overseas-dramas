ALTER TABLE history_deletion ADD COLUMN epoch BIGINT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE watch_progress ADD COLUMN history_epoch BIGINT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE episode_watch_progress ADD COLUMN history_epoch BIGINT UNSIGNED NOT NULL DEFAULT 0;
UPDATE history_deletion SET epoch=1 WHERE deleted_at>'1970-01-01 00:00:00';
UPDATE watch_progress AS w JOIN history_deletion AS h ON h.person_id=w.person_id AND h.drama_id=w.drama_id SET w.history_epoch=h.epoch;
UPDATE episode_watch_progress AS w JOIN history_deletion AS h ON h.person_id=w.person_id AND h.drama_id=w.drama_id SET w.history_epoch=h.epoch;
