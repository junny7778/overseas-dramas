ALTER TABLE person MODIFY public_id BIGINT NOT NULL;
CREATE TABLE identity_sequence(name VARCHAR(50) PRIMARY KEY,next_value BIGINT NOT NULL);
INSERT INTO identity_sequence(name,next_value) SELECT 'public_id',GREATEST(COALESCE(MAX(public_id),100000000),100000000) FROM person WHERE public_id<=9007199254740991;
UPDATE person AS target JOIN (SELECT id,ROW_NUMBER() OVER(ORDER BY id) ordinal FROM person WHERE public_id>9007199254740991) AS pending ON pending.id=target.id CROSS JOIN identity_sequence AS sequence SET target.public_id=sequence.next_value+pending.ordinal WHERE sequence.name='public_id';
UPDATE identity_sequence SET next_value=(SELECT COALESCE(MAX(public_id),100000000) FROM person) WHERE name='public_id';
