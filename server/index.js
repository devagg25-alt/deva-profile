const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');

const { getPublicBotCatalog } = require('./config/botsRegistry');
const { getTelemetryMetrics } = require('./services/metricsReader');
const { detectDiscordServers } = require('./services/discordDetector');

const app = express();
const PORT = Number(process.env.PORT || 3001);

const REFRESH_COOLDOWN_MS = 5000;
let lastManualRefreshAt = 0;

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Security headers for browser safety
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const SHOWCASE_BOT_ORDER = ['posronda-bot', 'vircy-ai', 'real-confess'];

function buildStatText(botId, telemetry) {
  const confessions = telemetry?.realConfess?.confessions || 0;
  const aiTurns = telemetry?.vircyAi?.totalInteractions || 0;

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

// ==================== OPEN PUBLIC SHOWCASE API ====================
// Live Discord servers & custom bots only: no tokens, no owner IDs,
// no private channel lists, no file paths, no PIDs, no login endpoints.
app.get('/api/public/portfolio', async (req, res) => {
  try {
    const wantsRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    let forceRefresh = false;

    if (wantsRefresh) {
      const now = Date.now();
      if (now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS) {
        forceRefresh = true;
        lastManualRefreshAt = now;
      }
    }

    const [discord, telemetry] = await Promise.all([
      detectDiscordServers({ forceRefresh }),
      Promise.resolve().then(() => getTelemetryMetrics())
    ]);

    const catalog = getPublicBotCatalog();
    const catalogById = new Map(catalog.map(b => [b.id, b]));
    const discordBotById = new Map((discord.bots || []).map(b => [b.botKey, b]));

    const servers = (discord.guilds || []).map(guild => ({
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
      bots: (guild.detectedBots || []).map(db => {
        const meta = catalogById.get(db.botKey);
        return {
          id: db.botKey,
          name: meta?.name || db.name,
          tag: db.tag || null,
          avatarUrl: db.avatarUrl || null,
          role: meta?.publicRole || meta?.role || 'Custom Discord Bot',
          creator: 'Deva Taufik Pratama'
        };
      })
    }));

    const bots = SHOWCASE_BOT_ORDER
      .map(id => catalogById.get(id))
      .filter(Boolean)
      .map(meta => {
        const live = discordBotById.get(meta.id);
        const listedCount = servers.filter(s => s.bots.some(sb => sb.id === meta.id)).length;
        const apiGuildCount = typeof live?.guildCount === 'number' ? live.guildCount : 0;
        return {
          id: meta.id,
          name: meta.name,
          tag: live?.discordTag || null,
          avatarUrl: live?.avatarUrl || null,
          guildCount: Math.max(apiGuildCount, listedCount),
          verified: live?.apiStatus === 'verified',
          role: meta.publicRole || meta.role,
          description: meta.publicDescription || meta.description,
          highlights: meta.publicHighlights || meta.features.slice(0, 3),
          statText: buildStatText(meta.id, telemetry),
          creator: 'Deva Taufik Pratama'
        };
      });

    const uploadedTracks = telemetry?.robloxAudio?.uploadedTracks || 0;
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
        statText: uploadedTracks > 0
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
    const verifiedLiveBots = bots.filter(b => b.verified);
    const customBots = verifiedLiveBots.length > 0 ? verifiedLiveBots.length : bots.length;

    return res.json({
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
        confessions: telemetry.realConfess.confessions || 0,
        aiInteractions: telemetry.vircyAi.totalInteractions || 0,
        songClips: telemetry.realConfess.songDedications || 0,
        robloxAudioUploads: uploadedTracks
      },
      servers,
      bots,
      robloxSystems,
      scannedAt: discord.scannedAt,
      lastUpdated: telemetry.lastUpdated,
      warnings: Array.isArray(discord.errors) && discord.errors.length > 0
        ? ['Some live Discord details are temporarily unavailable.']
        : []
    });
  } catch (err) {
    console.error('Public portfolio error:', err);
    return res.status(500).json({ error: 'Unable to load live Discord communities right now.' });
  }
});

// Unknown API routes return 404 JSON
app.use('/api/*', (_req, res) => {
  return res.status(404).json({ ok: false, error: 'API endpoint not found.' });
});

// Serve built Vite frontend
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.status(503).send('Frontend build not found. Run npm.cmd run build first.');
  });
}

app.listen(PORT, () => {
  console.log(`Deva Profile Discord Showcase listening on http://localhost:${PORT}`);
});
