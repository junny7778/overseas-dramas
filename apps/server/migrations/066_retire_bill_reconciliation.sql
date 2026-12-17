-- Retire queued work and permissions without deleting historical financial evidence.
UPDATE job SET status='done',locked_by=NULL,locked_until=NULL,last_error=NULL WHERE type='bill.reconcile' AND status<>'done';
UPDATE admin_user SET auth_version=auth_version+1 WHERE id IN (SELECT b.admin_id FROM admin_role_binding b JOIN admin_role_permission p ON p.role_id=b.role_id WHERE p.permission_key IN ('finance.bill.read','finance.bill.import','finance.reconcile.write'));
DELETE FROM admin_role_permission WHERE permission_key IN ('finance.bill.read','finance.bill.import','finance.reconcile.write');
DELETE FROM admin_permission WHERE permission_key IN ('finance.bill.read','finance.bill.import','finance.reconcile.write');
DROP VIEW IF EXISTS v_analytics_reconcile_diff;
