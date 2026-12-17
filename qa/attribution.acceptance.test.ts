// Reuse the isolated HTTP/MySQL acceptance suite; it never mutates development users or orders.
// RBAC_QA_ADMIN_URL selects a MySQL administrator that can create disposable QA databases.
process.env.STUDIO_DB_TEST='true';
await import('../apps/server/test/channel-quality-db.test.js');
export {};
