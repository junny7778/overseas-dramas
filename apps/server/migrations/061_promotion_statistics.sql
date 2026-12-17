CREATE TABLE promotion_arrival (
 event_id CHAR(64) PRIMARY KEY,
 promo_link_id BIGINT NOT NULL,
 person_id BIGINT NOT NULL,
 arrived_at DATETIME(3) NOT NULL,
 INDEX promotion_arrival_time(promo_link_id,arrived_at,person_id),
 INDEX promotion_arrival_person(person_id)
);
INSERT INTO promotion_arrival(event_id,promo_link_id,person_id,arrived_at)
 SELECT v.token_hash,v.promo_link_id,v.person_id,v.entered_at FROM site_visit v JOIN promo_link p ON p.id=v.promo_link_id AND p.type='miniapp';
CREATE TABLE promotion_statistics_epoch (id TINYINT PRIMARY KEY,started_at DATETIME(3) NOT NULL);
INSERT INTO promotion_statistics_epoch VALUES(1,UTC_TIMESTAMP(3));
ALTER TABLE promotion_visit ADD INDEX promotion_click_time(promo_link_id,clicked_at), ADD INDEX promotion_arrived_time(promo_link_id,arrived_at), ADD INDEX promotion_person(person_id);
