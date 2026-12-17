ALTER TABLE site_logo ADD unused_since DATETIME(3) NULL DEFAULT CURRENT_TIMESTAMP(3), ADD deleting_at DATETIME(3) NULL, ADD INDEX promotion_media_cleanup(deleting_at,unused_since);
UPDATE site_logo SET unused_since=UTC_TIMESTAMP(3) WHERE object_key LIKE 'promotion-%';
