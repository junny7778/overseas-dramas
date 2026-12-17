ALTER TABLE approval ADD COLUMN request_key CHAR(36) NULL, ADD UNIQUE KEY approval_request_key(requester_id,request_key);
CREATE TABLE asset_compensation (
 id BIGINT PRIMARY KEY,
 approval_id BIGINT NOT NULL UNIQUE,
 person_id BIGINT NOT NULL,
 site_id BIGINT NOT NULL,
 agent_id BIGINT NOT NULL,
 kind VARCHAR(30) NOT NULL,
 quantity INT NOT NULL,
 reason TEXT NOT NULL,
 requester_id BIGINT NOT NULL,
 decider_id BIGINT NOT NULL,
 before_balance INT NULL,
 after_balance INT NULL,
 before_member_until DATETIME(3) NULL,
 after_member_until DATETIME(3) NULL,
 starts_at DATETIME(3) NULL,
 ends_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX compensation_person(person_id,created_at),
 INDEX compensation_members(person_id,kind,starts_at),
 CHECK(quantity>0),
 CHECK(kind IN ('coin_grant','member_grant'))
);
DELETE FROM admin_role_permission WHERE permission_key IN ('identity.merge.read','identity.merge.request','approval.merge.decide');
DELETE FROM admin_permission WHERE permission_key IN ('identity.merge.read','identity.merge.request','approval.merge.decide');
UPDATE approval SET status='rejected',decision_reason='人工身份合并入口已移除，请通过手机号绑定自动归并',decided_at=UTC_TIMESTAMP(3),execution_status='not_required' WHERE kind='merge' AND status='pending';
UPDATE approval SET execution_status='blocked',execution_error='人工身份合并执行入口已移除' WHERE kind='merge' AND status='approved' AND execution_status<>'completed';
UPDATE approval SET execution_status='blocked',execution_error='正数调账已停用，请使用K币补偿申请' WHERE kind='adjust' AND status='approved' AND execution_status<>'completed' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(payload,'$.delta')) AS SIGNED)>0;
INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES
 ('person.coin-grant.request','用户 · K币补偿申请',JSON_ARRAY('all_sites','sites')),
 ('person.member-grant.request','用户 · 会员补偿申请',JSON_ARRAY('all_sites','sites')),
 ('approval.coin_grant.decide','审批 · K币补偿审批',JSON_ARRAY('all_sites','sites')),
 ('approval.member_grant.decide','审批 · 会员补偿审批',JSON_ARRAY('all_sites','sites'));
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'person.coin-grant.request' FROM admin_role_permission WHERE permission_key='person.adjust.request';
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'person.member-grant.request' FROM admin_role_permission WHERE permission_key='person.adjust.request';
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'approval.coin_grant.decide' FROM admin_role_permission WHERE permission_key='approval.adjust.decide';
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'approval.member_grant.decide' FROM admin_role_permission WHERE permission_key='approval.adjust.decide';
UPDATE admin_role SET version=version+1 WHERE id IN (SELECT role_id FROM admin_role_permission WHERE permission_key IN ('person.coin-grant.request','approval.coin_grant.decide'));
UPDATE admin_user SET auth_version=auth_version+1;
UPDATE approval SET status='rejected',decision_reason='正数调账已停用，请使用K币补偿申请',decided_at=UTC_TIMESTAMP(3),execution_status='not_required' WHERE kind='adjust' AND status='pending' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(payload,'$.delta')) AS SIGNED)>0;
