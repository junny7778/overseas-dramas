INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES
 ('person.qualification.write','用户 · 资格变更',JSON_ARRAY('all_sites','sites')),
 ('site.drama.price.write','本站短剧 · 价格覆盖管理',JSON_ARRAY('all_sites','sites'));
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'person.qualification.write' FROM admin_role_permission WHERE permission_key='person.qualification.request';
INSERT IGNORE INTO admin_role_permission(role_id,permission_key) SELECT role_id,'site.drama.price.write' FROM admin_role_permission WHERE permission_key='site.drama.price.request';
UPDATE admin_role SET version=version+1 WHERE id IN (SELECT role_id FROM admin_role_permission WHERE permission_key IN ('person.qualification.request','site.drama.price.request','person.episode-refund.request','approval.episode_refund.decide','approval.qualification.decide','approval.resource.decide'));
DELETE FROM admin_role_permission WHERE permission_key IN ('person.qualification.request','site.drama.price.request','person.episode-refund.request','approval.episode_refund.decide','approval.qualification.decide','approval.resource.decide');
DELETE FROM admin_permission WHERE permission_key IN ('person.qualification.request','site.drama.price.request','person.episode-refund.request','approval.episode_refund.decide','approval.qualification.decide','approval.resource.decide');
UPDATE admin_user SET auth_version=auth_version+1;
UPDATE approval SET status='cancelled',decision_reason='该事项已取消审批，请从对应业务页面直接操作；单集退币功能已停用',decided_at=UTC_TIMESTAMP(3),execution_status='not_required' WHERE (kind IN ('qualification','episode_refund') OR kind LIKE 'resource.%') AND status='pending';
UPDATE approval a JOIN identity_management_receipt r ON BINARY r.command_id=BINARY IF(a.kind='qualification',CONCAT('decision:',a.id),CAST(a.id AS CHAR)) SET a.execution_status='completed',a.execution_error=NULL WHERE (a.kind='qualification' OR a.kind LIKE 'resource.%') AND a.status='approved' AND a.execution_status<>'completed';
UPDATE approval SET execution_status='blocked',execution_error='该审批事项已停用，旧任务不会执行；请核查历史处理结果后从业务页面操作' WHERE (kind IN ('qualification','episode_refund') OR kind LIKE 'resource.%') AND status='approved' AND execution_status<>'completed';
UPDATE job SET status='done',locked_by=NULL,locked_until=NULL,last_error='单集退币功能已停用，任务未执行' WHERE type='episode.refund' AND status IN ('pending','running','failed');
