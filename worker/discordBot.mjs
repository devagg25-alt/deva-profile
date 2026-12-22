const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_USER_AGENT = 'DiscordBot (https://deva-profile.workers.dev, 1.0)';
const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const ADMIN_PERM_BIT = 0x8n;

const encoder = new TextEncoder();

function hexToBytes(hex) {
  if (!hex || typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

export async function verifyDiscordSignature(request, rawBody, publicKeyHex) {
  const signature = request.headers.get('X-Signature-Ed25519');
  const timestamp = request.headers.get('X-Signature-Timestamp');
  if (!signature || !timestamp || !publicKeyHex) return false;

  const sigBytes = hexToBytes(signature);
  const keyBytes = hexToBytes(publicKeyHex.trim());
  if (!sigBytes || !keyBytes || sigBytes.length !== 64 || keyBytes.length !== 32) return false;

  try {
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, sigBytes, encoder.encode(timestamp + rawBody));
  } catch {
    return false;
  }
}

async function discordBotRequest(method, path, token, jsonBody) {
  const headers = {
    Authorization: `Bot ${token}`,
    'User-Agent': DISCORD_USER_AGENT
  };
  const init = {
    method,
    headers,
    signal: AbortSignal.timeout(10000)
  };
  if (jsonBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(jsonBody);
  }
  const res = await fetch(`${DISCORD_API_BASE}${path}`, init);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

async function discordPostWithAttachment(channelId, token, payloadJson, audioFile) {
  if (!audioFile || !audioFile.buffer) {
    return discordBotRequest('POST', `/channels/${channelId}/messages`, token, payloadJson);
  }

  const form = new FormData();
  form.append('payload_json', JSON.stringify(payloadJson));
  form.append(
    'files[0]',
    new Blob([audioFile.buffer], { type: audioFile.contentType || 'audio/mp4' }),
    audioFile.fileName || 'preview.m4a'
  );

  const res = await fetch(`${DISCORD_API_BASE}/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${token}`,
      'User-Agent': DISCORD_USER_AGENT
    },
    body: form,
    signal: AbortSignal.timeout(15000)
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

async function editOriginalInteraction(appId, interactionToken, payload) {
  const res = await fetch(`${DISCORD_API_BASE}/webhooks/${appId}/${interactionToken}/messages/@original`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': DISCORD_USER_AGENT
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });
  return res.ok;
}

async function sendDmEmbed(userId, token, embed) {
  try {
    const dmRes = await discordBotRequest('POST', '/users/@me/channels', token, { recipient_id: userId });
    if (!dmRes.ok || !dmRes.data?.id) return false;
    const msgRes = await discordBotRequest('POST', `/channels/${dmRes.data.id}/messages`, token, {
      embeds: [embed]
    });
    return msgRes.ok;
  } catch {
    return false;
  }
}

function getUserAvatarUrl(user, size = 512) {
  if (!user || !user.id) return 'https://cdn.discordapp.com/embed/avatars/0.png';
  if (user.avatar) {
    const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=${size}`;
  }
  try {
    const idx = Number((BigInt(user.id) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
  } catch {
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }
}

function getUserTag(user) {
  if (!user || !user.username) return 'Unknown';
  return user.discriminator && user.discriminator !== '0'
    ? `${user.username}#${user.discriminator}`
    : user.username;
}

function getActor(interaction) {
  return interaction?.member?.user || interaction?.user || null;
}

function isAdminMember(interaction) {
  try {
    const perms = BigInt(interaction?.member?.permissions || '0');
    return (perms & ADMIN_PERM_BIT) !== 0n;
  } catch {
    return false;
  }
}

function getModalFields(interaction) {
  const fields = {};
  for (const row of interaction?.data?.components || []) {
    for (const comp of row?.components || []) {
      if (comp?.custom_id) {
        fields[comp.custom_id] = typeof comp.value === 'string' ? comp.value.trim() : '';
      }
    }
  }
  return fields;
}

function getCommandOptions(interaction) {
  const opts = {};
  for (const opt of interaction?.data?.options || []) {
    opts[opt.name] = opt.value;
  }
  return opts;
}

function createPanelComponents() {
  return [
    {
      type: 1,
      components: [
        { type: 2, style: 1, custom_id: 'btn_submit_confession', label: 'Curhat' },
        { type: 2, style: 2, custom_id: 'btn_submit_song', label: 'Curhat + Lagu' },
        { type: 2, style: 2, custom_id: 'btn_submit_guess', label: 'Tebak Aku' },
        { type: 2, style: 2, custom_id: 'btn_submit_poll', label: 'Polling' },
        { type: 2, style: 2, custom_id: 'btn_reply', label: 'Reply' }
      ]
    }
  ];
}

function createConfessionComponents({ confessionNumber, isGuessGame = false, isGuessed = false, guessedByName = null }) {
  const rows = [];
  if (isGuessGame) {
    if (!isGuessed) {
      rows.push({
        type: 1,
        components: [
          { type: 2, style: 3, custom_id: `btn_guess_${confessionNumber}`, label: 'Tebak Pengirim' }
        ]
      });
    } else {
      const label = (guessedByName ? `Tertebak (${guessedByName})` : 'Sudah Tertebak').slice(0, 80);
      rows.push({
        type: 1,
        components: [
          { type: 2, style: 2, custom_id: `btn_guessed_${confessionNumber}`, label, disabled: true }
        ]
      });
    }
  }
  rows.push({
    type: 1,
    components: [
      { type: 2, style: 1, custom_id: 'btn_submit_confession', label: 'Curhat' },
      { type: 2, style: 2, custom_id: 'btn_submit_song', label: 'Curhat + Lagu' },
      { type: 2, style: 2, custom_id: 'btn_submit_guess', label: 'Tebak Aku' },
      { type: 2, style: 2, custom_id: 'btn_submit_poll', label: 'Polling' },
      {
        type: 2,
        style: 2,
        custom_id: confessionNumber ? `btn_reply_${confessionNumber}` : 'btn_reply',
        label: 'Reply'
      }
    ]
  });
  return rows;
}

function cleanSongQuery(raw) {
  return String(raw || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/official\s*(music)?\s*(video|audio|lyric|mv|visualizer)?/gi, ' ')
    .replace(/\|.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeFileName(name) {
  return String(name || 'preview')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 32);
}

async function resolveSongServerless(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return { success: false };

  let searchTerm = input;
  let originalUrl = /^https?:\/\//i.test(input) ? input : null;

  try {
    if (/open\.spotify\.com\/track\//i.test(input)) {
      const spRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(input)}`, {
        signal: AbortSignal.timeout(5000)
      });
      if (spRes.ok) {
        const sp = await spRes.json();
        if (sp?.title) searchTerm = sp.title;
      }
    } else if (/(?:youtube\.com|youtu\.be)/i.test(input)) {
      const ytRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(input)}&format=json`, {
        signal: AbortSignal.timeout(5000)
      });
      if (ytRes.ok) {
        const yt = await ytRes.json();
        if (yt?.title) searchTerm = cleanSongQuery(yt.title);
      }
    } else if (/^https?:\/\//i.test(input)) {
      return {
        success: true,
        title: 'Audio Link',
        artist: 'External',
        originalUrl: input,
        artworkUrl: null,
        audioFile: null
      };
    } else {
      searchTerm = cleanSongQuery(input);
    }
  } catch {}

  try {
    const itRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(searchTerm)}&entity=song&limit=1`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (itRes.ok) {
      const itData = await itRes.json();
      const track = Array.isArray(itData?.results) ? itData.results[0] : null;
      if (track) {
        let audioFile = null;
        if (track.previewUrl) {
          try {
            const pRes = await fetch(track.previewUrl, { signal: AbortSignal.timeout(6000) });
            if (pRes.ok) {
              const buf = await pRes.arrayBuffer();
              if (buf.byteLength > 0 && buf.byteLength <= MAX_AUDIO_BYTES) {
                audioFile = {
                  buffer: buf,
                  contentType: 'audio/mp4',
                  fileName: `${sanitizeFileName(track.trackName)}.m4a`
                };
              }
            }
          } catch {}
        }
        return {
          success: true,
          title: track.trackName || searchTerm,
          artist: track.artistName || 'Unknown',
          originalUrl: originalUrl || track.trackViewUrl || null,
          artworkUrl: track.artworkUrl100 ? track.artworkUrl100.replace('100x100bb', '600x600bb') : null,
          audioFile
        };
      }
    }
  } catch {}

  return {
    success: true,
    title: searchTerm || input,
    artist: 'Music',
    originalUrl,
    artworkUrl: null,
    audioFile: null
  };
}

async function getTargetPublicChannelId(db, guildId, fallbackChannelId) {
  try {
    const row = await db
      .prepare('SELECT public_channel_id FROM confession_settings WHERE guild_id = ?')
      .bind(guildId)
      .first();
    if (row?.public_channel_id) return String(row.public_channel_id);
  } catch {}
  return fallbackChannelId;
}

async function nextConfessionNumber(db, guildId) {
  const [setRow, maxRow] = await Promise.all([
    db.prepare('SELECT last_confession_num FROM confession_settings WHERE guild_id = ?').bind(guildId).first(),
    db.prepare('SELECT COALESCE(MAX(confession_number), 0) as m FROM confessions WHERE guild_id = ?').bind(guildId).first()
  ]);
  const currentMax = Math.max(Number(setRow?.last_confession_num || 0), Number(maxRow?.m || 0));
  const nextNum = currentMax + 1;
  await db
    .prepare(`
      INSERT INTO confession_settings (guild_id, public_channel_id, last_confession_num)
      VALUES (?, NULL, ?)
      ON CONFLICT(guild_id) DO UPDATE SET last_confession_num = excluded.last_confession_num
    `)
    .bind(guildId, nextNum)
    .run();
  return nextNum;
}

async function saveConfessionD1(db, record) {
  const confessionNumber = await nextConfessionNumber(db, record.guildId);
  const maxIdRow = await db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM confessions').first();
  const nextId = Number(maxIdRow?.m || 0) + 1;
  const createdAt = new Date().toISOString();

  await db
    .prepare(`
      INSERT INTO confessions (
        id, confession_number, guild_id, user_id, user_tag, user_avatar, content,
        message_id, channel_id, is_poll, song_title, song_artist, song_url,
        is_guess_game, clue_1, clue_2, clue_3, guessed_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `)
    .bind(
      nextId,
      confessionNumber,
      record.guildId,
      record.userId,
      record.userTag,
      record.userAvatar || null,
      record.content,
      record.isPoll ? 1 : 0,
      record.songTitle || null,
      record.songArtist || null,
      record.songUrl || null,
      record.isGuessGame ? 1 : 0,
      record.clue1 || null,
      record.clue2 || null,
      record.clue3 || null,
      createdAt
    )
    .run();

  const totalRow = await db.prepare('SELECT COUNT(*) as c FROM confessions').first();
  await db
    .prepare(`
      INSERT INTO sync_meta (bot_key, last_synced_at, row_count)
      VALUES ('real-confess', ?, ?)
      ON CONFLICT(bot_key) DO UPDATE SET last_synced_at = excluded.last_synced_at, row_count = excluded.row_count
    `)
    .bind(createdAt, Number(totalRow?.c || 0))
    .run();

  return { id: nextId, confessionNumber, createdAt };
}

async function updateConfessionMessageD1(db, id, messageId, channelId) {
  await db
    .prepare('UPDATE confessions SET message_id = ?, channel_id = ? WHERE id = ?')
    .bind(messageId, channelId, id)
    .run();
}

async function handleZoomTask(interaction, targetUser, isPublic, env) {
  const token = env.REAL_CONFESS_TOKEN;
  const appId = interaction.application_id;
  const iToken = interaction.token;
  const guildId = interaction.guild_id;

  let member = null;
  let fullUser = targetUser;

  if (guildId && targetUser?.id) {
    const mRes = await discordBotRequest('GET', `/guilds/${guildId}/members/${targetUser.id}`, token);
    if (mRes.ok && mRes.data) member = mRes.data;
  }
  if (targetUser?.id) {
    const uRes = await discordBotRequest('GET', `/users/${targetUser.id}`, token);
    if (uRes.ok && uRes.data) fullUser = uRes.data;
  }

  const globalAvatarUrl = getUserAvatarUrl(fullUser, 4096);
  const serverAvatarUrl =
    member?.avatar && guildId && fullUser?.id
      ? `https://cdn.discordapp.com/guilds/${guildId}/users/${fullUser.id}/avatars/${member.avatar}.${String(member.avatar).startsWith('a_') ? 'gif' : 'png'}?size=4096`
      : null;
  const bannerUrl =
    fullUser?.banner && fullUser?.id
      ? `https://cdn.discordapp.com/banners/${fullUser.id}/${fullUser.banner}.${String(fullUser.banner).startsWith('a_') ? 'gif' : 'png'}?size=4096`
      : null;
  const primaryAvatarUrl = serverAvatarUrl || globalAvatarUrl;

  const createdSec = fullUser?.id ? Math.floor(Number((BigInt(fullUser.id) >> 22n) + 1420070400000n) / 1000) : null;
  const joinedSec = member?.joined_at ? Math.floor(Date.parse(member.joined_at) / 1000) : null;
  const displayName = member?.nick || fullUser?.global_name || fullUser?.username || 'Member';
  const tag = getUserTag(fullUser);

  const embed = {
    title: `🔍 Zoom Foto Profil: ${tag}`,
    description:
      `👤 **Nama Akun:** \`${fullUser?.username || 'unknown'}\`\n` +
      `🏷️ **Display Name:** **${displayName}**\n` +
      `🆔 **User ID:** \`${fullUser?.id}\`\n` +
      (createdSec ? `📅 **Akun Dibuat:** <t:${createdSec}:R>\n` : '') +
      (joinedSec ? `📥 **Join Server:** <t:${joinedSec}:R>\n` : '') +
      (serverAvatarUrl ? `⭐ *Member ini memiliki Avatar khusus di server ini.*\n` : ''),
    image: { url: primaryAvatarUrl },
    color: 0x5865f2,
    footer: {
      text: isPublic ? '🤫 Di-zoom oleh seseorang secara anonim' : '🤫 Hanya kamu yang dapat melihat ini'
    },
    timestamp: new Date().toISOString()
  };

  const buttons = [
    { type: 2, style: 5, label: '🖼️ Buka Avatar HD (4096px)', url: primaryAvatarUrl }
  ];
  if (serverAvatarUrl && globalAvatarUrl) {
    buttons.push({ type: 2, style: 5, label: '🌐 Avatar Global HD', url: globalAvatarUrl });
  }
  if (bannerUrl) {
    buttons.push({ type: 2, style: 5, label: '🎨 Buka Banner HD', url: bannerUrl });
  }

  const components = [{ type: 1, components: buttons }];

  if (isPublic && interaction.channel_id) {
    const postRes = await discordBotRequest('POST', `/channels/${interaction.channel_id}/messages`, token, {
      embeds: [embed],
      components
    });
    if (postRes.ok) {
      await editOriginalInteraction(appId, iToken, {
        content: `✅ Foto profil **${displayName}** berhasil di-zoom dan diposting ke channel secara anonim!`
      });
      return;
    }
  }

  await editOriginalInteraction(appId, iToken, { embeds: [embed], components });
}

async function publishConfessionFlow({ interaction, env, confessionText, songInput = null, recipient = null, isGuessGame = false, clue1 = null, clue2 = null, clue3 = null }) {
  const token = env.REAL_CONFESS_TOKEN;
  const db = env.ADMIN_DB;
  const actor = getActor(interaction);
  const guildId = interaction.guild_id;
  const appId = interaction.application_id;
  const iToken = interaction.token;

  const publicChannelId = await getTargetPublicChannelId(db, guildId, interaction.channel_id);
  const songData = songInput ? await resolveSongServerless(songInput) : null;

  const record = await saveConfessionD1(db, {
    guildId,
    userId: actor.id,
    userTag: getUserTag(actor),
    userAvatar: getUserAvatarUrl(actor, 256),
    content: confessionText,
    isPoll: 0,
    songTitle: songData?.title || null,
    songArtist: songData?.artist || null,
    songUrl: songData?.originalUrl || songInput || null,
    isGuessGame,
    clue1,
    clue2,
    clue3
  });

  const num = record.confessionNumber;
  let authorName = `Confession #${num}`;
  let description = `### "${confessionText}"`;
  let footerText = 'Real Confess';

  if (isGuessGame) {
    authorName = `Confession #${num} • Tebak Siapa Aku`;
    description =
      `### "${confessionText}"\n\n` +
      `**Petunjuk:**\n` +
      `1. ${clue1}\n` +
      `2. ${clue2}\n` +
      (clue3 ? `3. ${clue3}\n` : '') +
      `\n*Tebak siapa pengirimnya melalui tombol di bawah.*`;
    footerText = 'Real Confess • Belum Tertebak';
  } else if (songData?.success) {
    description =
      `### "${confessionText}"\n\n` +
      `**Lagu:** ${songData.title}\n` +
      `**Artis:** ${songData.artist}\n` +
      (recipient ? `**Untuk:** ${recipient}\n` : '') +
      (songData.originalUrl ? `[Link Lagu](${songData.originalUrl})` : '');
  }

  const embed = {
    author: { name: authorName },
    description,
    color: 0x818cf8,
    footer: { text: footerText },
    timestamp: new Date().toISOString()
  };
  if (songData?.artworkUrl) {
    embed.thumbnail = { url: songData.artworkUrl };
  }

  const postRes = await discordPostWithAttachment(
    publicChannelId,
    token,
    {
      embeds: [embed],
      components: createConfessionComponents({ confessionNumber: num, isGuessGame, isGuessed: false })
    },
    songData?.audioFile || null
  );

  if (!postRes.ok || !postRes.data?.id) {
    await editOriginalInteraction(appId, iToken, {
      content: `❌ Gagal mengirim confession ke channel (HTTP ${postRes.status}).`
    });
    return;
  }

  await updateConfessionMessageD1(db, record.id, postRes.data.id, publicChannelId);

  const confirmText = isGuessGame
    ? `✅ Mini-game tebak-tebakan kamu berhasil diposting sebagai **Tebak Siapa Aku! (#${num})**! Identitasmu aman sampai ada yang berhasil menebak.`
    : songData?.success
      ? `✅ Curhatan & dedikasi lagu kamu berhasil diposting sebagai **Anonymous Song Dedication (#${num})**!`
      : `✅ Curhatan kamu telah berhasil diposting sebagai **Anonymous Confession (#${num})**! Identitasmu aman.`;

  await editOriginalInteraction(appId, iToken, { content: confirmText });
}

async function publishPollFlow({ interaction, env, question, rawOptions }) {
  const token = env.REAL_CONFESS_TOKEN;
  const db = env.ADMIN_DB;
  const actor = getActor(interaction);
  const guildId = interaction.guild_id;
  const appId = interaction.application_id;
  const iToken = interaction.token;

  const options = String(rawOptions || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .slice(0, 10);

  if (options.length < 2) {
    await editOriginalInteraction(appId, iToken, {
      content: '❌ Berikan minimal 2 pilihan jawaban yang dipisahkan dengan koma.'
    });
    return;
  }

  const publicChannelId = await getTargetPublicChannelId(db, guildId, interaction.channel_id);
  const record = await saveConfessionD1(db, {
    guildId,
    userId: actor.id,
    userTag: getUserTag(actor),
    userAvatar: getUserAvatarUrl(actor, 256),
    content: `Poll: ${question} | Pilihan: ${options.join(', ')}`,
    isPoll: 1
  });

  const num = record.confessionNumber;
  let desc = `### ${question}\n\n`;
  options.forEach((opt, idx) => {
    desc += `${NUMBER_EMOJIS[idx]} ${opt}\n`;
  });

  const embed = {
    author: { name: `Confession #${num} • Polling` },
    description: desc,
    color: 0x818cf8,
    footer: { text: 'Real Confess • Vote lewat reaction di bawah' },
    timestamp: new Date().toISOString()
  };

  const postRes = await discordBotRequest('POST', `/channels/${publicChannelId}/messages`, token, {
    embeds: [embed],
    components: createConfessionComponents({ confessionNumber: num })
  });

  if (!postRes.ok || !postRes.data?.id) {
    await editOriginalInteraction(appId, iToken, { content: '❌ Gagal memposting poll ke channel.' });
    return;
  }

  await updateConfessionMessageD1(db, record.id, postRes.data.id, publicChannelId);

  for (let i = 0; i < options.length; i += 1) {
    await discordBotRequest(
      'PUT',
      `/channels/${publicChannelId}/messages/${postRes.data.id}/reactions/${encodeURIComponent(NUMBER_EMOJIS[i])}/@me`,
      token
    );
  }

  await editOriginalInteraction(appId, iToken, {
    content: `✅ Polling kamu berhasil diposting sebagai **Anonymous Poll (#${num})**!`
  });
}

async function publishReplyFlow({ interaction, env, rawNumber, replyText }) {
  const token = env.REAL_CONFESS_TOKEN;
  const db = env.ADMIN_DB;
  const actor = getActor(interaction);
  const guildId = interaction.guild_id;
  const appId = interaction.application_id;
  const iToken = interaction.token;

  const num = parseInt(String(rawNumber || '').replace('#', ''), 10);
  if (Number.isNaN(num)) {
    await editOriginalInteraction(appId, iToken, {
      content: '❌ Nomor confession tidak valid. Contoh format: 851'
    });
    return;
  }

  const target = await db
    .prepare('SELECT id, confession_number FROM confessions WHERE guild_id = ? AND confession_number = ? LIMIT 1')
    .bind(guildId, num)
    .first();

  if (!target) {
    await editOriginalInteraction(appId, iToken, {
      content: `❌ Confession dengan nomor **#${num}** tidak ditemukan di database server ini.`
    });
    return;
  }

  const maxRep = await db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM confession_replies').first();
  const nextRepId = Number(maxRep?.m || 0) + 1;
  const createdAt = new Date().toISOString();

  await db
    .prepare(`
      INSERT INTO confession_replies (id, confession_id, confession_number, guild_id, user_id, user_tag, content, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(nextRepId, Number(target.id), num, guildId, actor.id, getUserTag(actor), replyText, createdAt)
    .run();

  const publicChannelId = await getTargetPublicChannelId(db, guildId, interaction.channel_id);
  const postRes = await discordBotRequest('POST', `/channels/${publicChannelId}/messages`, token, {
    embeds: [
      {
        author: { name: `Balasan untuk Confession #${num}` },
        description: `### "${replyText}"`,
        color: 0x818cf8,
        footer: { text: 'Real Confess' },
        timestamp: createdAt
      }
    ],
    components: createConfessionComponents({ confessionNumber: num })
  });

  if (!postRes.ok) {
    await editOriginalInteraction(appId, iToken, { content: '❌ Gagal mengirim reply ke channel.' });
    return;
  }

  await editOriginalInteraction(appId, iToken, {
    content: `✅ Balasan kamu untuk **Confession (#${num})** telah terkirim secara anonim!`
  });
}

async function handleGuessSelectionFlow(interaction, env) {
  const token = env.REAL_CONFESS_TOKEN;
  const db = env.ADMIN_DB;
  const actor = getActor(interaction);
  const guildId = interaction.guild_id;
  const appId = interaction.application_id;
  const iToken = interaction.token;
  const customId = interaction.data.custom_id;
  const confessionNumber = parseInt(customId.replace('select_user_guess_', ''), 10);

  if (Number.isNaN(confessionNumber)) {
    await editOriginalInteraction(appId, iToken, { content: '❌ Nomor confession tidak valid.' });
    return;
  }

  const confession = await db
    .prepare('SELECT * FROM confessions WHERE guild_id = ? AND confession_number = ? LIMIT 1')
    .bind(guildId, confessionNumber)
    .first();

  if (!confession) {
    await editOriginalInteraction(appId, iToken, {
      content: `❌ Data confession **#${confessionNumber}** tidak ditemukan.`
    });
    return;
  }

  if (confession.guessed_by) {
    await editOriginalInteraction(appId, iToken, {
      content: `ℹ️ Confession **#${confessionNumber}** ini sudah berhasil ditebak oleh <@${confession.guessed_by}>!`
    });
    return;
  }

  if (actor.id === confession.user_id) {
    await editOriginalInteraction(appId, iToken, {
      content: '❌ Kamu tidak bisa menebak dirimu sendiri!'
    });
    return;
  }

  const attRow = await db
    .prepare('SELECT COUNT(*) as c FROM confession_guesses WHERE confession_id = ? AND user_id = ?')
    .bind(confession.id, actor.id)
    .first();
  const attempts = Number(attRow?.c || 0);
  if (attempts >= 3) {
    await editOriginalInteraction(appId, iToken, {
      content: '❌ Kesempatan menebakmu untuk confession ini sudah habis (Maksimal 3 kali percobaan).'
    });
    return;
  }

  const guessedUserId = interaction.data?.values?.[0];
  const isCorrect = guessedUserId === confession.user_id;

  const maxGuess = await db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM confession_guesses').first();
  const nextGuessId = Number(maxGuess?.m || 0) + 1;
  await db
    .prepare(`
      INSERT INTO confession_guesses (id, confession_id, confession_number, user_id, guessed_user_id, is_correct, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(nextGuessId, confession.id, confessionNumber, actor.id, guessedUserId, isCorrect ? 1 : 0, new Date().toISOString())
    .run();

  if (isCorrect) {
    await db
      .prepare('UPDATE confessions SET guessed_by = ? WHERE id = ?')
      .bind(actor.id, confession.id)
      .run();

    await editOriginalInteraction(appId, iToken, {
      content: `🎉 **SELAMAT! TEBAKANMU BENAR!**\nPengirim asli curhatan **#${confessionNumber}** memang adalah <@${confession.user_id}>!`
    });

    await sendDmEmbed(confession.user_id, token, {
      title: `🎯 TEBAKAN BERHASIL: Confession (#${confessionNumber})`,
      description: `Curhatanmu **#${confessionNumber}** baru saja **berhasil ditebak** oleh <@${actor.id}> (\`${getUserTag(actor)}\`)!`,
      color: 0x2ecc71,
      timestamp: new Date().toISOString()
    });

    if (confession.channel_id && confession.message_id) {
      const msgRes = await discordBotRequest(
        'GET',
        `/channels/${confession.channel_id}/messages/${confession.message_id}`,
        token
      );
      if (msgRes.ok && msgRes.data?.embeds?.[0]) {
        const updatedEmbed = {
          ...msgRes.data.embeds[0],
          color: 0x2ecc71,
          footer: { text: `🏆 Berhasil ditebak oleh @${getUserTag(actor)}!` }
        };
        const displayName = interaction?.member?.nick || actor.global_name || actor.username;
        await discordBotRequest(
          'PATCH',
          `/channels/${confession.channel_id}/messages/${confession.message_id}`,
          token,
          {
            embeds: [updatedEmbed],
            components: createConfessionComponents({
              confessionNumber,
              isGuessGame: true,
              isGuessed: true,
              guessedByName: displayName
            })
          }
        );
        await discordBotRequest('POST', `/channels/${confession.channel_id}/messages`, token, {
          content: `🎉 **TEBAKAN TEPAT!** <@${actor.id}> berhasil memecahkan petunjuk dan menebak pengirim Confession **#${confessionNumber}**! 👏`,
          message_reference: { message_id: confession.message_id }
        });
      }
    }
    return;
  }

  const remaining = 3 - (attempts + 1);
  await editOriginalInteraction(appId, iToken, {
    content: `❌ **TEBAKANMU SALAH!**\n<@${guessedUserId}> bukan pengirim curhatan ini. Coba perhatikan clue-nya lagi!\n*(Sisa percobaan: ${remaining}/3)*`
  });

  await sendDmEmbed(confession.user_id, token, {
    title: `👀 ADA YANG MENCOBA MENEBAKMU! (#${confessionNumber})`,
    description: `Seseorang baru saja mencoba menebak curhatanmu **#${confessionNumber}**, tapi tebakannya **SALAH**! Identitasmu masih aman. 🤫`,
    color: 0xe67e22,
    timestamp: new Date().toISOString()
  });
}

