import managedServersConfig from '../server/config/managedServers.json';
import metricsFallback from '../server/config/metricsFallback.json';
import { handleDiscordInteraction } from './discordBot.mjs';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_USER_AGENT = 'DiscordBot (https://deva-profile.workers.dev, 1.0)';
const OWNER_DISCORD_ID = '740221383925039164';
const FETCH_TIMEOUT_MS = 7000;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

const ADMIN_COOKIE_NAME = 'dp_admin_session';
const SESSION_TTL_SECONDS = 86400;

const CHANNEL_TYPE_MAP = {
  0: 'text',
  2: 'voice',
  4: 'category',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
  16: 'media'
};

const VERIFICATION_LEVEL_MAP = {
  0: 'None',
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Very High'
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function timingSafeStringEqual(a, b) {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', textEncoder.encode(String(a ?? ''))),
    crypto.subtle.digest('SHA-256', textEncoder.encode(String(b ?? '')))
  ]);
  return crypto.subtle.timingSafeEqual(hashA, hashB);
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signSessionToken(secret) {
  const now = Date.now();
  const payload = {
    sub: 'admin',
    iat: now,
    exp: now + SESSION_TTL_SECONDS * 1000
  };
  const payloadB64 = base64UrlEncode(textEncoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  const sigB64 = base64UrlEncode(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

async function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !secret || typeof secret !== 'string') return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || token.indexOf('.', dotIdx + 1) !== -1) return false;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  try {
    const key = await importHmacKey(secret);
    const expectedSigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
    const expectedSigB64 = base64UrlEncode(new Uint8Array(expectedSigBuf));
    const matches = await timingSafeStringEqual(sigB64, expectedSigB64);
    if (!matches) return false;

    const payload = JSON.parse(textDecoder.decode(base64UrlDecode(payloadB64)));
    return payload?.sub === 'admin' && typeof payload?.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function getCookieValue(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return null;
}

function buildSessionCookie(value, maxAge, isHttps) {
  const parts = [
    `${ADMIN_COOKIE_NAME}=${value}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAge}`
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function adminJsonResponse(body, status = 200, extraHeaders = {}) {
  return jsonResponse(body, status, {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    ...extraHeaders
  });
}

function formatRoleColor(colorInt) {
  if (typeof colorInt !== 'number' || colorInt <= 0) return null;
  return `#${colorInt.toString(16).padStart(6, '0')}`;
}

function parseRoleFlags(permsStr) {
  try {
    const bits = BigInt(permsStr || '0');
    const isAdmin = (bits & 0x8n) !== 0n;
    const isMod = (bits & (0x2n | 0x4n | 0x10n | 0x2000n | 0x10000000000n)) !== 0n;
    return { isAdmin, isMod };
  } catch {
    return { isAdmin: false, isMod: false };
  }
}

async function fetchInviteWithHealth(code, fallbackBotToken) {
  const endpoint = `${DISCORD_API_BASE}/invites/${encodeURIComponent(code)}?with_counts=true&with_expiration=true`;
  const startedAt = Date.now();

  if (fallbackBotToken) {
    const authRes = await fetch(endpoint, {
      headers: {
        Authorization: `Bot ${fallbackBotToken}`,
        'User-Agent': DISCORD_USER_AGENT
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });

    if (authRes.status !== 401 && authRes.status !== 403) {
      let data = null;
      try {
        data = await authRes.json();
      } catch {
        data = null;
      }
      return {
        ok: authRes.ok,
        status: authRes.status,
        data,
        latencyMs: Date.now() - startedAt
      };
    }
  }

  const res = await fetch(endpoint, {
    headers: { 'User-Agent': DISCORD_USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return {
    ok: res.ok,
    status: res.status,
    data,
    latencyMs: Date.now() - startedAt
  };
}

async function isAdminAuthenticated(request, env) {
  const sessionSecret = typeof env?.ADMIN_SESSION_SECRET === 'string' ? env.ADMIN_SESSION_SECRET.trim() : '';
  if (!sessionSecret) return false;
  const token = getCookieValue(request, ADMIN_COOKIE_NAME);
  if (!token) return false;
  return verifySessionToken(token, sessionSecret);
}

async function isSyncAuthorized(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const provided = authHeader.slice(7).trim();
    const expected = typeof env?.BOT_SYNC_SECRET === 'string' ? env.BOT_SYNC_SECRET.trim() : '';
    if (provided && expected && (await timingSafeStringEqual(provided, expected))) {
      return true;
    }
  }
  return isAdminAuthenticated(request, env);
}

async function handleAdminSync(request, env) {
  if (!env?.ADMIN_DB) {
    return adminJsonResponse({ ok: false, error: 'Database binding ADMIN_DB is not configured.' }, 503);
  }

  let body = null;
  try {
    body = await request.json();
  } catch {
    return adminJsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
  }

  const nowIso = new Date().toISOString();
  const type = body?.type;

  if (type === 'settings') {
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 50) : [];
    const stmts = rows.map((r) =>
      env.ADMIN_DB.prepare(`
        INSERT INTO confession_settings (guild_id, public_channel_id, last_confession_num)
        VALUES (?, ?, ?)
        ON CONFLICT(guild_id) DO UPDATE SET
          public_channel_id = COALESCE(excluded.public_channel_id, confession_settings.public_channel_id),
          last_confession_num = MAX(confession_settings.last_confession_num, excluded.last_confession_num)
      `).bind(
        String(r.guild_id),
        r.public_channel_id ? String(r.public_channel_id) : null,
        Number(r.last_confession_num || 0)
      )
    );
    if (stmts.length > 0) {
      await env.ADMIN_DB.batch(stmts);
    }
    return adminJsonResponse({ ok: true, applied: stmts.length });
  }

  if (type === 'confessions') {
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 200) : [];
    const stmts = rows.map((r) =>
      env.ADMIN_DB.prepare(`
        INSERT INTO confessions (
          id, confession_number, guild_id, user_id, user_tag, user_avatar, content,
          message_id, channel_id, is_poll, song_title, song_artist, song_url,
          is_guess_game, clue_1, clue_2, clue_3, guessed_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          confession_number = excluded.confession_number,
          guild_id = excluded.guild_id,
          user_id = excluded.user_id,
          user_tag = excluded.user_tag,
          user_avatar = excluded.user_avatar,
          content = excluded.content,
          message_id = excluded.message_id,
          channel_id = excluded.channel_id,
          is_poll = excluded.is_poll,
          song_title = excluded.song_title,
          song_artist = excluded.song_artist,
          song_url = excluded.song_url,
          is_guess_game = excluded.is_guess_game,
          clue_1 = excluded.clue_1,
          clue_2 = excluded.clue_2,
          clue_3 = excluded.clue_3,
          guessed_by = excluded.guessed_by,
          created_at = excluded.created_at
      `).bind(
        Number(r.id),
        Number(r.confession_number || 0),
        String(r.guild_id || ''),
        String(r.user_id || ''),
        String(r.user_tag || 'Unknown'),
        r.user_avatar ? String(r.user_avatar) : null,
        String(r.content || ''),
        r.message_id ? String(r.message_id) : null,
        r.channel_id ? String(r.channel_id) : null,
        r.is_poll ? 1 : 0,
        r.song_title ? String(r.song_title) : null,
        r.song_artist ? String(r.song_artist) : null,
        r.song_url ? String(r.song_url) : null,
        r.is_guess_game && String(r.is_guess_game) !== '0' ? 1 : 0,
        r.clue_1 ? String(r.clue_1) : null,
        r.clue_2 ? String(r.clue_2) : null,
        r.clue_3 ? String(r.clue_3) : null,
        r.guessed_by ? String(r.guessed_by) : null,
        r.created_at ? String(r.created_at) : null
      )
    );

    if (stmts.length > 0) {
      await env.ADMIN_DB.batch(stmts);
    }
    const countRow = await env.ADMIN_DB.prepare('SELECT COUNT(*) as c FROM confessions').first();
    await env.ADMIN_DB.prepare(`
      INSERT INTO sync_meta (bot_key, last_synced_at, row_count)
      VALUES ('real-confess', ?, ?)
      ON CONFLICT(bot_key) DO UPDATE SET last_synced_at = excluded.last_synced_at, row_count = excluded.row_count
    `).bind(nowIso, Number(countRow?.c || 0)).run();

    return adminJsonResponse({ ok: true, applied: stmts.length });
  }

  if (type === 'replies') {
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 200) : [];
    const stmts = rows.map((r) =>
      env.ADMIN_DB.prepare(`
        INSERT INTO confession_replies (
          id, confession_id, confession_number, guild_id, user_id, user_tag, content, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          confession_id = excluded.confession_id,
          confession_number = excluded.confession_number,
          guild_id = excluded.guild_id,
          user_id = excluded.user_id,
          user_tag = excluded.user_tag,
          content = excluded.content,
          created_at = excluded.created_at
      `).bind(
        Number(r.id),
        Number(r.confession_id || 0),
        Number(r.confession_number || 0),
        String(r.guild_id || ''),
        String(r.user_id || ''),
        String(r.user_tag || 'Unknown'),
        String(r.content || ''),
        r.created_at ? String(r.created_at) : null
      )
    );
    if (stmts.length > 0) {
      await env.ADMIN_DB.batch(stmts);
    }
    return adminJsonResponse({ ok: true, applied: stmts.length });
  }

  if (type === 'guesses') {
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 200) : [];
    const stmts = rows.map((r) =>
      env.ADMIN_DB.prepare(`
        INSERT INTO confession_guesses (
          id, confession_id, confession_number, user_id, guessed_user_id, is_correct, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          confession_id = excluded.confession_id,
          confession_number = excluded.confession_number,
          user_id = excluded.user_id,
          guessed_user_id = excluded.guessed_user_id,
          is_correct = excluded.is_correct,
          created_at = excluded.created_at
      `).bind(
        Number(r.id),
        Number(r.confession_id || 0),
        Number(r.confession_number || 0),
        String(r.user_id || ''),
        String(r.guessed_user_id || ''),
        r.is_correct ? 1 : 0,
        r.created_at ? String(r.created_at) : null
      )
    );
    if (stmts.length > 0) {
      await env.ADMIN_DB.batch(stmts);
    }
    return adminJsonResponse({ ok: true, applied: stmts.length });
  }

  if (type === 'vircy') {
    const users = Array.isArray(body?.users) ? body.users.slice(0, 500) : [];
    const ktp = Array.isArray(body?.ktp) ? body.ktp.slice(0, 200) : [];
    const lovers = Array.isArray(body?.lovers) ? body.lovers.slice(0, 200) : [];
    const stmts = [];

    for (const u of users) {
      stmts.push(
        env.ADMIN_DB.prepare(`
          INSERT INTO vircy_users (user_id, name, notes_json, chat_count, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            name = excluded.name,
            notes_json = excluded.notes_json,
            chat_count = excluded.chat_count,
            updated_at = excluded.updated_at
        `).bind(
          String(u.user_id),
          u.name ? String(u.name) : null,
          typeof u.notes_json === 'string' ? u.notes_json : JSON.stringify(Array.isArray(u.notes) ? u.notes : []),
          Number(u.chat_count || 0),
          u.updated_at ? String(u.updated_at) : nowIso
        )
      );
    }

    for (const k of ktp) {
      stmts.push(
        env.ADMIN_DB.prepare(`
          INSERT INTO vircy_ktp (user_id, nama, jenis_kelamin, domisili, status, lover, tanggal, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            nama = excluded.nama,
            jenis_kelamin = excluded.jenis_kelamin,
            domisili = excluded.domisili,
            status = excluded.status,
            lover = excluded.lover,
            tanggal = excluded.tanggal,
            updated_at = excluded.updated_at
        `).bind(
          String(k.user_id),
          k.nama ? String(k.nama) : null,
          k.jenis_kelamin ? String(k.jenis_kelamin) : null,
          k.domisili ? String(k.domisili) : null,
          k.status ? String(k.status) : null,
          k.lover ? String(k.lover) : null,
          k.tanggal ? String(k.tanggal) : null,
          k.updated_at ? String(k.updated_at) : nowIso
        )
      );
    }

    for (const l of lovers) {
      stmts.push(
        env.ADMIN_DB.prepare(`
          INSERT INTO vircy_lovers (pair_key, user_a, user_b, raw_json, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(pair_key) DO UPDATE SET
            user_a = excluded.user_a,
            user_b = excluded.user_b,
            raw_json = excluded.raw_json,
            updated_at = excluded.updated_at
        `).bind(
          String(l.pair_key),
          l.user_a ? String(l.user_a) : null,
          l.user_b ? String(l.user_b) : null,
          typeof l.raw_json === 'string' ? l.raw_json : JSON.stringify(l.raw_json ?? null),
          l.updated_at ? String(l.updated_at) : nowIso
        )
      );
    }

    if (stmts.length > 0) {
      for (let i = 0; i < stmts.length; i += 100) {
        await env.ADMIN_DB.batch(stmts.slice(i, i + 100));
      }
    }

    const uCount = await env.ADMIN_DB.prepare('SELECT COUNT(*) as c FROM vircy_users').first();
    await env.ADMIN_DB.prepare(`
      INSERT INTO sync_meta (bot_key, last_synced_at, row_count)
      VALUES ('vircy-ai', ?, ?)
      ON CONFLICT(bot_key) DO UPDATE SET last_synced_at = excluded.last_synced_at, row_count = excluded.row_count
    `).bind(nowIso, Number(uCount?.c || 0)).run();

    return adminJsonResponse({ ok: true, applied: stmts.length });
  }

  return adminJsonResponse({ ok: false, error: 'Unsupported sync payload type.' }, 400);
}

const USER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function defaultDiscordAvatarUrl(userId) {
  try {
    const idx = Number((BigInt(userId) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
  } catch {
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }
}

function buildUserAvatarUrl(user) {
  if (!user || !user.id) return null;
  if (user.avatar) {
    const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'webp';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  return defaultDiscordAvatarUrl(user.id);
}

async function resolveDiscordUsers(rawUserIds, token, db) {
  const resultMap = new Map();
  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(rawUserIds) ? rawUserIds : [])
        .map((id) => String(id || '').trim())
        .filter((id) => /^\d{15,22}$/.test(id))
    )
  );
  if (uniqueIds.length === 0 || !db) return resultMap;

  const nowMs = Date.now();
  const placeholders = uniqueIds.map(() => '?').join(',');
  const staleIds = [];

  try {
    const cachedRes = await db
      .prepare(`SELECT user_id, username, global_name, avatar_url, fetched_at FROM discord_user_cache WHERE user_id IN (${placeholders})`)
      .bind(...uniqueIds)
      .all();

    const cachedById = new Map();
    for (const row of Array.isArray(cachedRes?.results) ? cachedRes.results : []) {
      cachedById.set(String(row.user_id), row);
    }

    for (const uid of uniqueIds) {
      const row = cachedById.get(uid);
      const ageMs = row?.fetched_at ? nowMs - Date.parse(row.fetched_at) : Infinity;
      if (row && Number.isFinite(ageMs) && ageMs < USER_CACHE_TTL_MS && row.avatar_url) {
        resultMap.set(uid, {
          username: row.username || null,
          globalName: row.global_name || null,
          avatarUrl: row.avatar_url
        });
      } else {
        if (row?.avatar_url) {
          resultMap.set(uid, {
            username: row.username || null,
            globalName: row.global_name || null,
            avatarUrl: row.avatar_url
          });
        }
        staleIds.push(uid);
      }
    }
  } catch {
    staleIds.push(...uniqueIds);
  }

  if (!token || staleIds.length === 0) return resultMap;

  const toFetch = staleIds.slice(0, 15);
  const fetchedEntries = await Promise.all(
    toFetch.map(async (uid) => {
      try {
        const res = await discordGet(`/users/${encodeURIComponent(uid)}`, token);
        if (res.ok && res.data && res.data.id) {
          return {
            userId: uid,
            username: res.data.username || null,
            globalName: res.data.global_name || null,
            avatarUrl: buildUserAvatarUrl(res.data)
          };
        }
      } catch {}
      return null;
    })
  );

  const upsertStmts = [];
  const fetchedIso = new Date().toISOString();
  for (const entry of fetchedEntries) {
    if (!entry) continue;
    resultMap.set(entry.userId, {
      username: entry.username,
      globalName: entry.globalName,
      avatarUrl: entry.avatarUrl
    });
    upsertStmts.push(
      db.prepare(`
        INSERT INTO discord_user_cache (user_id, username, global_name, avatar_url, fetched_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          username = excluded.username,
          global_name = excluded.global_name,
          avatar_url = excluded.avatar_url,
          fetched_at = excluded.fetched_at
      `).bind(entry.userId, entry.username, entry.globalName, entry.avatarUrl, fetchedIso)
    );
  }

  if (upsertStmts.length > 0) {
    try {
      await db.batch(upsertStmts);
    } catch {}
  }

  return resultMap;
}

async function handleAdminConfessions(url, env) {
  if (!env?.ADMIN_DB) {
    return adminJsonResponse({ ok: false, error: 'Database binding ADMIN_DB is not configured.' }, 503);
  }

  const rawQ = (url.searchParams.get('q') || '').trim();
  const filter = (url.searchParams.get('filter') || 'all').trim().toLowerCase();
  const rawLimit = Number(url.searchParams.get('limit') || 25);
  const rawOffset = Number(url.searchParams.get('offset') || 0);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 25;
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;

  const whereParts = [];
  const binds = [];

  if (filter === 'song') {
    whereParts.push('song_title IS NOT NULL AND song_title != ""');
  } else if (filter === 'poll') {
    whereParts.push('is_poll = 1');
  } else if (filter === 'guess') {
    whereParts.push('is_guess_game = 1');
  } else if (filter === 'text') {
    whereParts.push('(song_title IS NULL OR song_title = "") AND is_poll = 0 AND is_guess_game = 0');
  }

  if (rawQ) {
    const cleanNum = rawQ.replace(/^#/, '');
    const pattern = `%${rawQ}%`;
    if (/^\d+$/.test(cleanNum)) {
      whereParts.push('(confession_number = ? OR user_id LIKE ? OR user_tag LIKE ? OR content LIKE ?)');
      binds.push(Number(cleanNum), pattern, pattern, pattern);
    } else {
      whereParts.push('(user_tag LIKE ? OR user_id LIKE ? OR content LIKE ? OR COALESCE(song_title, "") LIKE ? OR COALESCE(song_artist, "") LIKE ?)');
      binds.push(pattern, pattern, pattern, pattern, pattern);
    }
  }

  const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  const [aggConf, aggReplies, aggGuesses, syncRow, countRes, pageRes] = await Promise.all([
    env.ADMIN_DB.prepare(`
      SELECT
        COUNT(*) as totalConfessions,
        SUM(CASE WHEN song_title IS NOT NULL AND song_title != '' THEN 1 ELSE 0 END) as songCount,
        SUM(CASE WHEN is_poll = 1 THEN 1 ELSE 0 END) as pollCount,
        SUM(CASE WHEN is_guess_game = 1 THEN 1 ELSE 0 END) as guessGameCount,
        COUNT(DISTINCT user_id) as uniqueSenders
      FROM confessions
    `).first(),
    env.ADMIN_DB.prepare('SELECT COUNT(*) as c FROM confession_replies').first(),
    env.ADMIN_DB.prepare('SELECT COUNT(*) as total, COALESCE(SUM(is_correct), 0) as correct FROM confession_guesses').first(),
    env.ADMIN_DB.prepare("SELECT last_synced_at FROM sync_meta WHERE bot_key = 'real-confess'").first(),
    env.ADMIN_DB.prepare(`SELECT COUNT(*) as c FROM confessions ${whereSql}`).bind(...binds).first(),
    env.ADMIN_DB.prepare(`
      SELECT id, confession_number, guild_id, user_id, user_tag, user_avatar, content,
             message_id, channel_id, is_poll, song_title, song_artist, song_url,
             is_guess_game, clue_1, clue_2, clue_3, guessed_by, created_at
      FROM confessions
      ${whereSql}
      ORDER BY confession_number DESC, id DESC
      LIMIT ? OFFSET ?
    `).bind(...binds, limit, offset).all()
  ]);

  const rows = Array.isArray(pageRes?.results) ? pageRes.results : [];
  const ids = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));

  const rawReplies = [];
  const guessesByConfId = new Map();

  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    const [repRes, guessRes] = await Promise.all([
      env.ADMIN_DB.prepare(`
        SELECT id, confession_id, confession_number, guild_id, user_id, user_tag, content, created_at
        FROM confession_replies
        WHERE confession_id IN (${placeholders})
        ORDER BY id ASC
      `).bind(...ids).all(),
      env.ADMIN_DB.prepare(`
        SELECT id, confession_id, confession_number, user_id, guessed_user_id, is_correct, created_at
        FROM confession_guesses
        WHERE confession_id IN (${placeholders})
        ORDER BY id ASC
      `).bind(...ids).all()
    ]);

    if (Array.isArray(repRes?.results)) rawReplies.push(...repRes.results);

    for (const g of Array.isArray(guessRes?.results) ? guessRes.results : []) {
      const key = Number(g.confession_id);
      if (!guessesByConfId.has(key)) guessesByConfId.set(key, []);
      guessesByConfId.get(key).push({
        id: g.id,
        userId: g.user_id,
        guessedUserId: g.guessed_user_id,
        isCorrect: Boolean(g.is_correct),
        createdAt: g.created_at
      });
    }
  }

  // Enrich every confession sender and reply sender with live cached Discord avatars
  const userIdsToResolve = [
    ...rows.map((r) => r.user_id),
    ...rawReplies.map((rep) => rep.user_id)
  ];
  const botToken = isValidToken(env?.REAL_CONFESS_TOKEN) ? env.REAL_CONFESS_TOKEN.trim() : null;
  const userProfiles = await resolveDiscordUsers(userIdsToResolve, botToken, env.ADMIN_DB);

  const repliesByConfId = new Map();
  for (const rep of rawReplies) {
    const key = Number(rep.confession_id);
    const liveProfile = userProfiles.get(String(rep.user_id));
    if (!repliesByConfId.has(key)) repliesByConfId.set(key, []);
    repliesByConfId.get(key).push({
      id: rep.id,
      userId: rep.user_id,
      userTag: liveProfile?.username || rep.user_tag,
      displayName: liveProfile?.globalName || liveProfile?.username || rep.user_tag,
      userAvatar: liveProfile?.avatarUrl || defaultDiscordAvatarUrl(rep.user_id),
      content: rep.content,
      createdAt: rep.created_at
    });
  }

  const items = rows.map((r) => {
    const liveProfile = userProfiles.get(String(r.user_id));
    return {
      id: r.id,
      confessionNumber: r.confession_number,
      guildId: r.guild_id,
      channelId: r.channel_id || null,
      messageId: r.message_id || null,
      userId: r.user_id,
      userTag: liveProfile?.username || r.user_tag,
      displayName: liveProfile?.globalName || liveProfile?.username || r.user_tag,
      userAvatar: liveProfile?.avatarUrl || r.user_avatar || defaultDiscordAvatarUrl(r.user_id),
      content: r.content,
      isPoll: Boolean(r.is_poll),
      songTitle: r.song_title || null,
      songArtist: r.song_artist || null,
      songUrl: r.song_url || null,
      isGuessGame: Boolean(r.is_guess_game),
      clues: [r.clue_1, r.clue_2, r.clue_3].filter(Boolean),
      guessedBy: r.guessed_by || null,
      createdAt: r.created_at,
      replies: repliesByConfId.get(Number(r.id)) || [],
      guesses: guessesByConfId.get(Number(r.id)) || []
    };
  });

  return adminJsonResponse({
    ok: true,
    stats: {
      totalConfessions: Number(aggConf?.totalConfessions || 0),
      songCount: Number(aggConf?.songCount || 0),
      pollCount: Number(aggConf?.pollCount || 0),
      guessGameCount: Number(aggConf?.guessGameCount || 0),
      uniqueSenders: Number(aggConf?.uniqueSenders || 0),
      totalReplies: Number(aggReplies?.c || 0),
      totalGuesses: Number(aggGuesses?.total || 0),
      correctGuesses: Number(aggGuesses?.correct || 0),
      lastSyncedAt: syncRow?.last_synced_at || null
    },
    items,
    totalMatched: Number(countRes?.c || 0),
    limit,
    offset
  });
}

async function probeVircyNetwork(env, { light = false, fallbackMeta = null, fallbackGuildCount = 0, fallbackShards = 1, fallbackRemaining = null, fallbackTotal = null } = {}) {
  const token = isValidToken(env?.VIRCY_AI_TOKEN) ? env.VIRCY_AI_TOKEN.trim() : null;
  const checkedAt = new Date().toISOString();

  if (!token) {
    return {
      record: {
        checkedAt,
        status: 'unconfigured',
        apiLatencyMs: null,
        gatewayLatencyMs: null,
        httpStatus: 0,
        guildCount: 0,
        shards: 1,
        sessionRemaining: null,
        sessionTotal: null,
        error: 'VIRCY_AI_TOKEN is not configured.'
      },
      meta: {
        name: 'VIRCY AI',
        tag: null,
        avatarUrl: null,
        gatewayUrl: null,
        resetAfterMs: null
      }
    };
  }

  let apiLatencyMs = null;
  let gatewayLatencyMs = null;
  let meRes = { ok: false, status: 0, data: null };
  let guildsRes = { ok: false, status: 0, data: [] };
  let gwRes = { ok: false, status: 0, data: null };
  let errorMsg = null;

  try {
    if (light) {
      const t0 = Date.now();
      meRes = await discordGet('/users/@me', token);
      apiLatencyMs = Date.now() - t0;
      gatewayLatencyMs = apiLatencyMs;
    } else {
      const [apiResult, gwResult] = await Promise.all([
        (async () => {
          const t0 = Date.now();
          const m = await discordGet('/users/@me', token);
          const ms = Date.now() - t0;
          const g = await discordGet('/users/@me/guilds', token);
          return { m, g, ms };
        })(),
        (async () => {
          const t0 = Date.now();
          const gw = await discordGet('/gateway/bot', token);
          return { gw, ms: Date.now() - t0 };
        })()
      ]);

      meRes = apiResult.m;
      guildsRes = apiResult.g;
      apiLatencyMs = apiResult.ms;
      gwRes = gwResult.gw;
      gatewayLatencyMs = gwRes.ok ? gwResult.ms : null;
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err);
  }

  // Bot API health is determined by /users/@me; rate-limited secondary endpoints degrade gracefully.
  const ok = Boolean(meRes.ok && !errorMsg);
  const maxMs = Math.max(apiLatencyMs ?? 0, gatewayLatencyMs ?? 0);
  const status = !ok ? 'error' : maxMs <= 450 ? 'stable' : maxMs <= 900 ? 'elevated' : 'degraded';
  const httpStatus = meRes.status || gwRes.status || 0;
  const guildCount = !light && guildsRes.ok && Array.isArray(guildsRes.data) ? guildsRes.data.length : fallbackGuildCount;
  const shards = !light && gwRes.ok ? Number(gwRes.data?.shards || 1) : fallbackShards;
  const sessionRemaining =
    !light && gwRes.ok && typeof gwRes.data?.session_start_limit?.remaining === 'number'
      ? gwRes.data.session_start_limit.remaining
      : fallbackRemaining;
  const sessionTotal =
    !light && gwRes.ok && typeof gwRes.data?.session_start_limit?.total === 'number'
      ? gwRes.data.session_start_limit.total
      : fallbackTotal;
  const resetAfterMs =
    !light && gwRes.ok && typeof gwRes.data?.session_start_limit?.reset_after === 'number'
      ? gwRes.data.session_start_limit.reset_after
      : (fallbackMeta?.resetAfterMs ?? null);

  if (!ok && !errorMsg) {
    errorMsg = `Discord returned HTTP ${httpStatus}`;
  }

  const record = {
    checkedAt,
    status,
    apiLatencyMs,
    gatewayLatencyMs,
    httpStatus,
    guildCount,
    shards,
    sessionRemaining,
    sessionTotal,
    error: errorMsg
  };

  if (env?.ADMIN_DB) {
    try {
      await env.ADMIN_DB.prepare(`
        INSERT INTO vircy_health_checks (
          checked_at, status, api_latency_ms, gateway_latency_ms, http_status,
          guild_count, shards, session_remaining, session_total, error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        record.checkedAt,
        record.status,
        record.apiLatencyMs,
        record.gatewayLatencyMs,
        record.httpStatus,
        record.guildCount,
        record.shards,
        record.sessionRemaining,
        record.sessionTotal,
        record.error
      ).run();

      await env.ADMIN_DB.prepare(`
        DELETE FROM vircy_health_checks
        WHERE id NOT IN (SELECT id FROM vircy_health_checks ORDER BY id DESC LIMIT 60)
      `).run();
    } catch {}
  }

  return {
    record,
    meta: {
      name: 'VIRCY AI',
      tag: meRes.ok && meRes.data ? formatDiscordTag(meRes.data) : (fallbackMeta?.tag || null),
      avatarUrl: meRes.ok && meRes.data ? buildAvatarUrl(meRes.data) : (fallbackMeta?.avatarUrl || null),
      gatewayUrl: (!light && gwRes.ok && gwRes.data?.url) || fallbackMeta?.gatewayUrl || 'wss://gateway.discord.gg',
      resetAfterMs
    }
  };
}

async function buildVircyHealthPayload(env, latestMeta = null) {
  let rows = [];
  if (env?.ADMIN_DB) {
    try {
      const res = await env.ADMIN_DB.prepare(`
        SELECT id, checked_at, status, api_latency_ms, gateway_latency_ms, http_status,
               guild_count, shards, session_remaining, session_total, error
        FROM vircy_health_checks
        ORDER BY id DESC
        LIMIT 40
      `).all();
      rows = Array.isArray(res?.results) ? res.results.reverse() : [];
    } catch {
      rows = [];
    }
  }

  const history = rows.map((r) => ({
    id: r.id,
    checkedAt: r.checked_at,
    status: r.status,
    apiLatencyMs: typeof r.api_latency_ms === 'number' ? r.api_latency_ms : null,
    gatewayLatencyMs: typeof r.gateway_latency_ms === 'number' ? r.gateway_latency_ms : null,
    httpStatus: Number(r.http_status || 0),
    guildCount: Number(r.guild_count || 0),
    shards: Number(r.shards || 1),
    sessionRemaining: typeof r.session_remaining === 'number' ? r.session_remaining : null,
    sessionTotal: typeof r.session_total === 'number' ? r.session_total : null,
    error: r.error || null
  }));

  const apiSamples = history.map((h) => h.apiLatencyMs).filter((n) => typeof n === 'number');
  const gwSamples = history.map((h) => h.gatewayLatencyMs).filter((n) => typeof n === 'number');
  const okCount = history.filter((h) => h.status !== 'error' && h.status !== 'unconfigured').length;

  let jitterSum = 0;
  let jitterCount = 0;
  for (let i = 1; i < apiSamples.length; i += 1) {
    jitterSum += Math.abs(apiSamples[i] - apiSamples[i - 1]);
    jitterCount += 1;
  }

  const avg = (arr) => (arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
  const lastRow = history.length > 0 ? history[history.length - 1] : null;

  return {
    ok: true,
    current: {
      name: latestMeta?.name || 'VIRCY AI',
      tag: latestMeta?.tag || null,
      avatarUrl: latestMeta?.avatarUrl || null,
      gatewayUrl: latestMeta?.gatewayUrl || 'wss://gateway.discord.gg',
      resetAfterMs: latestMeta?.resetAfterMs ?? null,
      ...(lastRow || {
        checkedAt: null,
        status: 'unconfigured',
        apiLatencyMs: null,
        gatewayLatencyMs: null,
        httpStatus: 0,
        guildCount: 0,
        shards: 1,
        sessionRemaining: null,
        sessionTotal: null,
        error: null
      })
    },
    metrics: {
      sampleCount: history.length,
      uptimePct: history.length > 0 ? Math.round((okCount / history.length) * 100) : 100,
      avgApiMs: avg(apiSamples),
      minApiMs: apiSamples.length > 0 ? Math.min(...apiSamples) : null,
      maxApiMs: apiSamples.length > 0 ? Math.max(...apiSamples) : null,
      avgGatewayMs: avg(gwSamples),
      jitterMs: jitterCount > 0 ? Math.round(jitterSum / jitterCount) : 0
    },
    history
  };
}

async function handleAdminVircyHealth(url, env) {
  const historyOnly = url.searchParams.get('historyOnly') === '1';
  if (historyOnly) {
    const payload = await buildVircyHealthPayload(env);
    return adminJsonResponse(payload);
  }
  const probe = await probeVircyNetwork(env);
  const payload = await buildVircyHealthPayload(env, probe.meta);
  return adminJsonResponse(payload);
}

async function handleAdminVircyBurstProbe(env) {
  const first = await probeVircyNetwork(env, { light: false });
  let latestMeta = first.meta;
  const fallbackGuildCount = first.record.guildCount;
  const fallbackShards = first.record.shards;
  const fallbackRemaining = first.record.sessionRemaining;
  const fallbackTotal = first.record.sessionTotal;

  for (let i = 0; i < 2; i += 1) {
    await sleepMs(350);
    const res = await probeVircyNetwork(env, {
      light: true,
      fallbackMeta: latestMeta,
      fallbackGuildCount,
      fallbackShards,
      fallbackRemaining,
      fallbackTotal
    });
    latestMeta = res.meta;
  }
  const payload = await buildVircyHealthPayload(env, latestMeta);
  return adminJsonResponse(payload);
}

async function detectAdminMonitorData(env) {
  const botEntries = SHOWCASE_BOTS.map((bot) => {
    const rawToken = env?.[bot.secretKey];
    const token = isValidToken(rawToken) ? rawToken.trim() : null;
    return { bot, token };
  });

  const fallbackBotToken = botEntries.find((entry) => entry.token)?.token || null;
  const botServerRoles =
    managedServersConfig && typeof managedServersConfig.botServerRoles === 'object' && managedServersConfig.botServerRoles
      ? managedServersConfig.botServerRoles
      : {};
  const configuredServers = Array.isArray(managedServersConfig?.servers) ? managedServersConfig.servers : [];

  const seenCodes = new Set();
  const inviteItems = [];
  const errors = [];

  for (const item of configuredServers) {
    const rawInvite = typeof item === 'string' ? item : item?.invite;
    const code = extractInviteCode(rawInvite);
    if (!code) continue;

    const codeKey = code.toLowerCase();
    if (seenCodes.has(codeKey)) continue;
    seenCodes.add(codeKey);

    inviteItems.push({
      code,
      roleLabel:
        typeof item === 'object' && typeof item?.role === 'string' && item.role.trim()
          ? item.role.trim()
          : 'Moderator',
      noteText:
        typeof item === 'object' && typeof item?.note === 'string' && item.note.trim()
          ? item.note.trim()
          : null,
      botIds: typeof item === 'object' && Array.isArray(item?.botIds) ? item.botIds : []
    });
  }

  const [botResults, inviteResults] = await Promise.all([
    Promise.all(
      botEntries.map(async ({ bot, token }) => {
        if (!token) {
          return {
            bot,
            token: null,
            identity: {
              id: bot.id,
              name: bot.name,
              tag: null,
              avatarUrl: null,
              status: 'unconfigured',
              guildCount: 0,
              latencyMs: null,
              role: bot.role
            },
            guilds: [],
            error: null
          };
        }

        const t0 = Date.now();
        try {
          const [meRes, guildsRes] = await Promise.all([
            discordGet('/users/@me', token),
            discordGet('/users/@me/guilds', token)
          ]);
          const latencyMs = Date.now() - t0;

          if (!meRes.ok || !meRes.data) {
            return {
              bot,
              token,
              identity: {
                id: bot.id,
                name: bot.name,
                tag: null,
                avatarUrl: null,
                status: 'error',
                guildCount: 0,
                latencyMs,
                role: bot.role
              },
              guilds: [],
              error: `Discord API returned HTTP ${meRes.status} for ${bot.name}.`
            };
          }

          const me = meRes.data;
          const tag = formatDiscordTag(me);
          const avatarUrl = buildAvatarUrl(me);
          const guilds = guildsRes.ok && Array.isArray(guildsRes.data) ? guildsRes.data : [];

          return {
            bot,
            token,
            identity: {
              id: bot.id,
              name: bot.name,
              discordId: me.id,
              tag,
              avatarUrl,
              status: 'online',
              guildCount: guilds.length,
              latencyMs,
              role: bot.role
            },
            guilds,
            error: !guildsRes.ok ? `Discord API returned HTTP ${guildsRes.status} for ${bot.name} guilds.` : null
          };
        } catch (err) {
          return {
            bot,
            token,
            identity: {
              id: bot.id,
              name: bot.name,
              tag: null,
              avatarUrl: null,
              status: 'error',
              guildCount: 0,
              latencyMs: Date.now() - t0,
              role: bot.role
            },
            guilds: [],
            error: `Failed to reach Discord API for ${bot.name}.`
          };
        }
      })
    ),
    Promise.all(
      inviteItems.map(async (item) => {
        try {
          const invRes = await fetchInviteWithHealth(item.code, fallbackBotToken);
          return { item, invRes, error: null };
        } catch (err) {
          return {
            item,
            invRes: null,
            error: `Failed fetching invite "${item.code}": ${err instanceof Error ? err.message : String(err)}`
          };
        }
      })
    )
  ]);

  const botIdentities = [];
  const botGuildMap = new Map();

  for (const res of botResults) {
    botIdentities.push(res.identity);
    if (res.error) errors.push(res.error);
    if (res.identity.status !== 'online' || !res.token) continue;

    for (const g of res.guilds) {
      if (!botGuildMap.has(g.id)) {
        botGuildMap.set(g.id, {
          id: g.id,
          name: g.name,
          iconUrl: buildGuildIconUrl(g),
          detectedBots: [],
          primaryToken: res.token
        });
      }
      botGuildMap.get(g.id).detectedBots.push({
        id: res.bot.id,
        name: res.bot.name,
        tag: res.identity.tag,
        avatarUrl: res.identity.avatarUrl,
        role: res.bot.role
      });
    }
  }

  const botEntriesList = Array.from(botGuildMap.values());
  const detailedGuilds = await Promise.all(
    botEntriesList.map(async (entry) => {
      const server = {
        id: entry.id,
        name: entry.name,
        description: null,
        iconUrl: entry.iconUrl,
        bannerUrl: null,
        memberCount: null,
        onlineCount: null,
        onlineRatio: null,
        boostCount: 0,
        boostTier: 0,
        verificationLevel: null,
        ownerId: null,
        vanityUrlCode: null,
        role: botServerRoles[entry.id] || null,
        inviteUrl: null,
        inviteHealth: null,
        inspectionMode: 'bot',
        channelCounts: {
          total: 0,
          category: 0,
          text: 0,
          voice: 0,
          announcement: 0,
          forum: 0,
          stage: 0,
          media: 0,
          other: 0
        },
        channels: [],
        roles: [],
        bots: entry.detectedBots
      };

      try {
        const [gRes, chRes] = await Promise.all([
          discordGet(`/guilds/${entry.id}?with_counts=true`, entry.primaryToken),
          discordGet(`/guilds/${entry.id}/channels`, entry.primaryToken)
        ]);

        if (gRes.ok && gRes.data) {
          const gd = gRes.data;
          server.name = gd.name || server.name;
          server.description = gd.description || null;
          server.iconUrl = buildGuildIconUrl(gd) || server.iconUrl;
          server.bannerUrl = buildGuildBannerUrl(gd);
          server.memberCount = typeof gd.approximate_member_count === 'number' ? gd.approximate_member_count : null;
          server.onlineCount = typeof gd.approximate_presence_count === 'number' ? gd.approximate_presence_count : null;
          server.onlineRatio =
            server.memberCount && server.memberCount > 0 && server.onlineCount != null
              ? Math.round((server.onlineCount / server.memberCount) * 100)
              : null;
          server.boostTier = gd.premium_tier || 0;
          server.boostCount = gd.premium_subscription_count || 0;
          server.verificationLevel = VERIFICATION_LEVEL_MAP[gd.verification_level] || 'Unknown';
          server.ownerId = gd.owner_id || null;
          server.vanityUrlCode = gd.vanity_url_code || null;

          if (Array.isArray(gd.roles)) {
            server.roles = [...gd.roles]
              .sort((a, b) => (b.position || 0) - (a.position || 0))
              .map((r) => {
                const flags = parseRoleFlags(r.permissions);
                return {
                  id: r.id,
                  name: r.name,
                  colorHex: formatRoleColor(r.color),
                  position: r.position || 0,
                  hoist: Boolean(r.hoist),
                  mentionable: Boolean(r.mentionable),
                  managed: Boolean(r.managed),
                  isEveryone: r.id === entry.id || r.name === '@everyone',
                  isAdmin: flags.isAdmin,
                  isMod: flags.isMod
                };
              });
          }
        } else {
          errors.push(`Guild details returned HTTP ${gRes.status} for ${entry.id}.`);
        }

        if (chRes.ok && Array.isArray(chRes.data)) {
          const counts = {
            total: chRes.data.length,
            category: 0,
            text: 0,
            voice: 0,
            announcement: 0,
            forum: 0,
            stage: 0,
            media: 0,
            other: 0
          };
          server.channels = [...chRes.data]
            .sort((a, b) => (a.position || 0) - (b.position || 0))
            .map((ch) => {
              const type = CHANNEL_TYPE_MAP[ch.type] || 'other';
              counts[type] = (counts[type] || 0) + 1;
              return {
                id: ch.id,
                name: ch.name,
                type,
                position: ch.position || 0,
                parentId: ch.parent_id || null,
                nsfw: Boolean(ch.nsfw)
              };
            })
            .slice(0, 250);
          server.channelCounts = counts;
        } else {
          errors.push(`Channels endpoint returned HTTP ${chRes.status} for ${entry.id}.`);
        }
      } catch (err) {
        errors.push(`Failed loading guild monitor data for ${entry.id}.`);
      }

      return server;
    })
  );

  const serversById = new Map();
  for (const s of detailedGuilds) {
    serversById.set(s.id, s);
  }

  const botIdentityByKey = new Map(botIdentities.map((b) => [b.id, b]));
  const botMetaByKey = new Map(SHOWCASE_BOTS.map((b) => [b.id, b]));

  function resolveBots(botIds) {
    if (!Array.isArray(botIds) || botIds.length === 0) return [];
    const seen = new Set();
    const out = [];
    for (const rawId of botIds) {
      const botId = typeof rawId === 'string' ? rawId.trim() : '';
      if (!botId || seen.has(botId)) continue;
      seen.add(botId);
      const live = botIdentityByKey.get(botId);
      const meta = botMetaByKey.get(botId);
      if (!live && !meta) continue;
      out.push({
        id: botId,
        name: meta?.name || live?.name || botId,
        tag: live?.tag || null,
        avatarUrl: live?.avatarUrl || null,
        role: meta?.role || 'Custom Discord Bot'
      });
    }
    return out;
  }

  for (const { item, invRes, error } of inviteResults) {
    const inviteUrl = `https://discord.gg/${item.code}`;
    if (error || !invRes) {
      errors.push(error || `Invite "${item.code}" failed.`);
      serversById.set(`invite:${item.code}`, {
        id: `invite:${item.code}`,
        name: `Invite ${item.code}`,
        description: item.noteText || 'Discord invite could not be reached during the last scan.',
        iconUrl: null,
        bannerUrl: null,
        memberCount: null,
        onlineCount: null,
        onlineRatio: null,
        boostCount: 0,
        boostTier: 0,
        verificationLevel: null,
        ownerId: null,
        vanityUrlCode: null,
        role: item.roleLabel,
        inviteUrl,
        inviteHealth: {
          code: item.code,
          url: inviteUrl,
          status: 'error',
          httpStatus: 0,
          latencyMs: 0,
          channelName: null,
          expiresAt: null
        },
        inspectionMode: 'invite',
        channelCounts: { total: 0, category: 0, text: 0, voice: 0, announcement: 0, forum: 0, stage: 0, media: 0, other: 0 },
        channels: [],
        roles: [],
        bots: resolveBots(item.botIds)
      });
      continue;
    }

    const invData = invRes.data;
    const inviteHealth = {
      code: item.code,
      url: inviteUrl,
      status: invRes.ok ? 'active' : invRes.status === 404 ? 'expired' : 'error',
      httpStatus: invRes.status,
      latencyMs: invRes.latencyMs,
      channelName: invData?.channel?.name || null,
      expiresAt: invData?.expires_at || null
    };

    if (!invRes.ok || !invData?.guild) {
      errors.push(`Invite "${item.code}" returned HTTP ${invRes.status}.`);
      serversById.set(`invite:${item.code}`, {
        id: `invite:${item.code}`,
        name: `Invite ${item.code}`,
        description: item.noteText || `Discord invite check returned HTTP ${invRes.status}.`,
        iconUrl: null,
        bannerUrl: null,
        memberCount: null,
        onlineCount: null,
        onlineRatio: null,
        boostCount: 0,
        boostTier: 0,
        verificationLevel: null,
        ownerId: null,
        vanityUrlCode: null,
        role: item.roleLabel,
        inviteUrl,
        inviteHealth,
        inspectionMode: 'invite',
        channelCounts: { total: 0, category: 0, text: 0, voice: 0, announcement: 0, forum: 0, stage: 0, media: 0, other: 0 },
        channels: [],
        roles: [],
        bots: resolveBots(item.botIds)
      });
      continue;
    }

    const g = invData.guild;
    const memberCount = typeof invData.approximate_member_count === 'number' ? invData.approximate_member_count : null;
    const onlineCount = typeof invData.approximate_presence_count === 'number' ? invData.approximate_presence_count : null;
    const onlineRatio =
      memberCount && memberCount > 0 && onlineCount != null
        ? Math.round((onlineCount / memberCount) * 100)
        : null;
    const configuredBots = resolveBots(item.botIds);

    if (serversById.has(g.id)) {
      const existing = serversById.get(g.id);
      existing.role = item.roleLabel || existing.role;
      existing.inviteUrl = inviteUrl;
      existing.inviteHealth = inviteHealth;
      existing.iconUrl = existing.iconUrl || buildGuildIconUrl(g);
      existing.bannerUrl = existing.bannerUrl || buildGuildBannerUrl(g);
      existing.description = existing.description || g.description || item.noteText || null;
      existing.memberCount = existing.memberCount ?? memberCount;
      existing.onlineCount = existing.onlineCount ?? onlineCount;
      existing.onlineRatio = existing.onlineRatio ?? onlineRatio;
      const present = new Set(existing.bots.map((b) => b.id));
      for (const cb of configuredBots) {
        if (!present.has(cb.id)) {
          existing.bots.push(cb);
          present.add(cb.id);
        }
      }
    } else {
      serversById.set(g.id, {
        id: g.id,
        name: g.name,
        description: g.description || item.noteText || null,
        iconUrl: buildGuildIconUrl(g),
        bannerUrl: buildGuildBannerUrl(g),
        memberCount,
        onlineCount,
        onlineRatio,
        boostCount: typeof g.premium_subscription_count === 'number' ? g.premium_subscription_count : 0,
        boostTier: g.premium_tier || 0,
        verificationLevel: VERIFICATION_LEVEL_MAP[g.verification_level] || null,
        ownerId: null,
        vanityUrlCode: g.vanity_url_code || null,
        role: item.roleLabel,
        inviteUrl,
        inviteHealth,
        inspectionMode: 'invite',
        channelCounts: { total: 0, category: 0, text: 0, voice: 0, announcement: 0, forum: 0, stage: 0, media: 0, other: 0 },
        channels: [],
        roles: [],
        bots: configuredBots
      });
    }
  }

  const servers = Array.from(serversById.values());
  const totalMembers = servers.reduce((sum, s) => sum + (s.memberCount || 0), 0);
  const onlineMembers = servers.reduce((sum, s) => sum + (s.onlineCount || 0), 0);
  const onlineRatio = totalMembers > 0 ? Math.round((onlineMembers / totalMembers) * 100) : 0;
  const totalBoosts = servers.reduce((sum, s) => sum + (s.boostCount || 0), 0);
  const totalChannels = servers.reduce((sum, s) => sum + (s.channelCounts?.total || 0), 0);
  const totalRoles = servers.reduce((sum, s) => sum + (Array.isArray(s.roles) ? s.roles.length : 0), 0);
  const inviteServers = servers.filter((s) => s.inviteHealth);
  const activeInvites = inviteServers.filter((s) => s.inviteHealth.status === 'active').length;
  const brokenInvites = inviteServers.filter((s) => s.inviteHealth.status !== 'active').length;
  const verifiedBotsList = botIdentities.filter((b) => b.status === 'online' && typeof b.latencyMs === 'number');
  const avgBotLatencyMs =
    verifiedBotsList.length > 0
      ? Math.round(verifiedBotsList.reduce((sum, b) => sum + b.latencyMs, 0) / verifiedBotsList.length)
      : null;

  return {
    summary: {
      totalServers: servers.length,
      botConnectedServers: servers.filter((s) => s.inspectionMode === 'bot').length,
      inviteTrackedServers: servers.filter((s) => s.inspectionMode === 'invite').length,
      totalMembers,
      onlineMembers,
      onlineRatio,
      totalBoosts,
      totalChannels,
      totalRoles,
      activeInvites,
      brokenInvites,
      verifiedBots: verifiedBotsList.length,
      totalBots: botIdentities.length,
      avgBotLatencyMs
    },
    servers,
    bots: botIdentities,
    scannedAt: new Date().toISOString(),
    warnings: errors.length > 0 ? ['Some live Discord endpoints returned partial data.'] : []
  };
}

const SHOWCASE_BOT_ORDER = ['posronda-bot', 'vircy-ai', 'real-confess'];

const SHOWCASE_BOTS = [
  {
    id: 'posronda-bot',
    secretKey: 'POSRONDA_BOT_TOKEN',
    name: 'PosRondaBot',
    expectedAppId: '1519321832413724703',
    role: 'Member ID Card Creator',
    description: 'Creates custom citizen ID cards for community roleplay directly inside Discord.',
    highlights: [
      'Simple form to fill in member name, role, and details',
      'Automatically places the member profile photo on the card',
      'Generates a clean, ready-to-share community ID card'
    ]
  },
  {
    id: 'vircy-ai',
    secretKey: 'VIRCY_AI_TOKEN',
    name: 'VIRCY AI',
    expectedAppId: '1557066946376114176',
    role: 'Voice AI Companion & Music',
    description: 'An interactive AI friend that joins voice channels, chats naturally with members, and plays music together.',
    highlights: [
      'Listens and speaks directly inside Discord voice channels',
      'Remembers past conversations and reacts to shared photos',
      'Plays community music queues and creates custom images'
    ]
  },
  {
    id: 'real-confess',
    secretKey: 'REAL_CONFESS_TOKEN',
    name: 'REAL CONFESS',
    expectedAppId: '1553004590687854692',
    role: 'Anonymous Confessions & Songs',
    description: 'Lets members share anonymous thoughts, song dedications, and quick polls while keeping sender identities private.',
    highlights: [
      'Anonymous confessions, replies, and community polls',
      'Share short song clips dedicated to someone special',
      'Fun Guess Who mini-game with private owner moderation'
    ]
  }
];

function isValidToken(val) {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.length < 25) return false;
  const upper = trimmed.toUpperCase();
  return !(
    upper.includes('MASUKKAN_') ||
    upper.includes('YOUR_') ||
    upper.includes('REPLACE_WITH') ||
    upper.includes('CHANGE_ME')
  );
}

function extractInviteCode(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]+)/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[A-Za-z0-9-]{2,64}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function buildAvatarUrl(user) {
  if (!user || !user.id || !user.avatar) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'webp';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
}

function buildGuildIconUrl(guild) {
  if (!guild || !guild.id || !guild.icon) return null;
  const ext = guild.icon.startsWith('a_') ? 'gif' : 'webp';
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=128`;
}

function buildGuildBannerUrl(guild) {
  if (!guild || !guild.id) return null;
  if (guild.banner) {
    const ext = guild.banner.startsWith('a_') ? 'gif' : 'webp';
    return `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.${ext}?size=512`;
  }
  if (guild.splash) {
    return `https://cdn.discordapp.com/splashes/${guild.id}/${guild.splash}.webp?size=512`;
  }
  return null;
}

