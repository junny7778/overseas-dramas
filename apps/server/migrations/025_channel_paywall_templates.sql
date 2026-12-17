ALTER TABLE channel ADD COLUMN product_ids JSON NULL,ADD COLUMN paywall_title VARCHAR(120) NULL;
ALTER TABLE published_channel ADD COLUMN product_ids JSON NULL,ADD COLUMN paywall_title VARCHAR(120) NULL;
