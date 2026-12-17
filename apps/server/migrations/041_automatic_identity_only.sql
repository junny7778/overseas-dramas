ALTER TABLE phone_binding DROP INDEX agent_phone, ADD INDEX agent_phone(agent_id,phone_hash);
ALTER TABLE phone_alias DROP PRIMARY KEY, ADD PRIMARY KEY(agent_id,phone_hash,person_id);
UPDATE person_merge SET status='rejected',reason=CONCAT(COALESCE(reason,''),' [automatic association only: retained independently]') WHERE status='pending' AND phase='pending';
UPDATE approval SET status='rejected',execution_status='not_required',decision_reason='人工身份合并已取消，账号保持独立',decided_at=UTC_TIMESTAMP(3) WHERE kind='merge' AND status='pending';
UPDATE job j JOIN person_merge m ON m.id=JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.mergeId')) SET j.status='completed',j.last_error='Unapproved manual identity merge retired',j.locked_by=NULL,j.locked_until=NULL WHERE j.type='identity.merge' AND j.status='pending' AND m.status='rejected' AND m.phase='pending';
UPDATE job j JOIN approval a ON a.id=JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.approvalId')) SET j.status='completed',j.last_error='Unapproved manual identity merge retired',j.locked_by=NULL,j.locked_until=NULL WHERE j.type='domain.management' AND j.status='pending' AND a.kind='merge' AND a.status='rejected' AND a.execution_status='not_required';
