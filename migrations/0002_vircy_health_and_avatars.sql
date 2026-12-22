CREATE TABLE IF NOT EXISTS vircy_health_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checked_at TEXT NOT NULL,
  status TEXT NOT NULL,
  api_latency_ms INTEGER,
  gateway_latency_ms INTEGER,
  http_status INTEGER,
  guild_count INTEGER NOT NULL DEFAULT 0,
  shards INTEGER NOT NULL DEFAULT 1,
  session_remaining INTEGER,
  session_total INTEGER,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_vircy_health_id ON vircy_health_checks (id DESC);

CREATE TABLE IF NOT EXISTS discord_user_cache (
  user_id TEXT PRIMARY KEY,
  username TEXT,
  global_name TEXT,
  avatar_url TEXT,
  fetched_at TEXT NOT NULL
);
