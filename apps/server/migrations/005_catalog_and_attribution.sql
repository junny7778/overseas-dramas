ALTER TABLE drama MODIFY license_until DATETIME(3) NULL,MODIFY filing_no VARCHAR(100) NOT NULL DEFAULT '';
ALTER TABLE site_drama ALTER COLUMN status SET DEFAULT 'inactive';
ALTER TABLE published_site_drama ALTER COLUMN status SET DEFAULT 'inactive';
ALTER TABLE home_config ADD COLUMN rank_action VARCHAR(20) NOT NULL DEFAULT 'pin';
ALTER TABLE published_home_config ADD COLUMN rank_action VARCHAR(20) NOT NULL DEFAULT 'pin';
ALTER TABLE attribution ADD COLUMN current_promo_link_id BIGINT NULL,ADD COLUMN current_channel_id BIGINT NULL,ADD COLUMN current_at DATETIME(3) NULL;
UPDATE attribution SET current_promo_link_id=promo_link_id,current_channel_id=channel_id,current_at=created_at;
ALTER TABLE commerce_order ADD COLUMN attribution_snapshot JSON NULL;
