ALTER TABLE pay_merchant MODIFY agent_id BIGINT NULL, ADD merchant_no VARCHAR(120) NOT NULL DEFAULT '', ADD daily_limit_fen BIGINT NULL, ADD remark VARCHAR(1000) NOT NULL DEFAULT '';
CREATE TABLE merchant_rotation(channel VARCHAR(30) PRIMARY KEY,last_merchant_id BIGINT NULL);
CREATE TABLE merchant_allocation(order_id BIGINT PRIMARY KEY,merchant_id BIGINT NOT NULL,day DATE NOT NULL,amount_fen BIGINT NOT NULL,decision JSON NOT NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),INDEX(merchant_id,day));
ALTER TABLE commerce_order ADD INDEX merchant_created(merchant_id,created_at);
ALTER TABLE pay_merchant ALTER config SET DEFAULT (JSON_OBJECT());
CREATE UNIQUE INDEX merchant_provider_number ON pay_merchant(provider,(NULLIF(merchant_no,'')));
