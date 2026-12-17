CREATE TABLE reward_device_guard(device_hash CHAR(64) PRIMARY KEY,created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3));
CREATE TABLE reward_device_claim(device_hash CHAR(64) NOT NULL,day DATE NOT NULL,person_id BIGINT NOT NULL,site_id BIGINT NOT NULL,PRIMARY KEY(device_hash,day,person_id),INDEX(person_id));
CREATE TABLE reward_risk_flag(device_hash CHAR(64) NOT NULL,day DATE NOT NULL,site_id BIGINT NOT NULL,observed_accounts INT NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'open',created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),PRIMARY KEY(device_hash,day),INDEX(site_id,created_at));