function formatDiscordTag(user) {
  if (!user || !user.username) return null;
  return user.discriminator && user.discriminator !== '0'
    ? `${user.username}#${user.discriminator}`
    : user.username;
}

async function discordGet(endpoint, token) {
  const res = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
    headers: {
      Authorization: `Bot ${token}`,
      'User-Agent': DISCORD_USER_AGENT
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { ok: res.ok, status: res.status, data };
}

async function fetchInviteServer(code, fallbackBotToken) {
  const endpoint = `${DISCORD_API_BASE}/invites/${encodeURIComponent(code)}?with_counts=true`;

  if (fallbackBotToken) {
    const authRes = await fetch(endpoint, {
      headers: {
        Authorization: `Bot ${fallbackBotToken}`,
        'User-Agent': DISCORD_USER_AGENT
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });

    if (authRes.status !== 401 && authRes.status !== 403) {
      let data = null;
      try {
        data = await authRes.json();
      } catch {
        data = null;
      }
      return { ok: authRes.ok, status: authRes.status, data };
    }
  }

  const res = await fetch(endpoint, {
    headers: {
      'User-Agent': DISCORD_USER_AGENT
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { ok: res.ok, status: res.status, data };
}

function buildStatText(botId, metrics) {
  const confessions = Number(metrics?.realConfess?.confessions || 0);
  const aiTurns = Number(metrics?.vircyAi?.totalInteractions || 0);

  if (botId === 'real-confess') {
    return confessions > 0
      ? `${confessions.toLocaleString('en-US')}+ confessions shared`
      : 'Community confession box';
  }
  if (botId === 'vircy-ai') {
    return aiTurns > 0
      ? `${aiTurns.toLocaleString('en-US')}+ AI conversations`
      : 'Voice & chat companion';
  }
  if (botId === 'posronda-bot') {
    return 'Custom member ID cards';
  }
  return 'Custom Discord Bot';
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}

async function detectLiveDiscordPortfolio(env) {
  const botEntries = SHOWCASE_BOTS.map((bot) => {
    const rawToken = env?.[bot.secretKey];
    const token = isValidToken(rawToken) ? rawToken.trim() : null;
    return { bot, token };
  });

  const fallbackBotToken = botEntries.find((entry) => entry.token)?.token || null;
  const botServerRoles =
    managedServersConfig && typeof managedServersConfig.botServerRoles === 'object' && managedServersConfig.botServerRoles
      ? managedServersConfig.botServerRoles
      : {};
  const configuredServers = Array.isArray(managedServersConfig?.servers) ? managedServersConfig.servers : [];

  const seenCodes = new Set();
  const inviteItems = [];
  const errors = [];

  for (const item of configuredServers) {
    const rawInvite = typeof item === 'string' ? item : item?.invite;
    const code = extractInviteCode(rawInvite);
    if (!code) {
      if (rawInvite) {
        errors.push('Skipped an invalid Discord invite link in managedServers.json.');
      }
      continue;
    }

    const codeKey = code.toLowerCase();
    if (seenCodes.has(codeKey)) continue;
    seenCodes.add(codeKey);

    inviteItems.push({
      code,
      roleLabel:
        typeof item === 'object' && typeof item?.role === 'string' && item.role.trim()
          ? item.role.trim()
          : 'Moderator',
      noteText:
        typeof item === 'object' && typeof item?.note === 'string' && item.note.trim()
          ? item.note.trim()
          : null,
      botIds: typeof item === 'object' && Array.isArray(item?.botIds) ? item.botIds : []
    });
  }

  // Step 1: Fetch all bot identities/guilds, invite payloads, and owner profile concurrently.
  const [botResults, inviteResults, ownerRes] = await Promise.all([
    Promise.all(
      botEntries.map(async ({ bot, token }) => {
        if (!token) {
          return {
            bot,
            token: null,
            identity: {
              botKey: bot.id,
              name: bot.name,
              apiStatus: 'unconfigured',
              discordTag: null,
              discordId: null,
              avatarUrl: null,
              guildCount: 0
            },
            guilds: [],
            error: null
          };
        }

        try {
          const [meRes, guildsRes] = await Promise.all([
            discordGet('/users/@me', token),
            discordGet('/users/@me/guilds', token)
          ]);

          if (!meRes.ok || !meRes.data) {
            return {
              bot,
              token,
              identity: {
                botKey: bot.id,
                name: bot.name,
                apiStatus: 'error',
                discordTag: null,
                discordId: null,
                avatarUrl: null,
                guildCount: 0
              },
              guilds: [],
              error: `Discord API returned HTTP ${meRes.status} for ${bot.name}.`
            };
          }

          const me = meRes.data;
          const tag = formatDiscordTag(me);
          const avatarUrl = buildAvatarUrl(me);
          const guilds = guildsRes.ok && Array.isArray(guildsRes.data) ? guildsRes.data : [];
          const guildErr = !guildsRes.ok
            ? `Discord API returned HTTP ${guildsRes.status} for ${bot.name} guilds.`
            : null;

          return {
            bot,
            token,
            identity: {
              botKey: bot.id,
              name: bot.name,
              apiStatus: 'verified',
              discordTag: tag,
              discordId: me.id,
              avatarUrl,
              guildCount: guilds.length
            },
            guilds,
            error: guildErr
          };
        } catch (err) {
          return {
            bot,
            token,
            identity: {
              botKey: bot.id,
              name: bot.name,
              apiStatus: 'error',
              discordTag: null,
              discordId: null,
              avatarUrl: null,
              guildCount: 0
            },
            guilds: [],
            error: `Failed to reach Discord API for ${bot.name}: ${err instanceof Error ? err.message : String(err)}`
          };
        }
      })
    ),
    Promise.all(
      inviteItems.map(async (item) => {
        try {
          const invRes = await fetchInviteServer(item.code, fallbackBotToken);
          return { item, invRes, error: null };
        } catch (err) {
          return {
            item,
            invRes: null,
            error: `Failed fetching invite "${item.code}": ${err instanceof Error ? err.message : String(err)}`
          };
        }
      })
    ),
    fallbackBotToken
      ? discordGet(`/users/${OWNER_DISCORD_ID}`, fallbackBotToken).catch(() => null)
      : Promise.resolve(null)
  ]);

  const botIdentities = [];
  const guildMap = new Map();

  for (const res of botResults) {
    botIdentities.push(res.identity);
    if (res.error) errors.push(res.error);

    if (res.identity.apiStatus !== 'verified' || !res.token) continue;

    for (const g of res.guilds) {
      if (!guildMap.has(g.id)) {
        guildMap.set(g.id, {
          id: g.id,
          name: g.name,
          iconUrl: buildGuildIconUrl(g),
          detectedBots: [],
          primaryToken: res.token
        });
      }
      guildMap.get(g.id).detectedBots.push({
        botKey: res.bot.id,
        name: res.bot.name,
        discordId: res.identity.discordId,
        tag: res.identity.discordTag,
        avatarUrl: res.identity.avatarUrl
      });
    }
  }

  // Step 2: Fetch guild counts/banners for bot-detected guilds concurrently (skipping /channels).
  const discoveredEntries = Array.from(guildMap.values());
  const guildDetailsList = await Promise.all(
    discoveredEntries.map(async (entry) => {
      const detail = {
        id: entry.id,
        name: entry.name,
        iconUrl: entry.iconUrl,
        bannerUrl: null,
        description: null,
        approximateMemberCount: null,
        approximatePresenceCount: null,
        boostTier: 0,
        boostCount: 0,
        role: botServerRoles[entry.id] || null,
        inviteUrl: null,
        detectedBots: entry.detectedBots
      };

      try {
        const gRes = await discordGet(`/guilds/${entry.id}?with_counts=true`, entry.primaryToken);
        if (gRes.ok && gRes.data) {
          const gd = gRes.data;
          detail.name = gd.name || detail.name;
          detail.iconUrl = buildGuildIconUrl(gd) || detail.iconUrl;
          detail.bannerUrl = buildGuildBannerUrl(gd);
          detail.description = gd.description || null;
          detail.approximateMemberCount =
            typeof gd.approximate_member_count === 'number' ? gd.approximate_member_count : null;
          detail.approximatePresenceCount =
            typeof gd.approximate_presence_count === 'number' ? gd.approximate_presence_count : null;
          detail.boostTier = gd.premium_tier || 0;
          detail.boostCount = gd.premium_subscription_count || 0;
        } else {
          errors.push(`Discord API returned HTTP ${gRes.status} for guild ${entry.id}.`);
        }
      } catch (err) {
        errors.push(`Failed fetching details for guild ${entry.id}: ${err instanceof Error ? err.message : String(err)}`);
      }

      return detail;
    })
  );

  const guildsById = new Map();
  for (const detail of guildDetailsList) {
    guildsById.set(detail.id, detail);
  }

  const botIdentityByKey = new Map(botIdentities.map((b) => [b.botKey, b]));
  const botMetaByKey = new Map(SHOWCASE_BOTS.map((b) => [b.id, b]));

  function resolveConfiguredBots(botIds) {
    if (!Array.isArray(botIds) || botIds.length === 0) return [];
    const seen = new Set();
    const resolved = [];

    for (const rawId of botIds) {
      const botId = typeof rawId === 'string' ? rawId.trim() : '';
      if (!botId || seen.has(botId)) continue;
      seen.add(botId);

      const live = botIdentityByKey.get(botId);
      const meta = botMetaByKey.get(botId);
      if (!live && !meta) continue;

      resolved.push({
        botKey: botId,
        name: meta?.name || live?.name || botId,
        discordId: live?.discordId || meta?.expectedAppId || null,
        tag: live?.discordTag || null,
        avatarUrl: live?.avatarUrl || null
      });
    }

    return resolved;
  }

  // Step 3: Merge invite-configured servers in managedServers.json order.
  for (const { item, invRes, error } of inviteResults) {
    if (error) {
      errors.push(error);
      continue;
    }

    if (!invRes || !invRes.ok || !invRes.data || !invRes.data.guild) {
      errors.push(`Invite "${item.code}" could not be loaded (HTTP ${invRes?.status ?? 'unknown'}).`);
      continue;
    }

    const invData = invRes.data;
    const g = invData.guild;
    const iconUrl = buildGuildIconUrl(g);
    const bannerUrl = buildGuildBannerUrl(g);
    const memberCount =
      typeof invData.approximate_member_count === 'number' ? invData.approximate_member_count : null;
    const onlineCount =
      typeof invData.approximate_presence_count === 'number' ? invData.approximate_presence_count : null;
    const boostCount = typeof g.premium_subscription_count === 'number' ? g.premium_subscription_count : 0;
    const inviteUrl = `https://discord.gg/${item.code}`;
    const configuredBots = resolveConfiguredBots(item.botIds);

    if (guildsById.has(g.id)) {
      const existing = guildsById.get(g.id);
      existing.role = item.roleLabel || existing.role;
      existing.inviteUrl = inviteUrl;
      existing.iconUrl = existing.iconUrl || iconUrl;
      existing.bannerUrl = existing.bannerUrl || bannerUrl;
      existing.description = existing.description || g.description || item.noteText || null;
      existing.approximateMemberCount = existing.approximateMemberCount ?? memberCount;
      existing.approximatePresenceCount = existing.approximatePresenceCount ?? onlineCount;
      existing.boostCount = existing.boostCount || boostCount;

      const presentKeys = new Set(existing.detectedBots.map((b) => b.botKey));
      for (const cb of configuredBots) {
        if (!presentKeys.has(cb.botKey)) {
          existing.detectedBots.push(cb);
          presentKeys.add(cb.botKey);
        }
      }
    } else {
      guildsById.set(g.id, {
        id: g.id,
        name: g.name,
        iconUrl,
        bannerUrl,
        description: g.description || item.noteText || null,
        approximateMemberCount: memberCount,
        approximatePresenceCount: onlineCount,
        boostTier: 0,
        boostCount,
        role: item.roleLabel,
        inviteUrl,
        detectedBots: configuredBots
      });
    }
  }

  const servers = Array.from(guildsById.values()).map((guild) => ({
    id: guild.id,
    name: guild.name,
    description: guild.description || null,
    iconUrl: guild.iconUrl || null,
    bannerUrl: guild.bannerUrl || null,
    memberCount: typeof guild.approximateMemberCount === 'number' ? guild.approximateMemberCount : null,
    onlineCount: typeof guild.approximatePresenceCount === 'number' ? guild.approximatePresenceCount : null,
    boostCount: guild.boostCount || 0,
    boostTier: guild.boostTier || 0,
    role: guild.role || null,
    inviteUrl: guild.inviteUrl || null,
    bots: (guild.detectedBots || []).map((db) => {
      const meta = botMetaByKey.get(db.botKey);
      return {
        id: db.botKey,
        name: meta?.name || db.name,
        tag: db.tag || null,
        avatarUrl: db.avatarUrl || null,
        role: meta?.role || 'Custom Discord Bot',
        creator: 'Bivolax'
      };
    })
  }));

  const bots = SHOWCASE_BOT_ORDER.map((id) => botMetaByKey.get(id))
    .filter(Boolean)
    .map((meta) => {
      const live = botIdentityByKey.get(meta.id);
      const listedCount = servers.filter((s) => s.bots.some((sb) => sb.id === meta.id)).length;
      const apiGuildCount = typeof live?.guildCount === 'number' ? live.guildCount : 0;

      return {
        id: meta.id,
        name: meta.name,
        tag: live?.discordTag || null,
        avatarUrl: live?.avatarUrl || null,
        guildCount: Math.max(apiGuildCount, listedCount),
        verified: live?.apiStatus === 'verified',
        role: meta.role,
        description: meta.description,
        highlights: meta.highlights,
        statText: buildStatText(meta.id, metricsFallback),
        creator: 'Bivolax'
      };
    });

  const uploadedTracks = Number(metricsFallback?.robloxAudio?.uploadedTracks || 0);
  const robloxSystems = [
    {
      id: 'roblox-audio-uploader',
      name: 'Roblox Audio Studio Uploader',
      icon: 'music',
      platform: 'Windows & Android',
      role: 'Batch Audio Uploader for Roblox Creators',
      description: 'A studio app for Windows and Android that prepares and uploads dozens of songs directly to Roblox in minutes without manual hassle.',
      highlights: [
        'Upload entire folders, audio files, or music links in one batch',
        'Built-in speed, volume safety, preview player, and duplicate protection',
        'Auto-renames queues and exports ready-to-use Roblox audio lists'
      ],
      statusLabel: 'Windows & Android App',
      statText:
        uploadedTracks > 0
          ? `${uploadedTracks.toLocaleString('en-US')}+ tracks processed`
          : 'Batch studio workflow',
      creator: 'Bivolax'
    },
    {
      id: 'roblox-security-lab',
      name: 'Roblox Security Lab',
      icon: 'shield',
      platform: 'Windows Desktop',
      role: 'Authorized Game Security & Audit Workbench',
      description: 'A defensive desktop security workbench for game owners to test game safety, catch vulnerabilities early, and verify fixes cleanly.',
      highlights: [
        'Audits game economy, permissions, chat safety, and spam limits',
        'Captures visual evidence and checks before-and-after fixes',
        'Exports client-ready security reports across 15 built-in tools'
      ],
      statusLabel: 'Authorized Defensive Audits',
      statText: '15 security modules',
      creator: 'Bivolax'
    }
  ];

  const totalMembers = servers.reduce((sum, s) => sum + (s.memberCount || 0), 0);
  const onlineMembers = servers.reduce((sum, s) => sum + (s.onlineCount || 0), 0);
  const verifiedLiveBots = bots.filter((b) => b.verified);
  const customBots = verifiedLiveBots.length > 0 ? verifiedLiveBots.length : bots.length;
  const scannedAt = new Date().toISOString();

  const ownerData = ownerRes?.ok && ownerRes.data?.id ? ownerRes.data : null;
  const ownerId = ownerData?.id || OWNER_DISCORD_ID;
  const clanTag = ownerData?.clan?.identity_enabled && ownerData?.clan?.tag ? ownerData.clan.tag : null;
  const clanBadgeUrl =
    clanTag && ownerData?.clan?.identity_guild_id && ownerData?.clan?.badge
      ? `https://cdn.discordapp.com/clan-badges/${ownerData.clan.identity_guild_id}/${ownerData.clan.badge}.png?size=32`
      : null;
  const ownerAvatarUrl = ownerData
    ? ownerData.avatar
      ? `https://cdn.discordapp.com/avatars/${ownerData.id}/${ownerData.avatar}.${String(ownerData.avatar).startsWith('a_') ? 'gif' : 'webp'}?size=256`
      : defaultDiscordAvatarUrl(ownerData.id)
    : null;
  const ownerBannerUrl = ownerData?.banner
    ? `https://cdn.discordapp.com/banners/${ownerData.id}/${ownerData.banner}.${String(ownerData.banner).startsWith('a_') ? 'gif' : 'webp'}?size=512`
    : null;
  let ownerCreatedAt = null;
  try {
    const discordEpoch = 1420070400000n;
    const ms = Number((BigInt(ownerId) >> 22n) + discordEpoch);
    if (Number.isFinite(ms) && ms > 0) ownerCreatedAt = new Date(ms).toISOString();
  } catch {}
  const discordProfile = {
    id: ownerId,
    username: ownerData?.username || 'bivolax',
    displayName: ownerData?.global_name || ownerData?.username || 'Bivolax',
    avatarUrl: ownerAvatarUrl,
    bannerUrl: ownerBannerUrl,
    bannerColor: ownerData?.banner_color || null,
    createdAt: ownerCreatedAt,
    clanTag,
    clanBadgeUrl,
    profileUrl: `https://discord.com/users/${ownerId}`
  };

  const payload = {
    profile: {
      name: 'Bivolax',
      handle: 'Bivolax',
      location: 'Indonesia',
      discord: discordProfile,
      contactLinks: [
        { label: 'Discord: @bivolax', url: 'https://discord.com/users/740221383925039164', external: true }
      ]
    },
    summary: {
      managedServers: servers.length,
      totalMembers,
      onlineMembers,
      customBots,
      robloxSystems: robloxSystems.length,
      totalSystems: customBots + robloxSystems.length,
      confessions: Number(metricsFallback?.realConfess?.confessions || 0),
      aiInteractions: Number(metricsFallback?.vircyAi?.totalInteractions || 0),
      songClips: Number(metricsFallback?.realConfess?.songDedications || 0),
      robloxAudioUploads: uploadedTracks
    },
    servers,
    bots,
    robloxSystems,
    scannedAt,
    lastUpdated: metricsFallback?.capturedAt || scannedAt,
    warnings: errors.length > 0 ? ['Some live Discord details are temporarily unavailable.'] : []
  };

  return { payload, errors };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      if (url.pathname === '/api/public/portfolio') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
            Allow: 'GET, HEAD'
          });
        }

        const wantsRefresh =
          url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
        const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
        const cacheKey = new Request(new URL('/api/public/portfolio', url.origin).toString(), {
          method: 'GET'
        });

        if (!wantsRefresh && cache) {
          try {
            const cached = await cache.match(cacheKey);
            if (cached) {
              return cached;
            }
          } catch {
            // Proceed to live fetch when cache lookup fails.
          }
        }

        const { payload, errors } = await detectLiveDiscordPortfolio(env);

        if (errors.length > 0) {
          console.error(
            JSON.stringify({
              message: 'discord_partial_error',
              count: errors.length,
              errors
            })
          );
        }

        const cacheable = !wantsRefresh && errors.length === 0;
        const publicCacheHeader = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
        const response = jsonResponse(payload, 200, {
          'Cache-Control': cacheable ? publicCacheHeader : 'no-store'
        });

        if (cache && errors.length === 0) {
          const cachedResponse = wantsRefresh
            ? jsonResponse(payload, 200, { 'Cache-Control': publicCacheHeader })
            : response.clone();
          ctx.waitUntil(cache.put(cacheKey, cachedResponse).catch(() => {}));
        }

        if (request.method === 'HEAD') {
          return new Response(null, { status: response.status, headers: response.headers });
        }

        return response;
      }

      if (url.pathname === '/api/admin/session') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'GET, HEAD' });
        }
        const configured = Boolean(
          typeof env?.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.trim().length >= 8 &&
          typeof env?.ADMIN_SESSION_SECRET === 'string' && env.ADMIN_SESSION_SECRET.trim().length >= 32
        );
        const authenticated = configured ? await isAdminAuthenticated(request, env) : false;
        return adminJsonResponse(
          authenticated ? { authenticated: true, user: 'Bivolax' } : { authenticated: false, configured }
        );
      }

      if (url.pathname === '/api/admin/login') {
        if (request.method !== 'POST') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        }
        const expectedPassword = typeof env?.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD.trim() : '';
        const sessionSecret = typeof env?.ADMIN_SESSION_SECRET === 'string' ? env.ADMIN_SESSION_SECRET.trim() : '';
        if (!expectedPassword || !sessionSecret) {
          return adminJsonResponse({ ok: false, error: 'Admin access is not configured yet.' }, 503);
        }

        let body = null;
        try {
          body = await request.json();
        } catch {
          return adminJsonResponse({ ok: false, error: 'Invalid request body.' }, 400);
        }

        const providedPassword = typeof body?.password === 'string' ? body.password : '';
        const matches = await timingSafeStringEqual(providedPassword, expectedPassword);
        if (!matches) {
          await sleepMs(350);
          return adminJsonResponse({ ok: false, error: 'Incorrect password.' }, 401);
        }

        const token = await signSessionToken(sessionSecret);
        const isHttps = url.protocol === 'https:';
        return adminJsonResponse(
          { ok: true, authenticated: true },
          200,
          { 'Set-Cookie': buildSessionCookie(token, SESSION_TTL_SECONDS, isHttps) }
        );
      }

      if (url.pathname === '/api/admin/logout') {
        if (request.method !== 'POST') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        }
        const isHttps = url.protocol === 'https:';
        return adminJsonResponse(
          { ok: true },
          200,
          { 'Set-Cookie': buildSessionCookie('', 0, isHttps) }
        );
      }

      if (url.pathname === '/api/admin/monitor') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'GET, HEAD' });
        }
        const authed = await isAdminAuthenticated(request, env);
        if (!authed) {
          return adminJsonResponse({ ok: false, error: 'Authentication required.' }, 401);
        }
        const data = await detectAdminMonitorData(env);
        return adminJsonResponse({ ok: true, ...data });
      }

      if (url.pathname === '/api/admin/sync') {
        if (request.method !== 'POST') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        }
        const authorized = await isSyncAuthorized(request, env);
        if (!authorized) {
          return adminJsonResponse({ ok: false, error: 'Authentication required.' }, 401);
        }
        return handleAdminSync(request, env);
      }

      if (url.pathname === '/api/admin/confessions') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'GET, HEAD' });
        }
        const authed = await isAdminAuthenticated(request, env);
        if (!authed) {
          return adminJsonResponse({ ok: false, error: 'Authentication required.' }, 401);
        }
        return handleAdminConfessions(url, env);
      }

      if (url.pathname === '/api/admin/vircy/probe') {
        if (request.method !== 'POST') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        }
        const authed = await isAdminAuthenticated(request, env);
        if (!authed) {
          return adminJsonResponse({ ok: false, error: 'Authentication required.' }, 401);
        }
        return handleAdminVircyBurstProbe(env);
      }

      if (url.pathname === '/api/admin/vircy/health' || url.pathname === '/api/admin/vircy') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return adminJsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'GET, HEAD' });
        }
        const authed = await isAdminAuthenticated(request, env);
        if (!authed) {
          return adminJsonResponse({ ok: false, error: 'Authentication required.' }, 401);
        }
        return handleAdminVircyHealth(url, env);
      }

      if (url.pathname === '/api/discord/interactions') {
        if (request.method !== 'POST') {
          return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        }
        return handleDiscordInteraction(request, env, ctx);
      }

      if (url.pathname.startsWith('/api/')) {
        return jsonResponse({ ok: false, error: 'API endpoint not found.' }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(
        JSON.stringify({
          message: 'unhandled_worker_error',
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err)
        })
      );
      return jsonResponse({ error: 'Unable to load live Discord communities right now.' }, 500);
    }
  }
};
