CREATE TABLE drama_report(id BIGINT PRIMARY KEY,site_id BIGINT NOT NULL,drama_id BIGINT NOT NULL,day DATE NOT NULL,metrics JSON NOT NULL,created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),UNIQUE(site_id,drama_id,day));
CREATE TABLE analytics_person_guard(person_id BIGINT PRIMARY KEY,erased BOOLEAN NOT NULL DEFAULT FALSE,updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3));
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_analytics_commerce_order AS SELECT id,order_no,site_id,agent_id,person_id,amount_fen,status,paid_at,credited_at,product_snapshot,attribution_snapshot,context FROM commerce_order;
CREATE OR REPLACE SQL SECURITY DEFINER VIEW v_analytics_drama AS SELECT id,title,published_at,status,license_until,filing_no FROM drama;
