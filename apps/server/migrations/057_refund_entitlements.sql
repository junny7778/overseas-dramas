CREATE TABLE refund_entitlement_adjustment (id VARCHAR(64) PRIMARY KEY,order_id VARCHAR(64) NOT NULL,coin_amount BIGINT NOT NULL,member_millis BIGINT NOT NULL,period_snapshot JSON NOT NULL,restored TINYINT NOT NULL DEFAULT 0);
CREATE TABLE refund_coin_deduction (refund_id VARCHAR(64) NOT NULL,lot_id VARCHAR(64) NOT NULL,amount BIGINT NOT NULL,PRIMARY KEY(refund_id,lot_id));
