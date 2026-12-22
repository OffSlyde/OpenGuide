-- Prevent stale workspace sync requests from passing the optimistic-lock gate.
-- Apply once to the existing openguide-production D1 database before deploying the Worker update.
ALTER TABLE workspace_state ADD COLUMN sync_token TEXT NOT NULL DEFAULT '';
