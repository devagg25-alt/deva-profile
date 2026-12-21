const fs = require('fs');

const CONFESSIONS_DB_PATH = 'C:\\Users\\devai\\Downloads\\BOT DISCORD\\data\\confessions.db';
const FALLBACK_BETTER_SQLITE = 'C:\\Users\\devai\\Downloads\\BOT DISCORD\\node_modules\\better-sqlite3';
const VIRCY_MEMORY_PATH = 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot\\user_memory.json';
const VIRCY_KTP_PATH = 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot\\ktp_profiles.json';
const VIRCY_LOVERS_PATH = 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot\\lovers.json';
const ROBLOX_UPLOAD_HISTORY_PATH = 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\roblox-audio-uploader\\upload_history.json';

function queryRealConfessDb() {
  const empty = {
    available: false,
    confessions: 0,
    songDedications: 0,
    polls: 0,
    replies: 0,
    guessAttempts: 0,
    guessCorrect: 0,
    configuredGuilds: 0,
    source: 'confessions.db'
  };

  if (!fs.existsSync(CONFESSIONS_DB_PATH)) {
    return empty;
  }

  let db = null;
  let mode = 'node:sqlite';
  try {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(CONFESSIONS_DB_PATH, { readOnly: true });
    const countRow = (sql) => Number(db.prepare(sql).get()?.c || 0);
    const guessRow = db.prepare('SELECT COUNT(*) as total, COALESCE(SUM(is_correct), 0) as correct FROM guesses').get() || {};
    return {
      available: true,
      confessions: countRow('SELECT COUNT(*) as c FROM confessions'),
      songDedications: countRow('SELECT COUNT(*) as c FROM confessions WHERE song_title IS NOT NULL'),
      polls: countRow('SELECT COUNT(*) as c FROM confessions WHERE is_poll = 1'),
      replies: countRow('SELECT COUNT(*) as c FROM replies'),
      guessAttempts: Number(guessRow.total || 0),
      guessCorrect: Number(guessRow.correct || 0),
      configuredGuilds: countRow('SELECT COUNT(*) as c FROM settings'),
      source: `confessions.db (${mode})`
    };
  } catch (err) {
    try {
      if (db && typeof db.close === 'function') db.close();
      db = null;
      const Database = require(FALLBACK_BETTER_SQLITE);
      db = new Database(CONFESSIONS_DB_PATH, { readonly: true });
      mode = 'better-sqlite3';
      const countRow = (sql) => Number(db.prepare(sql).get()?.c || 0);
      const guessRow = db.prepare('SELECT COUNT(*) as total, COALESCE(SUM(is_correct), 0) as correct FROM guesses').get() || {};
      return {
        available: true,
        confessions: countRow('SELECT COUNT(*) as c FROM confessions'),
        songDedications: countRow('SELECT COUNT(*) as c FROM confessions WHERE song_title IS NOT NULL'),
        polls: countRow('SELECT COUNT(*) as c FROM confessions WHERE is_poll = 1'),
        replies: countRow('SELECT COUNT(*) as c FROM replies'),
        guessAttempts: Number(guessRow.total || 0),
        guessCorrect: Number(guessRow.correct || 0),
        configuredGuilds: countRow('SELECT COUNT(*) as c FROM settings'),
        source: `confessions.db (${mode})`
      };
    } catch (fallbackErr) {
      return {
        ...empty,
        error: fallbackErr.message || err.message
      };
    }
  } finally {
    try {
      if (db && typeof db.close === 'function') db.close();
    } catch {}
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readVircyAiMetrics() {
  const memory = readJsonSafe(VIRCY_MEMORY_PATH);
  const ktp = readJsonSafe(VIRCY_KTP_PATH);
  const lovers = readJsonSafe(VIRCY_LOVERS_PATH);

  let uniqueUsers = 0;
  let totalInteractions = 0;
  if (memory && typeof memory === 'object') {
    const keys = Object.keys(memory);
    uniqueUsers = keys.length;
    totalInteractions = keys.reduce((sum, key) => sum + Number(memory[key]?.chat_count || 0), 0);
  }

  const ktpProfiles = ktp && typeof ktp === 'object' ? Object.keys(ktp).length : 0;
  const loverPairs = lovers && typeof lovers === 'object' ? Math.floor(Object.keys(lovers).length / 2) : 0;

  return {
    available: Boolean(memory),
    uniqueUsers,
    totalInteractions,
    ktpProfiles,
    loverPairs,
    source: 'user_memory.json, ktp_profiles.json, lovers.json'
  };
}

function readRobloxAudioMetrics() {
  const raw = readJsonSafe(ROBLOX_UPLOAD_HISTORY_PATH);
  let uploadedTracks = 0;
  if (Array.isArray(raw)) {
    uploadedTracks = raw.length;
  } else if (raw && typeof raw === 'object') {
    uploadedTracks = Object.keys(raw).length;
  }

  return {
    available: Boolean(raw),
    uploadedTracks
  };
}

function getTelemetryMetrics() {
  const realConfess = queryRealConfessDb();
  const vircyAi = readVircyAiMetrics();
  const robloxAudio = readRobloxAudioMetrics();

  return {
    realConfess,
    vircyAi,
    robloxAudio,
    totals: {
      registeredDiscordBots: 3,
      additionalDiscordCodebases: 2,
      ecosystemProjects: 2,
      confessions: realConfess.confessions,
      songClips: realConfess.songDedications,
      aiInteractions: vircyAi.totalInteractions,
      aiUniqueUsers: vircyAi.uniqueUsers,
      robloxAudioUploads: robloxAudio.uploadedTracks
    },
    lastUpdated: new Date().toISOString()
  };
}

module.exports = {
  getTelemetryMetrics
};
