ALTER TABLE commerce_order ADD INDEX quality_person_site_credit(person_id,site_id,credited_at),ADD INDEX quality_credit(credited_at,site_id),ALGORITHM=INPLACE,LOCK=NONE;
ALTER TABLE refund ADD INDEX quality_completed(status,completed_at,order_id),ALGORITHM=INPLACE,LOCK=NONE;
