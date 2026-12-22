import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const TARGET_URL = process.env.SYNC_TARGET_URL || 'https://deva-profile.devagg25.workers.dev/api/admin/sync';
const ENV_PATH = 'C:\\Users\\devai\\Downloads\\DEVA_PORTFOLIO_MANAGER\\.env';
const CONFESSIONS_DB_PATH = 'C:\\Users\\devai\\Downloads\\BOT DISCORD\\data\\confessions.db';
const VIRCY_DIR = 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot';
const BATCH_SIZE = 100;

function readEnvKey(filePath, targetKey) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    if (line.slice(0, eqIdx).trim() === targetKey) {
      let value = line.slice(eqIdx + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1).trim();
      }
      return value;
    }
  }
  return null;
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

async function postSync(syncSecret, body) {
  const res = await fetch(TARGET_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${syncSecret}`
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) errMsg = `${errMsg}: ${data.error}`;
    } catch {}
    throw new Error(`Sync failed for ${body.type}: ${errMsg}`);
  }
  return res.json();
}

async function main() {
  const syncSecret = readEnvKey(ENV_PATH, 'BOT_SYNC_SECRET');
  if (!syncSecret || syncSecret.length < 32) {
    console.error('Missing or invalid BOT_SYNC_SECRET in local .env.');
    process.exit(1);
  }

  let confessions = [];
  let replies = [];
  let guesses = [];
  let settings = [];

  if (fs.existsSync(CONFESSIONS_DB_PATH)) {
    const db = new DatabaseSync(CONFESSIONS_DB_PATH, { readOnly: true });
    try {
      confessions = db.prepare(`
        SELECT id, confession_number, guild_id, user_id, user_tag, user_avatar, content,
               message_id, channel_id, is_poll, song_title, song_artist, song_url,
               is_guess_game, clue_1, clue_2, clue_3, guessed_by, created_at
        FROM confessions
        ORDER BY id ASC
      `).all();

      replies = db.prepare(`
        SELECT id, confession_id, confession_number, guild_id, user_id, user_tag, content, created_at
        FROM replies
        ORDER BY id ASC
      `).all();

      guesses = db.prepare(`
        SELECT id, confession_id, confession_number, user_id, guessed_user_id, is_correct, created_at
        FROM guesses
        ORDER BY id ASC
      `).all();

      settings = db.prepare(`
        SELECT guild_id, public_channel_id, last_confession_num
        FROM settings
      `).all();
    } finally {
      db.close();
    }
  }

  if (settings.length > 0) {
    await postSync(syncSecret, { type: 'settings', rows: settings });
  }

  for (const batch of chunk(confessions, BATCH_SIZE)) {
    await postSync(syncSecret, { type: 'confessions', rows: batch });
  }
  for (const batch of chunk(replies, BATCH_SIZE)) {
    await postSync(syncSecret, { type: 'replies', rows: batch });
  }
  for (const batch of chunk(guesses, BATCH_SIZE)) {
    await postSync(syncSecret, { type: 'guesses', rows: batch });
  }

  const memoryRaw = readJsonFile(`${VIRCY_DIR}\\user_memory.json`, {});
  const ktpRaw = readJsonFile(`${VIRCY_DIR}\\ktp_profiles.json`, {});
  const loversRaw = readJsonFile(`${VIRCY_DIR}\\lovers.json`, {});
  const nowIso = new Date().toISOString();

  const users = Object.entries(memoryRaw && typeof memoryRaw === 'object' ? memoryRaw : {}).map(
    ([userId, info]) => ({
      user_id: String(userId),
      name: info?.name ? String(info.name) : null,
      notes_json: JSON.stringify(Array.isArray(info?.notes) ? info.notes.map(String) : []),
      chat_count: Number(info?.chat_count || 0),
      updated_at: nowIso
    })
  );

  const ktp = Object.entries(ktpRaw && typeof ktpRaw === 'object' ? ktpRaw : {}).map(
    ([userId, info]) => ({
      user_id: String(userId),
      nama: info?.nama ? String(info.nama) : null,
      jenis_kelamin: info?.jenis_kelamin ? String(info.jenis_kelamin) : null,
      domisili: info?.domisili ? String(info.domisili) : null,
      status: info?.status ? String(info.status) : null,
      lover: info?.lover ? String(info.lover) : null,
      tanggal: info?.tanggal ? String(info.tanggal) : null,
      updated_at: info?.updated_at ? String(info.updated_at) : nowIso
    })
  );

  const seenPairs = new Set();
  const lovers = [];
  if (loversRaw && typeof loversRaw === 'object') {
    for (const [key, val] of Object.entries(loversRaw)) {
      const a = String(key);
      const b = typeof val === 'string' ? val : String(val?.partner_id || val?.lover || '');
      const sorted = [a, b].filter(Boolean).sort().join(':');
      if (!sorted || seenPairs.has(sorted)) continue;
      seenPairs.add(sorted);
      lovers.push({
        pair_key: sorted,
        user_a: a,
        user_b: b,
        raw_json: JSON.stringify(val ?? null),
        updated_at: nowIso
      });
    }
  }

  await postSync(syncSecret, { type: 'vircy', users, ktp, lovers });

  console.log(
    `Synced ${settings.length} settings, ${confessions.length} confessions, ${replies.length} replies, ${guesses.length} guesses, ${users.length} vircy users, ${ktp.length} ktp profiles, ${lovers.length} lover pairs`
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
