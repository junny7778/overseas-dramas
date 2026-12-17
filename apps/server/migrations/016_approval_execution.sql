ALTER TABLE approval ADD COLUMN execution_status VARCHAR(20) NOT NULL DEFAULT 'pending',ADD COLUMN execution_error TEXT,ADD COLUMN execution_context JSON;
