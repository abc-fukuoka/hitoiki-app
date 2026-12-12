CREATE TABLE IF NOT EXISTS owner_auth (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 principal TEXT NOT NULL,
 secret TEXT NOT NULL,
 enrolled INTEGER NOT NULL DEFAULT 0,
 pending_at INTEGER NOT NULL,
 last_step INTEGER NOT NULL DEFAULT -1,
 attempts INTEGER NOT NULL DEFAULT 0,
 window_start INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS owner_session (
 token_hash TEXT PRIMARY KEY,
 principal TEXT NOT NULL,
 issued INTEGER NOT NULL,
 seen INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS owner_auth_audit_time ON owner_auth_audit(at);
CREATE INDEX IF NOT EXISTS owner_session_expiry ON owner_session(expires);
