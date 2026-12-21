const fs = require('fs');
const path = require('path');

const BOTS_REGISTRY = [
  {
    id: 'real-confess',
    name: 'REAL CONFESS',
    category: 'discord-live',
    role: 'Anonymous Confession & Audio Dedication',
    runtime: 'node',
    runtimeLabel: 'Node.js',
    stack: ['discord.js v14', 'better-sqlite3', 'FFmpeg', 'play-dl', 'ytdl-core'],
    dir: 'C:\\Users\\devai\\Downloads\\BOT DISCORD',
    envFile: '.env',
    tokenKey: 'DISCORD_TOKEN',
    entry: 'src/index.js',
    startArgs: ['src\\index.js'],
    logFile: 'data/bot.log',
    expectedAppId: '1553004590687854692',
    processPatterns: ['BOT DISCORD', 'src\\index.js', 'src/index.js'],
    parentPatterns: ['BOT DISCORD', 'src\\index.js', 'src/index.js'],
    description: 'Anonymous confession box with owner-only audit logs, FFmpeg song clip previews (5 to 60s), polls, replies, profile zoom, and a member guessing game.',
    publicRole: 'Anonymous Confessions & Songs',
    publicDescription: 'Lets members share anonymous thoughts, song dedications, and quick polls while keeping sender identities private.',
    publicHighlights: [
      'Anonymous confessions, replies, and community polls',
      'Share short song clips dedicated to someone special',
      'Fun Guess Who mini-game with private owner moderation'
    ],
    features: [
      'Modal-based confession, polling, and reply submission',
      'Private admin log channel and ephemeral /confession-info lookup',
      'YouTube, Spotify, and iTunes song clipping via FFmpeg',
      'Guess-who mini-game with UserSelectMenu and 3-attempt cap',
      'Anonymous HD avatar and banner zoom via slash & context menu'
    ],
    sourceHighlight: 'src/index.js'
  },
  {
    id: 'vircy-ai',
    name: 'VIRCY AI',
    category: 'discord-live',
    role: 'Voice AI, Multimodal Chat & Music',
    runtime: 'python',
    runtimeLabel: 'Python 3.11',
    stack: ['discord.py', 'google-genai', 'voice-recv', 'davey', 'edge-tts', 'yt-dlp', 'Pillow'],
    dir: 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot',
    envFile: '.env',
    tokenKey: 'DISCORD_TOKEN',
    entry: 'run_bot.py',
    startArgs: ['run_bot.py'],
    logFile: 'bot_autostart.log',
    expectedAppId: '1557066946376114176',
    lockPort: 49152,
    processPatterns: ['discord-gemini-bot', 'run_bot.py', 'bot.py'],
    parentPatterns: ['discord-gemini-bot', 'run_bot.py'],
    description: 'Full voice-capable AI community member with E2EE DAVE packet decryption, Gemini transcription and adaptive personas, Edge-TTS speaking, music queue, KTP cards, and relationship tracking.',
    publicRole: 'Voice AI Companion & Music',
    publicDescription: 'An interactive AI friend that joins voice channels, chats naturally with members, and plays music together.',
    publicHighlights: [
      'Listens and speaks directly inside Discord voice channels',
      'Remembers past conversations and reacts to shared photos',
      'Plays community music queues and creates custom images'
    ],
    features: [
      'Real-time voice STT/TTS with DAVE E2EE decryption patch',
      'Multimodal image and avatar vision with persistent user memory',
      'Text-to-image generation with Gemini prompt enhancement',
      'Jockie-style voice music player (1,061 LOC) with queue & autoplay',
      'Pillow 920x520 KTP card generator, lovers registry, and audit logs'
    ],
    sourceHighlight: 'bot.py (1,951 LOC)'
  },
  {
    id: 'posronda-bot',
    name: 'PosRondaBot',
    category: 'discord-live',
    role: 'Server-Side KTP Image Generator',
    runtime: 'node',
    runtimeLabel: 'Node.js',
    stack: ['discord.js v14', 'node-canvas', 'dotenv'],
    dir: 'C:\\POS Ronda\\PosRondaBot',
    envFile: '.env',
    tokenKey: 'TOKEN',
    entry: 'index.js',
    startArgs: ['index.js'],
    logFile: null,
    expectedAppId: '1519321832413724703',
    processPatterns: ['PosRondaBot'],
    parentPatterns: ['PosRondaBot'],
    description: 'Roleplay citizen ID pipeline using Discord slash commands, modal forms, and server-side 1620x1080 PNG rendering via node-canvas.',
    publicRole: 'Member ID Card Creator',
    publicDescription: 'Creates custom citizen ID cards for community roleplay directly inside Discord.',
    publicHighlights: [
      'Simple form to fill in member name, role, and details',
      'Automatically places the member profile photo on the card',
      'Generates a clean, ready-to-share community ID card'
    ],
    features: [
      'Slash command /ktp with interactive modal workflow',
      'Server-side 1620x1080 canvas rendering with custom template',
      'Automatic Discord avatar compositing and ID numbering',
      'Previously managed via PM2 daemon process logs'
    ],
    sourceHighlight: 'index.js (226 LOC)'
  },
  {
    id: 'discord-music-bot',
    name: 'Discord Music Bot (Jockie Style)',
    category: 'discord-repo',
    role: 'Modular Multi-Source Music Codebase',
    runtime: 'node',
    runtimeLabel: 'Node.js',
    stack: ['discord.js v14', 'distube v5', '@discordjs/voice', 'spotify', 'soundcloud', 'yt-dlp'],
    dir: 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-music-bot',
    envFile: '.env',
    tokenKey: 'DISCORD_TOKEN',
    entry: 'index.js',
    startArgs: ['index.js'],
    logFile: null,
    expectedAppId: null,
    processPatterns: ['discord-music-bot'],
    parentPatterns: ['discord-music-bot'],
    description: 'Complete modular DisTube v5 music bot codebase with 15 slash commands, prefix commands, interactive button controls, and audio filters (bassboost, 8D, nightcore, vaporwave, echo, karaoke).',
    features: [
      'Multi-source YouTube, Spotify, and SoundCloud playback',
      '15 slash commands plus ! and m! prefix compatibility',
      'Interactive button rows for queue and playback control'
    ],
    sourceHighlight: 'src/commands/slashCommands.js'
  },
  {
    id: 'discord-gemini-mvp',
    name: 'Discord Gemini Prototype',
    category: 'discord-repo',
    role: 'Initial AI Bot MVP',
    runtime: 'python',
    runtimeLabel: 'Python 3.11',
    stack: ['discord.py', 'google-generativeai', 'python-dotenv'],
    dir: 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord_bot',
    envFile: '.env',
    tokenKey: 'DISCORD_TOKEN',
    entry: 'main.py',
    startArgs: ['main.py'],
    logFile: null,
    expectedAppId: null,
    processPatterns: ['scratch\\discord_bot', 'scratch/discord_bot'],
    parentPatterns: ['scratch\\discord_bot'],
    description: 'Early 73-line mention-based Gemini 1.5 Flash Discord prototype created prior to evolving into the full VIRCY AI system.',
    features: [
      'Minimal mention-triggered reply loop',
      'Response truncation for Discord 2,000-character limit',
      'Baseline foundation for the production VIRCY AI bot'
    ],
    sourceHighlight: 'main.py (73 LOC)'
  },
  {
    id: 'sihebat-wabot',
    name: 'SiHebat WaBot',
    category: 'ecosystem',
    role: 'WhatsApp AI Bot Companion',
    runtime: 'node',
    runtimeLabel: 'Node.js',
    stack: ['@whiskeysockets/baileys', '@google/genai', 'pino', 'qrcode'],
    dir: 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\whatsapp-gemini-bot',
    envFile: '.env',
    tokenKey: null,
    entry: 'index.js',
    startArgs: ['index.js'],
    logFile: 'bot_runner.log',
    expectedAppId: null,
    processPatterns: ['whatsapp-gemini-bot', 'run_forever.bat'],
    parentPatterns: ['whatsapp-gemini-bot', 'run_forever.bat'],
    description: 'WhatsApp group assistant using Baileys WebSocket client and Google Gemini Flash Lite with QR or pairing-code login and Windows Startup auto-run.',
    features: [
      'Supports QR scan and 8-digit phone pairing code login',
      'Group mention detection and community commands',
      'Auto-start supervised loop on Windows boot'
    ],
    sourceHighlight: 'index.js'
  }
];

