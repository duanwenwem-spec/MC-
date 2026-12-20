CREATE TABLE rooms (id TEXT PRIMARY KEY, title TEXT NOT NULL, read_hash TEXT NOT NULL, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, operation TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE room_tokens (room_id TEXT NOT NULL REFERENCES rooms(id), token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (room_id, token_hash));
--> statement-breakpoint
CREATE TABLE room_history (id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), revision INTEGER NOT NULL, state TEXT NOT NULL, label TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX room_history_order ON room_history(room_id, revision DESC);
--> statement-breakpoint
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL);
