import managedServersConfig from '../server/config/managedServers.json';
import metricsFallback from '../server/config/metricsFallback.json';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_USER_AGENT = 'DiscordBot (https://deva-profile.workers.dev, 1.0)';
const FETCH_TIMEOUT_MS = 7000;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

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
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
}

function buildGuildIconUrl(guild) {
  if (!guild || !guild.id || !guild.icon) return null;
  const ext = guild.icon.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=512`;
}

function buildGuildBannerUrl(guild) {
  if (!guild || !guild.id) return null;
  if (guild.banner) {
    const ext = guild.banner.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.${ext}?size=1024`;
  }
  if (guild.splash) {
    return `https://cdn.discordapp.com/splashes/${guild.id}/${guild.splash}.png?size=1024`;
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
  return 'Built by Deva';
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

  // Step 1: Fetch all bot identities/guilds and all invite payloads concurrently.
  const [botResults, inviteResults] = await Promise.all([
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
    )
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
        creator: 'Deva Taufik Pratama'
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
        creator: 'Deva Taufik Pratama'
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
      creator: 'Deva Taufik Pratama'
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
      creator: 'Deva Taufik Pratama'
    }
  ];

  const totalMembers = servers.reduce((sum, s) => sum + (s.memberCount || 0), 0);
  const onlineMembers = servers.reduce((sum, s) => sum + (s.onlineCount || 0), 0);
  const verifiedLiveBots = bots.filter((b) => b.verified);
  const customBots = verifiedLiveBots.length > 0 ? verifiedLiveBots.length : bots.length;
  const scannedAt = new Date().toISOString();

  const payload = {
    profile: {
      name: 'Deva Taufik Pratama',
      handle: 'Deva Profile',
      location: 'Indonesia',
      contactLinks: [
        { label: 'devagg25@gmail.com', url: 'mailto:devagg25@gmail.com', external: false },
        { label: 'WhatsApp: 083164415263', url: 'https://wa.me/6283164415263', external: true }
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
        const response = jsonResponse(payload, 200, {
          'Cache-Control': cacheable ? 'public, max-age=30, stale-while-revalidate=60' : 'no-store'
        });

        if (cacheable && cache) {
          ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
        }

        if (request.method === 'HEAD') {
          return new Response(null, { status: response.status, headers: response.headers });
        }

        return response;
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
