CREATE TABLE history_deletion(person_id BIGINT NOT NULL,drama_id BIGINT NOT NULL,deleted_at DATETIME(3) NOT NULL,PRIMARY KEY(person_id,drama_id));
