ALTER TABLE site_user MODIFY openid VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, MODIFY unionid VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin, DROP INDEX open_platform_id, ADD INDEX union_site(unionid,site_id), DROP COLUMN open_platform_id;
ALTER TABLE site DROP COLUMN open_platform_id;
