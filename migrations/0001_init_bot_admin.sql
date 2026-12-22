CREATE TABLE IF NOT EXISTS confessions (
  id INTEGER PRIMARY KEY,
  confession_number INTEGER NOT NULL,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_tag TEXT NOT NULL,
  user_avatar TEXT,
  content TEXT NOT NULL,
  message_id TEXT,
  channel_id TEXT,
  is_poll INTEGER NOT NULL DEFAULT 0,
  song_title TEXT,
  song_artist TEXT,
  song_url TEXT,
  is_guess_game INTEGER NOT NULL DEFAULT 0,
  clue_1 TEXT,
  clue_2 TEXT,
  clue_3 TEXT,
  guessed_by TEXT,
  created_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_confessions_number ON confessions (confession_number DESC);
CREATE INDEX IF NOT EXISTS idx_confessions_user_id ON confessions (user_id);

CREATE TABLE IF NOT EXISTS confession_replies (
  id INTEGER PRIMARY KEY,
  confession_id INTEGER NOT NULL,
  confession_number INTEGER NOT NULL,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_tag TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_replies_confession_id ON confession_replies (confession_id);

CREATE TABLE IF NOT EXISTS confession_guesses (
  id INTEGER PRIMARY KEY,
  confession_id INTEGER NOT NULL,
  confession_number INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  guessed_user_id TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_guesses_confession_id ON confession_guesses (confession_id);

CREATE TABLE IF NOT EXISTS vircy_users (
  user_id TEXT PRIMARY KEY,
  name TEXT,
  notes_json TEXT NOT NULL DEFAULT '[]',
  chat_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS vircy_ktp (
  user_id TEXT PRIMARY KEY,
  nama TEXT,
  jenis_kelamin TEXT,
  domisili TEXT,
  status TEXT,
  lover TEXT,
  tanggal TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS vircy_lovers (
  pair_key TEXT PRIMARY KEY,
  user_a TEXT,
  user_b TEXT,
  raw_json TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS sync_meta (
  bot_key TEXT PRIMARY KEY,
  last_synced_at TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0
);
