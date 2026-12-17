ALTER TABLE refund ADD COLUMN completed_at DATETIME(3) NULL;
UPDATE refund SET completed_at=created_at WHERE status='completed';
