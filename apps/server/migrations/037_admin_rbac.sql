ALTER TABLE admin_user ADD COLUMN rbac_migrated BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN auth_version INT NOT NULL DEFAULT 1, ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE admin_role(id BIGINT PRIMARY KEY,name VARCHAR(100) NOT NULL UNIQUE,status VARCHAR(20) NOT NULL DEFAULT 'active',protected BOOLEAN NOT NULL DEFAULT FALSE,version INT NOT NULL DEFAULT 1,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3));
CREATE TABLE admin_permission(permission_key VARCHAR(100) PRIMARY KEY,label VARCHAR(190) NOT NULL,scopes JSON NOT NULL);
CREATE TABLE admin_role_permission(role_id BIGINT NOT NULL,permission_key VARCHAR(100) NOT NULL,PRIMARY KEY(role_id,permission_key),FOREIGN KEY(role_id) REFERENCES admin_role(id),FOREIGN KEY(permission_key) REFERENCES admin_permission(permission_key));
CREATE TABLE admin_role_binding(id BIGINT PRIMARY KEY,admin_id BIGINT NOT NULL,role_id BIGINT NOT NULL,scope VARCHAR(20) NOT NULL,FOREIGN KEY(admin_id) REFERENCES admin_user(id),FOREIGN KEY(role_id) REFERENCES admin_role(id),UNIQUE KEY binding_unique(admin_id,role_id,scope));
CREATE TABLE admin_role_binding_site(binding_id BIGINT NOT NULL,site_id BIGINT NOT NULL,PRIMARY KEY(binding_id,site_id),FOREIGN KEY(binding_id) REFERENCES admin_role_binding(id) ON DELETE CASCADE);
CREATE TABLE admin_authorization_guard(id INT PRIMARY KEY,version INT NOT NULL DEFAULT 1);
INSERT INTO admin_authorization_guard(id) VALUES(1);