function jsonResp(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function deferEphemeral() {
  return jsonResp({ type: 5, data: { flags: 64 } });
}

function immediateEphemeral(content) {
  return jsonResp({ type: 4, data: { content, flags: 64 } });
}

export async function handleDiscordInteraction(request, env, ctx) {
  const publicKey = env?.REAL_CONFESS_PUBLIC_KEY;
  const botToken = env?.REAL_CONFESS_TOKEN;
  if (!publicKey || !botToken) {
    return jsonResp({ error: 'Bot credentials not configured.' }, 503);
  }

  const rawBody = await request.text();
  const valid = await verifyDiscordSignature(request, rawBody, publicKey);
  if (!valid) {
    return new Response('Invalid request signature', { status: 401 });
  }

  let interaction = null;
  try {
    interaction = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  // 1. PING Handshake
  if (interaction.type === 1) {
    return jsonResp({ type: 1 });
  }

  // 2. Application Commands (Slash + User Context Menu)
  if (interaction.type === 2) {
    const cmdName = interaction.data?.name;
    const opts = getCommandOptions(interaction);

    if (cmdName === 'confession-info') {
      return immediateEphemeral(
        '🔒 Log rahasia pengirim confession hanya tersedia di dashboard web admin pribadi (tidak lagi ditampilkan di Discord).'
      );
    }

    if (cmdName === 'confession-panel') {
      if (!isAdminMember(interaction)) {
        return immediateEphemeral('❌ Hanya Administrator yang dapat mengirim panel confession.');
      }
      ctx.waitUntil(
        (async () => {
          const postRes = await discordBotRequest('POST', `/channels/${interaction.channel_id}/messages`, botToken, {
            embeds: [
              {
                author: { name: 'Anonymous Confession Box' },
                description:
                  'Ingin berbagi cerita, rahasia, atau membuat polling secara anonim?\nPilih salah satu tombol di bawah untuk memulai.',
                color: 0x818cf8,
                footer: { text: 'Identitasmu 100% dirahasiakan' }
              }
            ],
            components: createPanelComponents()
          });
          await editOriginalInteraction(interaction.application_id, interaction.token, {
            content: postRes.ok
              ? '✅ Panel confession berhasil dikirim ke channel ini!'
              : `❌ Gagal mengirim panel (HTTP ${postRes.status}).`
          });
        })().catch(() => {})
      );
      return deferEphemeral();
    }

    if (cmdName === 'setup') {
      if (!isAdminMember(interaction)) {
        return immediateEphemeral('❌ Hanya Administrator yang dapat mengatur channel.');
      }
      const publicChannelId = opts.public_channel || interaction.channel_id;
      ctx.waitUntil(
        (async () => {
          await env.ADMIN_DB
            .prepare(`
              INSERT INTO confession_settings (guild_id, public_channel_id, last_confession_num)
              VALUES (?, ?, 0)
              ON CONFLICT(guild_id) DO UPDATE SET public_channel_id = excluded.public_channel_id
            `)
            .bind(interaction.guild_id, publicChannelId)
            .run();
          await editOriginalInteraction(interaction.application_id, interaction.token, {
            content: `✅ Channel publik confession diatur ke <#${publicChannelId}>. Log rahasia pengirim otomatis tersimpan khusus di dashboard web admin.`
          });
        })().catch(() => {})
      );
      return deferEphemeral();
    }

    if (cmdName === 'confess') {
      if (!interaction.guild_id) {
        return immediateEphemeral('❌ Fitur ini hanya dapat digunakan di dalam server Discord.');
      }
      ctx.waitUntil(
        publishConfessionFlow({
          interaction,
          env,
          confessionText: String(opts.pesan || '').trim(),
          songInput: opts.lagu ? String(opts.lagu).trim() : null
        }).catch(() => {})
      );
      return deferEphemeral();
    }

    if (cmdName === 'zoom' || cmdName === '🔍 Zoom Foto Profil') {
      const targetId = opts.user || interaction.data?.target_id || getActor(interaction)?.id;
      const resolvedUser = interaction.data?.resolved?.users?.[targetId] || getActor(interaction);
      const isPublic = cmdName === 'zoom' ? opts.publik !== false : true;
      ctx.waitUntil(handleZoomTask(interaction, resolvedUser, isPublic, env).catch(() => {}));
      return deferEphemeral();
    }

    return immediateEphemeral('❓ Perintah tidak dikenali.');
  }

  // 3. Message Components (Buttons + User Select)
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id || '';
    const componentType = interaction.data?.component_type;

    if (componentType === 2) {
      if (customId === 'btn_submit_confession') {
        return jsonResp({
          type: 9,
          data: {
            custom_id: 'modal_submit_confession',
            title: 'Submit a confession!',
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'confession_text',
                    label: 'Apa yang ingin kamu ceritakan?',
                    style: 2,
                    placeholder: 'Tulis pesan rahasiamu di sini... (Identitasmu aman)',
                    min_length: 2,
                    max_length: 2000,
                    required: true
                  }
                ]
              }
            ]
          }
        });
      }

      if (customId === 'btn_submit_song') {
        return jsonResp({
          type: 9,
          data: {
            custom_id: 'modal_submit_song',
            title: 'Curhat + Dedikasi Lagu 🎵',
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'song_confession_text',
                    label: 'Pesan Curhatan Rahasia',
                    style: 2,
                    placeholder: 'Tulis pesan rahasiamu di sini...',
                    min_length: 2,
                    max_length: 2000,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'song_query',
                    label: 'Link Lagu atau Judul Lagu',
                    style: 1,
                    placeholder: 'Link Spotify / YouTube / Judul & Artis',
                    max_length: 300,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'song_recipient',
                    label: 'Didedikasikan Untuk Siapa? (Opsional)',
                    style: 1,
                    placeholder: 'Contoh: Untuk kamu yang kemarin di Voice',
                    max_length: 100,
                    required: false
                  }
                ]
              }
            ]
          }
        });
      }

      if (customId === 'btn_submit_guess') {
        return jsonResp({
          type: 9,
          data: {
            custom_id: 'modal_submit_guess',
            title: 'Tebak Siapa Aku! 🎯',
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'guess_confession_text',
                    label: 'Pesan Curhatan Rahasiamu',
                    style: 2,
                    placeholder: 'Tulis pesan curhatanmu di sini...',
                    min_length: 2,
                    max_length: 2000,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'clue_1',
                    label: 'Petunjuk 1 (Clue Utama)',
                    style: 1,
                    placeholder: 'Contoh: Sering nongkrong di Voice 2',
                    max_length: 200,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'clue_2',
                    label: 'Petunjuk 2',
                    style: 1,
                    placeholder: 'Contoh: Suka main game Roblox',
                    max_length: 200,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'clue_3',
                    label: 'Petunjuk 3 (Opsional)',
                    style: 1,
                    placeholder: 'Petunjuk tambahan',
                    max_length: 200,
                    required: false
                  }
                ]
              }
            ]
          }
        });
      }

      if (customId === 'btn_submit_poll') {
        return jsonResp({
          type: 9,
          data: {
            custom_id: 'modal_submit_poll',
            title: 'Submit a poll!',
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'poll_question',
                    label: 'Pertanyaan Polling',
                    style: 1,
                    placeholder: 'Contoh: Kalian lebih suka kopi atau teh?',
                    max_length: 250,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'poll_options',
                    label: 'Pilihan Jawaban (pisahkan dengan koma)',
                    style: 2,
                    placeholder: 'Kopi, Teh, Air Putih',
                    max_length: 500,
                    required: true
                  }
                ]
              }
            ]
          }
        });
      }

      if (customId.startsWith('btn_guess_')) {
        const num = customId.replace('btn_guess_', '');
        return jsonResp({
          type: 4,
          data: {
            content: `🎯 **Mode Tebak Siapa Aku (Confession #${num})**\nSilakan pilih member yang kamu tebak sebagai pengirim:`,
            flags: 64,
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 5,
                    custom_id: `select_user_guess_${num}`,
                    placeholder: '🎯 Pilih member yang kamu curigai...',
                    min_values: 1,
                    max_values: 1
                  }
                ]
              }
            ]
          }
        });
      }

      if (customId.startsWith('btn_reply')) {
        let defaultNumber = customId.startsWith('btn_reply_') ? customId.replace('btn_reply_', '') : '';
        if (!/^\d+$/.test(defaultNumber)) {
          const authorText = interaction.message?.embeds?.[0]?.author?.name || '';
          const match = authorText.match(/#(\d+)/);
          defaultNumber = match ? match[1] : '';
        }
        return jsonResp({
          type: 9,
          data: {
            custom_id: `modal_reply_${defaultNumber || 'custom'}`,
            title: 'Reply to Confession',
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'reply_confession_num',
                    label: 'Nomor Confession (#)',
                    style: 1,
                    value: defaultNumber || undefined,
                    placeholder: 'Contoh: 851',
                    max_length: 10,
                    required: true
                  }
                ]
              },
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'reply_text',
                    label: 'Balasan Kamu',
                    style: 2,
                    placeholder: 'Tulis balasanmu untuk confession ini...',
                    max_length: 1500,
                    required: true
                  }
                ]
              }
            ]
          }
        });
      }
    }

    if (componentType === 5 && customId.startsWith('select_user_guess_')) {
      ctx.waitUntil(handleGuessSelectionFlow(interaction, env).catch(() => {}));
      return deferEphemeral();
    }
  }

  // 4. Modal Submissions
  if (interaction.type === 5) {
    const customId = interaction.data?.custom_id || '';
    const fields = getModalFields(interaction);

    if (!interaction.guild_id) {
      return immediateEphemeral('❌ Fitur ini hanya dapat digunakan di dalam server Discord.');
    }

    if (customId === 'modal_submit_confession') {
      ctx.waitUntil(
        publishConfessionFlow({
          interaction,
          env,
          confessionText: fields.confession_text || ''
        }).catch(() => {})
      );
      return deferEphemeral();
    }

    if (customId === 'modal_submit_song') {
      ctx.waitUntil(
        publishConfessionFlow({
          interaction,
          env,
          confessionText: fields.song_confession_text || '',
          songInput: fields.song_query || null,
          recipient: fields.song_recipient || null
        }).catch(() => {})
      );
      return deferEphemeral();
    }

    if (customId === 'modal_submit_guess') {
      ctx.waitUntil(
        publishConfessionFlow({
          interaction,
          env,
          confessionText: fields.guess_confession_text || '',
          isGuessGame: true,
          clue1: fields.clue_1 || '',
          clue2: fields.clue_2 || '',
          clue3: fields.clue_3 || null
        }).catch(() => {})
      );
      return deferEphemeral();
    }

    if (customId === 'modal_submit_poll') {
      ctx.waitUntil(
        publishPollFlow({
          interaction,
          env,
          question: fields.poll_question || '',
          rawOptions: fields.poll_options || ''
        }).catch(() => {})
      );
      return deferEphemeral();
    }

    if (customId.startsWith('modal_reply')) {
      ctx.waitUntil(
        publishReplyFlow({
          interaction,
          env,
          rawNumber: fields.reply_confession_num || '',
          replyText: fields.reply_text || ''
        }).catch(() => {})
      );
      return deferEphemeral();
    }
  }

  return immediateEphemeral('Interaksi tidak didukung.');
}