function isPlaceholderValue(val) {
  if (!val || typeof val !== 'string') return true;
  const upper = val.trim().toUpperCase();
  if (!upper) return true;
  return (
    upper.includes('MASUKKAN_') ||
    upper.includes('YOUR_') ||
    upper.includes('REPLACE_WITH') ||
    upper.includes('CHANGE_ME') ||
    upper.length < 25
  );
}

function readEnvVar(filePath, key) {
  if (!filePath || !key) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const k = line.slice(0, eqIdx).trim();
      if (k !== key) continue;
      let v = line.slice(eqIdx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1).trim();
      }
      return v;
    }
    return null;
  } catch {
    return null;
  }
}

function getBotById(botId) {
  return BOTS_REGISTRY.find(b => b.id === botId) || null;
}

function getBotEnvStatus(bot) {
  const dirExists = fs.existsSync(bot.dir);
  const entryPath = path.join(bot.dir, bot.entry);
  const entryExists = fs.existsSync(entryPath);
  if (!bot.tokenKey) {
    return {
      dirExists,
      entryExists,
      tokenStatus: 'n/a',
      hasValidToken: false
    };
  }
  const envPath = path.join(bot.dir, bot.envFile || '.env');
  const rawToken = readEnvVar(envPath, bot.tokenKey);
  const placeholder = isPlaceholderValue(rawToken);
  return {
    dirExists,
    entryExists,
    tokenStatus: !rawToken ? 'missing' : placeholder ? 'placeholder' : 'configured',
    hasValidToken: Boolean(rawToken && !placeholder)
  };
}

function getBotTokenInternal(bot) {
  if (!bot.tokenKey) return null;
  const envPath = path.join(bot.dir, bot.envFile || '.env');
  const rawToken = readEnvVar(envPath, bot.tokenKey);
  if (isPlaceholderValue(rawToken)) return null;
  return rawToken;
}

function getPublicBotCatalog() {
  return BOTS_REGISTRY.map(bot => {
    const status = getBotEnvStatus(bot);
    return {
      id: bot.id,
      name: bot.name,
      category: bot.category,
      role: bot.role,
      runtimeLabel: bot.runtimeLabel,
      stack: bot.stack,
      appId: bot.expectedAppId || null,
      description: bot.description,
      publicRole: bot.publicRole || bot.role,
      publicDescription: bot.publicDescription || bot.description,
      publicHighlights: bot.publicHighlights || bot.features.slice(0, 3),
      features: bot.features,
      sourceHighlight: bot.sourceHighlight,
      configured: bot.tokenKey ? status.hasValidToken : true
    };
  });
}

module.exports = {
  BOTS_REGISTRY,
  getBotById,
  getBotEnvStatus,
  getBotTokenInternal,
  getPublicBotCatalog,
  readEnvVar,
  isPlaceholderValue
};
