import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const SECRET_SOURCES = [
  {
    secretName: 'REAL_CONFESS_TOKEN',
    file: 'C:\\Users\\devai\\Downloads\\BOT DISCORD\\.env',
    key: 'DISCORD_TOKEN',
    minLen: 25
  },
  {
    secretName: 'VIRCY_AI_TOKEN',
    file: 'C:\\Users\\devai\\.gemini\\antigravity\\scratch\\discord-gemini-bot\\.env',
    key: 'DISCORD_TOKEN',
    minLen: 25
  },
  {
    secretName: 'POSRONDA_BOT_TOKEN',
    file: 'C:\\POS Ronda\\PosRondaBot\\.env',
    key: 'TOKEN',
    minLen: 25
  },
  {
    secretName: 'ADMIN_PASSWORD',
    file: 'C:\\Users\\devai\\Downloads\\DEVA_PORTFOLIO_MANAGER\\.env',
    key: 'ADMIN_PASSWORD',
    minLen: 8
  },
  {
    secretName: 'ADMIN_SESSION_SECRET',
    file: 'C:\\Users\\devai\\Downloads\\DEVA_PORTFOLIO_MANAGER\\.env',
    key: 'SESSION_SECRET',
    minLen: 32
  },
  {
    secretName: 'BOT_SYNC_SECRET',
    file: 'C:\\Users\\devai\\Downloads\\DEVA_PORTFOLIO_MANAGER\\.env',
    key: 'BOT_SYNC_SECRET',
    minLen: 32
  }
];

function readEnvKey(filePath, targetKey) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (key !== targetKey) continue;
    let value = line.slice(eqIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1).trim();
    }
    return value;
  }
  return null;
}

async function fetchRealConfessPublicKey(token) {
  const res = await fetch('https://discord.com/api/v10/applications/@me', {
    headers: {
      Authorization: `Bot ${token}`,
      'User-Agent': 'DiscordBot (https://deva-profile.workers.dev, 1.0)'
    }
  });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data?.verify_key === 'string' && data.verify_key.length === 64 ? data.verify_key : null;
}

async function main() {
  const payload = {};
  const missing = [];

  for (const source of SECRET_SOURCES) {
    const val = readEnvKey(source.file, source.key);
    if (!val || val.length < source.minLen) {
      missing.push(source.secretName);
    } else {
      payload[source.secretName] = val;
    }
  }

  if (payload.REAL_CONFESS_TOKEN) {
    const verifyKey = await fetchRealConfessPublicKey(payload.REAL_CONFESS_TOKEN);
    if (!verifyKey) {
      missing.push('REAL_CONFESS_PUBLIC_KEY');
    } else {
      payload.REAL_CONFESS_PUBLIC_KEY = verifyKey;
    }
  }

  if (missing.length > 0) {
    console.error(`Missing or invalid secret values for: ${missing.join(', ')}`);
    process.exit(1);
  }

  const appData = process.env.APPDATA;
  if (!appData) {
    console.error('APPDATA environment variable is not set.');
    process.exit(1);
  }

  const wranglerJs = path.join(appData, 'npm', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  if (!fs.existsSync(wranglerJs)) {
    console.error(`Wrangler entrypoint not found at ${wranglerJs}`);
    process.exit(1);
  }

  const result = spawnSync(process.execPath, [wranglerJs, 'secret', 'bulk'], {
    cwd: projectRoot,
    input: JSON.stringify(payload),
    stdio: ['pipe', 'inherit', 'inherit']
  });

  if (result.error) {
    console.error(`Failed to run wrangler secret bulk: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  console.log(`Uploaded secret keys: ${Object.keys(payload).join(', ')}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
