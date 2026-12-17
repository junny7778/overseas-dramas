CREATE TABLE published_home_config LIKE home_config;
INSERT INTO published_home_config SELECT * FROM home_config;
CREATE TABLE published_channel LIKE channel;
INSERT INTO published_channel SELECT * FROM channel;
CREATE TABLE published_promo_link LIKE promo_link;
INSERT INTO published_promo_link SELECT * FROM promo_link;
CREATE TABLE published_site_drama LIKE site_drama;
INSERT INTO published_site_drama SELECT * FROM site_drama;
CREATE TABLE site_revision(id BIGINT PRIMARY KEY,site_id BIGINT NOT NULL,revision INT NOT NULL,snapshot JSON NOT NULL,created_by BIGINT,created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),UNIQUE(site_id,revision));
