CREATE TABLE IF NOT EXISTS confession_settings (
  guild_id TEXT PRIMARY KEY,
  public_channel_id TEXT,
  last_confession_num INTEGER NOT NULL DEFAULT 0
);
