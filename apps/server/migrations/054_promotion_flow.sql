ALTER TABLE promo_link MODIFY drama_id BIGINT NULL, MODIFY episode_id BIGINT NULL,
 ADD name VARCHAR(100) NOT NULL DEFAULT '', ADD type VARCHAR(20) NOT NULL DEFAULT 'miniapp',
 ADD public_code VARCHAR(64) NULL UNIQUE, ADD current_face CHAR(1) NOT NULL DEFAULT 'A', ADD h5_config JSON NULL;
ALTER TABLE published_promo_link MODIFY drama_id BIGINT NULL, MODIFY episode_id BIGINT NULL,
 ADD name VARCHAR(100) NOT NULL DEFAULT '', ADD type VARCHAR(20) NOT NULL DEFAULT 'miniapp',
 ADD public_code VARCHAR(64) NULL UNIQUE, ADD current_face CHAR(1) NOT NULL DEFAULT 'A', ADD h5_config JSON NULL;
UPDATE promo_link SET public_code=LOWER(HEX(RANDOM_BYTES(16)));
UPDATE published_promo_link p JOIN promo_link d ON d.id=p.id SET p.public_code=d.public_code;
CREATE TABLE promotion_material(promo_link_id BIGINT PRIMARY KEY,parameters_hash CHAR(64) NOT NULL,url_link VARCHAR(2048) NULL,expires_at DATETIME(3) NULL,error VARCHAR(500) NULL);
CREATE TABLE promotion_visit(id CHAR(64) PRIMARY KEY,site_id BIGINT NOT NULL,promo_link_id BIGINT NOT NULL,face CHAR(1) NOT NULL,revision INT NOT NULL,click_id VARCHAR(512) NULL,context_hash CHAR(64) NULL UNIQUE,person_id BIGINT NULL,clicked_at DATETIME(3) NULL,arrived_at DATETIME(3) NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),expires_at DATETIME(3) NOT NULL,INDEX promotion_stats(promo_link_id,created_at));
