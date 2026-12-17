CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_analytics_identity_merge AS SELECT source_id,target_id FROM person_merge WHERE status='completed' OR phase='identity_applied';
ALTER TABLE person_merge ADD INDEX idx_person_merge_target(target_id), ALGORITHM=INPLACE, LOCK=NONE;
