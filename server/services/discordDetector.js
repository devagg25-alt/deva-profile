const fs = require('fs');
const path = require('path');
const { BOTS_REGISTRY, getBotTokenInternal, getBotEnvStatus } = require('../config/botsRegistry');

const MANAGED_SERVERS_PATH = path.join(__dirname, '..', 'config', 'managedServers.json');
const CACHE_TTL_MS = 30 * 1000;
let cachedResult = null;
let cachedAt = 0;
let cachedConfigMtimeMs = -1;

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

function readManagedServersConfig() {
  try {
    if (!fs.existsSync(MANAGED_SERVERS_PATH)) {
      return { servers: [], botServerRoles: {}, mtimeMs: 0 };
    }
    const stat = fs.statSync(MANAGED_SERVERS_PATH);
    const parsed = JSON.parse(fs.readFileSync(MANAGED_SERVERS_PATH, 'utf8'));
    return {
      servers: Array.isArray(parsed.servers) ? parsed.servers : [],
      botServerRoles: parsed.botServerRoles && typeof parsed.botServerRoles === 'object' ? parsed.botServerRoles : {},
      mtimeMs: stat.mtimeMs
    };
  } catch {
    return { servers: [], botServerRoles: {}, mtimeMs: -1 };
  }
}

async function fetchInviteServer(code) {
  const res = await fetch(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`, {
    signal: AbortSignal.timeout(7000)
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { ok: res.ok, status: res.status, data };
}

const CHANNEL_TYPE_MAP = {
  0: 'text',
  2: 'voice',
  4: 'category',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
  16: 'media'
};

function buildAvatarUrl(user) {
  if (!user || !user.id) return null;
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'webp';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  return null;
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

async function discordGet(endpoint, token) {
  const res = await fetch(`https://discord.com/api/v10${endpoint}`, {
    headers: { Authorization: `Bot ${token}` },
    signal: AbortSignal.timeout(7000)
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { ok: res.ok, status: res.status, data };
}

async function detectDiscordServers({ forceRefresh = false } = {}) {
  const config = readManagedServersConfig();
  const cacheValid =
    !forceRefresh &&
    cachedResult &&
    Date.now() - cachedAt < CACHE_TTL_MS &&
    config.mtimeMs === cachedConfigMtimeMs;

  if (cacheValid) {
    return { ...cachedResult, fromCache: true };
  }

  const botIdentities = [];
  const guildMap = new Map();
  const errors = [];

  for (const bot of BOTS_REGISTRY) {
    if (bot.category !== 'discord-live' && bot.category !== 'discord-repo') continue;

    const envStatus = getBotEnvStatus(bot);
    const token = getBotTokenInternal(bot);

    if (!token) {
      botIdentities.push({
        botKey: bot.id,
        name: bot.name,
        category: bot.category,
        tokenStatus: envStatus.tokenStatus,
        apiStatus: 'unconfigured',
        discordTag: null,
        discordId: null,
        avatarUrl: null,
        guildCount: 0
      });
      continue;
    }

    try {
      const [meRes, guildsRes] = await Promise.all([
        discordGet('/users/@me', token),
        discordGet('/users/@me/guilds', token)
      ]);

      if (!meRes.ok) {
        const msg = `Discord API returned HTTP ${meRes.status} for ${bot.name}.`;
        errors.push(msg);
        botIdentities.push({
          botKey: bot.id,
          name: bot.name,
          category: bot.category,
          tokenStatus: 'configured',
          apiStatus: 'error',
          error: `HTTP ${meRes.status}`,
          discordTag: null,
          discordId: null,
          avatarUrl: null,
          guildCount: 0
        });
        continue;
      }

      const me = meRes.data;
      const tag = me.discriminator && me.discriminator !== '0'
        ? `${me.username}#${me.discriminator}`
        : me.username;
      const avatarUrl = buildAvatarUrl(me);
      const guilds = guildsRes.ok && Array.isArray(guildsRes.data) ? guildsRes.data : [];

      botIdentities.push({
        botKey: bot.id,
        name: bot.name,
        category: bot.category,
        tokenStatus: 'configured',
        apiStatus: 'verified',
        discordTag: tag,
        discordId: me.id,
        avatarUrl,
        guildCount: guilds.length
      });

      for (const g of guilds) {
        if (!guildMap.has(g.id)) {
          guildMap.set(g.id, {
            id: g.id,
            name: g.name,
            iconUrl: buildGuildIconUrl(g),
            detectedBots: [],
            primaryToken: token
          });
        }
        guildMap.get(g.id).detectedBots.push({
          botKey: bot.id,
          name: bot.name,
          discordId: me.id,
          tag,
          avatarUrl
        });
      }
    } catch (err) {
      const msg = `Failed to reach Discord API for ${bot.name}: ${err.message}`;
      errors.push(msg);
      botIdentities.push({
        botKey: bot.id,
        name: bot.name,
        category: bot.category,
        tokenStatus: 'configured',
        apiStatus: 'error',
        error: err.message,
        discordTag: null,
        discordId: null,
        avatarUrl: null,
        guildCount: 0
      });
    }
  }

  const guildsById = new Map();
  for (const entry of guildMap.values()) {
    const token = entry.primaryToken;
    let detail = {
      id: entry.id,
      name: entry.name,
      iconUrl: entry.iconUrl,
      bannerUrl: null,
      description: null,
      approximateMemberCount: null,
      approximatePresenceCount: null,
      boostTier: 0,
      boostCount: 0,
      rolesCount: 0,
      ownerId: null,
      role: config.botServerRoles[entry.id] || null,
      inviteUrl: null,
      channelCounts: { text: 0, voice: 0, category: 0, announcement: 0, forum: 0, stage: 0, other: 0, total: 0 },
      channels: [],
      detectedBots: entry.detectedBots
    };

    try {
      const [gRes, chRes] = await Promise.all([
        discordGet(`/guilds/${entry.id}?with_counts=true`, token),
        discordGet(`/guilds/${entry.id}/channels`, token)
      ]);

      if (gRes.ok && gRes.data) {
        const gd = gRes.data;
        detail.name = gd.name || detail.name;
        detail.iconUrl = buildGuildIconUrl(gd) || detail.iconUrl;
        detail.bannerUrl = buildGuildBannerUrl(gd);
        detail.description = gd.description || null;
        detail.approximateMemberCount = typeof gd.approximate_member_count === 'number' ? gd.approximate_member_count : null;
        detail.approximatePresenceCount = typeof gd.approximate_presence_count === 'number' ? gd.approximate_presence_count : null;
        detail.boostTier = gd.premium_tier || 0;
        detail.boostCount = gd.premium_subscription_count || 0;
        detail.rolesCount = Array.isArray(gd.roles) ? gd.roles.length : 0;
        detail.ownerId = gd.owner_id || null;
      }

      if (chRes.ok && Array.isArray(chRes.data)) {
        const counts = { text: 0, voice: 0, category: 0, announcement: 0, forum: 0, stage: 0, other: 0, total: chRes.data.length };
        const channels = chRes.data
          .map(ch => {
            const typeName = CHANNEL_TYPE_MAP[ch.type] || 'other';
            counts[typeName] = (counts[typeName] || 0) + 1;
            return {
              id: ch.id,
              name: ch.name,
              type: typeName,
              position: ch.position || 0,
              parentId: ch.parent_id || null
            };
          })
          .sort((a, b) => a.position - b.position);
        detail.channelCounts = counts;
        detail.channels = channels;
      }
    } catch (err) {
      errors.push(`Failed fetching details for guild ${entry.id}: ${err.message}`);
    }

    guildsById.set(detail.id, detail);
  }

  // Lookup maps so invite-configured servers can attach bots built by Deva
  const botIdentityByKey = new Map(botIdentities.map(b => [b.botKey, b]));
  const botMetaByKey = new Map(BOTS_REGISTRY.map(b => [b.id, b]));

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

  // Merge servers configured via public Discord invite links (e.g. servers where Deva is Moderator)
  const seenCodes = new Set();
  for (const item of config.servers) {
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

    const roleLabel = typeof item === 'object' && typeof item?.role === 'string' && item.role.trim()
      ? item.role.trim()
      : 'Moderator';
    const noteText = typeof item === 'object' && typeof item?.note === 'string' && item.note.trim()
      ? item.note.trim()
      : null;
    const configuredBots = resolveConfiguredBots(typeof item === 'object' ? item?.botIds : []);

    try {
      const invRes = await fetchInviteServer(code);
      if (!invRes.ok || !invRes.data || !invRes.data.guild) {
        errors.push(`Invite "${code}" could not be loaded (HTTP ${invRes.status}).`);
        continue;
      }

      const invData = invRes.data;
      const g = invData.guild;
      const iconUrl = buildGuildIconUrl(g);
      const bannerUrl = buildGuildBannerUrl(g);
      const memberCount = typeof invData.approximate_member_count === 'number' ? invData.approximate_member_count : null;
      const onlineCount = typeof invData.approximate_presence_count === 'number' ? invData.approximate_presence_count : null;
      const boostCount = typeof g.premium_subscription_count === 'number' ? g.premium_subscription_count : 0;
      const inviteUrl = `https://discord.gg/${code}`;

      if (guildsById.has(g.id)) {
        const existing = guildsById.get(g.id);
        existing.role = roleLabel || existing.role;
        existing.inviteUrl = inviteUrl;
        existing.iconUrl = existing.iconUrl || iconUrl;
        existing.bannerUrl = existing.bannerUrl || bannerUrl;
        existing.description = existing.description || g.description || noteText || null;
        existing.approximateMemberCount = existing.approximateMemberCount ?? memberCount;
        existing.approximatePresenceCount = existing.approximatePresenceCount ?? onlineCount;
        existing.boostCount = existing.boostCount || boostCount;
        const presentKeys = new Set(existing.detectedBots.map(b => b.botKey));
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
          description: g.description || noteText || null,
          approximateMemberCount: memberCount,
          approximatePresenceCount: onlineCount,
          boostTier: 0,
          boostCount,
          rolesCount: 0,
          ownerId: null,
          role: roleLabel,
          inviteUrl,
          channelCounts: { text: 0, voice: 0, category: 0, announcement: 0, forum: 0, stage: 0, other: 0, total: 0 },
          channels: [],
          detectedBots: configuredBots
        });
      }
    } catch (err) {
      errors.push(`Failed fetching invite "${code}": ${err.message}`);
    }
  }

  const guilds = Array.from(guildsById.values());

  cachedResult = {
    guilds,
    bots: botIdentities,
    errors,
    scannedAt: new Date().toISOString(),
    fromCache: false
  };
  cachedAt = Date.now();
  cachedConfigMtimeMs = config.mtimeMs;
  return cachedResult;
}

module.exports = {
  detectDiscordServers,
  extractInviteCode,
  readManagedServersConfig
};
