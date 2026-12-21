# Deva Profile

Personal profile and live showcase for **Deva Taufik Pratama**.

Live site: [https://deva-profile.devagg25.workers.dev](https://deva-profile.devagg25.workers.dev)

## What It Showcases

- **4 Live Discord Communities** auto-detected via Discord REST API v10 and public invite metadata (`EXCELLEN'S VIOLENCE`, `POS RONDA`, `VIOLANCE INSURGENCY`, `STARSEVEN STUDIO`).
- **3 Custom Discord Bots**:
  - `PosRondaBot`: Member ID card generator for roleplay communities.
  - `VIRCY AI`: Voice AI companion with conversation memory and music playback.
  - `REAL CONFESS`: Anonymous confession box, song dedications, polls, and mini-game.
- **2 Roblox Systems**:
  - `Roblox Audio Studio Uploader`: Batch audio uploader for Windows and Android.
  - `Roblox Security Lab`: Authorized defensive game security and audit workbench.

## Tech Stack

- **Frontend**: React 19, Vite 6, custom dark galaxy canvas and scroll-driven ghostly portrait transitions.
- **Backend & Hosting**: Cloudflare Workers + Workers Static Assets (`wrangler.jsonc`), with 30s edge caching on `/api/public/portfolio`.
- **Live Data**: Discord REST API v10 authenticated via encrypted Cloudflare Worker Secrets.

## Local Development & Deployment

```bash
npm install
npm run build
npm run cf:dev
```

Deploy to Cloudflare Workers:

```bash
npm run cf:deploy
```

### Cloudflare Secrets

Never commit bot tokens to Git. Set them as encrypted secrets on your Worker:

```bash
npx wrangler secret put REAL_CONFESS_TOKEN
npx wrangler secret put VIRCY_AI_TOKEN
npx wrangler secret put POSRONDA_BOT_TOKEN
```

## Contact

- Email: `devagg25@gmail.com`
- WhatsApp: `083164415263`
