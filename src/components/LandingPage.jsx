import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import GalaxyBackground from './GalaxyBackground.jsx';
import GhostMorphBackdrop from './GhostMorphBackdrop.jsx';
import LandingNavbar from './LandingNavbar.jsx';
import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDiscord,
  IconMusic,
  IconPause,
  IconPlay,
  IconShield
} from './Icons.jsx';

const SECTION_IDS = ['now', 'communities', 'lately'];

const LATELY_NOTES = {
  'posronda-bot': {
    tag: 'Discord',
    summary: 'Generates clean member ID cards for Discord servers.'
  },
  'vircy-ai': {
    tag: 'Discord',
    summary: 'Voice and music companion that hangs out in Discord voice channels.'
  },
  'real-confess': {
    tag: 'Discord',
    summary: 'Anonymous confession box with song dedications, polls, and mini-games.'
  },
  'roblox-audio-uploader': {
    tag: 'Roblox',
    summary: 'Desktop and Android app for preparing and uploading Roblox audio in batches.'
  },
  'roblox-security-lab': {
    tag: 'Roblox',
    summary: 'Defensive security tool for Roblox creators to test and verify game safety.'
  }
};

function formatNum(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '0';
  return value.toLocaleString('en-US');
}

function formatMonthYear(iso) {
  if (!iso) return 'Aug 2020';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return 'Aug 2020';
  }
}

function getInitials(name) {
  if (!name || typeof name !== 'string') return 'DS';
  const asciiParts = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[A-Za-z0-9]+/g);

  if (asciiParts && asciiParts.length >= 2) {
    return `${asciiParts[0][0]}${asciiParts[1][0]}`.toUpperCase();
  }
  if (asciiParts && asciiParts.length === 1) {
    return asciiParts[0].slice(0, 2).toUpperCase();
  }
  return Array.from(name.trim()).slice(0, 2).join('').toUpperCase() || 'DS';
}

function AvatarImage({ src, name, className, fallbackClassName, width, height, loading = 'lazy' }) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  if (!src || imgError) {
    return (
      <span className={fallbackClassName} aria-hidden="true">
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
    />
  );
}

function handleCardPointerMove(e) {
  if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
  const card = e.currentTarget;
  const sheen = card.querySelector(':scope > .glass-sheen');
  if (!sheen) return;
  const rect = card.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  sheen.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  sheen.style.opacity = '1';
}

function handleCardPointerLeave(e) {
  const sheen = e.currentTarget.querySelector(':scope > .glass-sheen');
  if (sheen) sheen.style.opacity = '0';
}

export default function LandingPage() {
  const [portfolio, setPortfolio] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const [activeSection, setActiveSection] = useState('now');
  const [expandedItemId, setExpandedItemId] = useState(null);
  const [discordCopied, setDiscordCopied] = useState(false);

  const discordCopyTimerRef = useRef(null);

  const loadPortfolio = useCallback(async ({ manual = false } = {}) => {
    setLoading(true);
    setError(null);

    try {
      let data = null;
      if (!manual && typeof window !== 'undefined' && window.__portfolioPromise) {
        const prefetchedPromise = window.__portfolioPromise;
        delete window.__portfolioPromise;
        data = await prefetchedPromise;
      }
      if (!data) {
        const url = manual ? '/api/public/portfolio?refresh=1' : '/api/public/portfolio';
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Unable to load live updates (HTTP ${res.status})`);
        data = await res.json();
      }
      setPortfolio(data);
    } catch (err) {
      setError(err.message || 'Unable to load Discord communities right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortfolio({ manual: false });
    return () => {
      if (discordCopyTimerRef.current) window.clearTimeout(discordCopyTimerRef.current);
    };
  }, [loadPortfolio]);

  // Lightweight scrollspy tracking the active section in the navbar pill
  useEffect(() => {
    let rafId = null;
    const computeActive = () => {
      rafId = null;
      const scrollBottom = window.scrollY + window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight - scrollBottom <= 40) {
        setActiveSection('lately');
        return;
      }

      const probeY = window.scrollY + window.innerHeight * 0.36;
      let current = SECTION_IDS[0];
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.offsetTop <= probeY) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(computeActive);
      }
    };

    if (window.scrollY > 0) computeActive();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const servers = portfolio?.servers || [];
  const bots = portfolio?.bots || [];
  const robloxSystems = portfolio?.robloxSystems || [];
  const discordAccount = portfolio?.profile?.discord || null;
  const discordDisplay = discordAccount || {
    username: 'bivolax',
    displayName: 'Bivolax',
    avatarUrl: null,
    bannerUrl: null,
    bannerColor: null,
    createdAt: '2020-08-05T00:00:00.000Z',
    clanTag: null,
    clanBadgeUrl: null,
    profileUrl: 'https://discord.com/users/740221383925039164'
  };

  const latelyItems = useMemo(() => {
    const botItems = bots.map((bot) => {
      const note = LATELY_NOTES[bot.id];
      const presenceText = bot.guildCount > 0
        ? `Used in ${bot.guildCount} ${bot.guildCount === 1 ? 'server' : 'servers'}`
        : 'Available on Discord';
      const metaLine = bot.statText ? `${presenceText} · ${bot.statText}` : presenceText;
      return {
        id: bot.id,
        kind: 'bot',
        tag: note?.tag || 'Discord',
        name: bot.name,
        avatarUrl: bot.avatarUrl,
        summary: note?.summary || bot.description,
        description: bot.description,
        highlights: (bot.highlights || []).slice(0, 3),
        metaLine
      };
    });

    const robloxItems = robloxSystems.map((sys) => {
      const note = LATELY_NOTES[sys.id];
      const metaLine = sys.statText ? `${sys.platform} · ${sys.statText}` : sys.platform;
      return {
        id: sys.id,
        kind: 'roblox',
        icon: sys.icon,
        tag: note?.tag || 'Roblox',
        name: sys.name,
        summary: note?.summary || sys.description,
        description: sys.description,
        highlights: (sys.highlights || []).slice(0, 3),
        metaLine
      };
    });

    return [...botItems, ...robloxItems];
  }, [bots, robloxSystems]);

  // Choreographed IntersectionObserver reveals (zero synchronous layout read)
  useEffect(() => {
    const elements = Array.from(document.querySelectorAll('.reveal-item'));
    if (elements.length === 0) return undefined;

    if (typeof window.IntersectionObserver === 'undefined') {
      for (const el of elements) el.classList.add('is-visible');
      return undefined;
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.06, rootMargin: '0px 0px -36px 0px' }
    );

    for (const el of elements) {
      if (!el.classList.contains('is-visible')) {
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [loading, servers.length, latelyItems.length]);

  const handleCopyDiscord = useCallback(async (username) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(username);
      } else {
        const input = document.createElement('textarea');
        input.value = username;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setDiscordCopied(true);
      if (discordCopyTimerRef.current) window.clearTimeout(discordCopyTimerRef.current);
      discordCopyTimerRef.current = window.setTimeout(() => {
        setDiscordCopied(false);
      }, 1800);
    } catch {}
  }, []);

  const toggleLatelyItem = useCallback((id) => {
    setExpandedItemId((prev) => (prev === id ? null : id));
  }, []);

  return (
    <>
      <GalaxyBackground paused={motionPaused} />
      <GhostMorphBackdrop paused={motionPaused} />

      <div className="landing-shell" id="top">
        <a href="#main-content" className="skip-link">Skip to main content</a>

        <LandingNavbar activeSection={activeSection} />

        <main id="main-content">
          {/* Sheet 1: Full Discord Profile Card */}
          <section className="sheet sheet-hero" id="now">
            <div className="container hero-center">
              <article
                className="discord-profile-card glass-card-interactive"
                aria-label="Discord profile"
                onPointerMove={handleCardPointerMove}
                onPointerLeave={handleCardPointerLeave}
              >
                <span className="glass-sheen" aria-hidden="true" />
                {loading && !discordAccount ? (
                  <div className="dp-skeleton" role="status" aria-label="Loading Discord profile">
                    <div className="dp-banner dp-skel-banner" aria-hidden="true" />
                    <div className="dp-body">
                      <div className="dp-avatar-row">
                        <span className="dp-skel-avatar" aria-hidden="true" />
                      </div>
                      <span className="discord-skel-line discord-skel-line-lg" aria-hidden="true" />
                      <span className="discord-skel-line discord-skel-line-sm" aria-hidden="true" />
                      <div className="dp-meta-strip" aria-hidden="true">
                        <span className="discord-skel-line" />
                        <span className="discord-skel-line" />
                        <span className="discord-skel-line" />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      className="dp-banner"
                      style={
                        !discordDisplay.bannerUrl && discordDisplay.bannerColor
                          ? { backgroundColor: discordDisplay.bannerColor }
                          : undefined
                      }
                      aria-hidden="true"
                    >
                      {discordDisplay.bannerUrl ? (
                        <img
                          src={discordDisplay.bannerUrl}
                          alt=""
                          width={520}
                          height={112}
                          loading="eager"
                          decoding="async"
                          className="dp-banner-img"
                          referrerPolicy="no-referrer"
                        />
                      ) : discordDisplay.avatarUrl ? (
                        <img
                          src={discordDisplay.avatarUrl}
                          alt=""
                          width={256}
                          height={256}
                          loading="eager"
                          decoding="async"
                          className="dp-banner-blur"
                          referrerPolicy="no-referrer"
                        />
                      ) : null}
                      <div className="dp-banner-shade" />
                    </div>

                    <div className="dp-body">
                      <div className="dp-avatar-row">
                        <div className="dp-avatar-wrap">
                          <AvatarImage
                            src={discordDisplay.avatarUrl}
                            name={discordDisplay.displayName}
                            width={84}
                            height={84}
                            loading="eager"
                            className="dp-avatar"
                            fallbackClassName="dp-avatar bot-avatar-fallback"
                          />
                          <span className="dp-corner-badge" aria-hidden="true">
                            <IconDiscord size={13} />
                          </span>
                        </div>

                        <div className="dp-actions">
                          <button
                            type="button"
                            className={`btn-discord-action ${discordCopied ? 'is-copied' : ''}`}
                            aria-label={discordCopied ? 'Discord username copied' : 'Copy Discord username'}
                            onClick={() => handleCopyDiscord(discordDisplay.username)}
                          >
                            {discordCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            <span>{discordCopied ? 'Copied' : 'Copy'}</span>
                          </button>
                          <a
                            href={discordDisplay.profileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-discord-action btn-discord-open"
                          >
                            Open Discord
                          </a>
                        </div>
                      </div>

                      <div className="dp-identity">
                        <div className="dp-name-row">
                          <h1 className="dp-name">{discordDisplay.displayName}</h1>
                          {discordDisplay.clanTag ? (
                            <span className="discord-clan-pill">
                              {discordDisplay.clanBadgeUrl ? (
                                <img
                                  src={discordDisplay.clanBadgeUrl}
                                  alt=""
                                  width={13}
                                  height={13}
                                  loading="eager"
                                  decoding="async"
                                  className="discord-clan-icon"
                                  referrerPolicy="no-referrer"
                                />
                              ) : null}
                              <span>{discordDisplay.clanTag}</span>
                            </span>
                          ) : null}
                        </div>
                        <div className="dp-handle">
                          @{discordDisplay.username} <span className="discord-handle-dot" aria-hidden="true">·</span> Discord
                        </div>
                      </div>

                      <div className="dp-meta-strip">
                        <div className="dp-meta-item">
                          <span className="dp-meta-label">Member Since</span>
                          <span className="dp-meta-value tabular">{formatMonthYear(discordDisplay.createdAt)}</span>
                        </div>
                        {discordDisplay.clanTag ? (
                          <div className="dp-meta-item">
                            <span className="dp-meta-label">Primary Guild</span>
                            <span className="dp-meta-value">{discordDisplay.clanTag}</span>
                          </div>
                        ) : null}
                        <a href="#communities" className="dp-meta-item dp-meta-link">
                          <span className="dp-meta-label">Communities</span>
                          <span className="dp-meta-value tabular">
                            {servers.length > 0 ? `${servers.length} active` : 'View list'}
                          </span>
                        </a>
                      </div>
                    </div>
                  </>
                )}
              </article>

              {error ? (
                <div className="telemetry-error" role="alert">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="btn btn-glass btn-sm"
                    onClick={() => loadPortfolio({ manual: true })}
                  >
                    Retry
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          {/* Sheet 2: Communities */}
          <section className="sheet sheet-servers" id="communities">
            <div className="container">
              <div className="section-header-center reveal-item">
                <h2 className="section-title">Communities</h2>
                <p className="section-subtitle">
                  Discord spaces I spend time helping out in.
                </p>
              </div>

              {loading ? (
                <div className="server-grid server-grid-two" role="status" aria-label="Loading communities">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="skeleton-card skeleton-server" aria-hidden="true" />
                  ))}
                </div>
              ) : error ? (
                <div className="inline-glass-state inline-state-error" role="alert">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="btn btn-glass btn-sm"
                    onClick={() => loadPortfolio({ manual: true })}
                  >
                    Retry
                  </button>
                </div>
              ) : servers.length === 0 ? (
                <div className="inline-glass-state">
                  No communities are listed right now.
                </div>
              ) : (
                <div
                  className={`server-grid ${
                    servers.length === 1
                      ? 'server-grid-single'
                      : servers.length === 2 || servers.length === 4
                        ? 'server-grid-two'
                        : 'server-grid-three'
                  }`}
                >
                  {servers.map((server, idx) => {
                    const coverImage = server.bannerUrl || server.iconUrl;
                    const hasBots = Array.isArray(server.bots) && server.bots.length > 0;
                    const staggerClass = `stagger-${Math.min(4, idx + 1)}`;
                    return (
                      <article
                        key={server.id}
                        className={`server-card glass-card-interactive reveal-item ${staggerClass}`}
                        onPointerMove={handleCardPointerMove}
                        onPointerLeave={handleCardPointerLeave}
                      >
                        <span className="glass-sheen" aria-hidden="true" />
                        <div className="server-cover" aria-hidden="true">
                          {coverImage && (
                            <img
                              src={coverImage}
                              alt=""
                              width={server.bannerUrl ? 440 : 128}
                              height={server.bannerUrl ? 80 : 128}
                              loading="lazy"
                              decoding="async"
                              className={server.bannerUrl ? 'server-cover-img' : 'server-cover-blur'}
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <div className="server-cover-shade" />
                        </div>

                        <div className="server-body">
                          <div className="server-head-row">
                            <AvatarImage
                              src={server.iconUrl}
                              name={server.name}
                              width={56}
                              height={56}
                              className="server-avatar"
                              fallbackClassName="server-avatar server-avatar-fallback"
                            />
                            {server.role && (
                              <span className="server-role-badge">{server.role}</span>
                            )}
                          </div>

                          <div className="server-meta">
                            <h3 className="server-name">{server.name}</h3>
                            {server.description && (
                              <p className="server-desc">{server.description}</p>
                            )}
                            <div className="server-live-pills">
                              <span className="live-pill live-pill-online">
                                <span className="online-dot" aria-hidden="true" />
                                <span className="tabular">{formatNum(server.onlineCount)} Online</span>
                              </span>
                              <span className="live-pill tabular">
                                {formatNum(server.memberCount)} Members
                              </span>
                              {server.inviteUrl && (
                                <a
                                  href={server.inviteUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="live-pill server-invite-link"
                                >
                                  Open Invite
                                </a>
                              )}
                            </div>
                          </div>

                          {hasBots && (
                            <div className="server-note-list">
                              {server.bots.map((bot) => (
                                <div key={bot.id} className="server-note-row">
                                  <AvatarImage
                                    src={bot.avatarUrl}
                                    name={bot.name}
                                    width={22}
                                    height={22}
                                    className="server-note-avatar"
                                    fallbackClassName="server-note-avatar bot-avatar-fallback"
                                  />
                                  <span className="server-note-text">Running {bot.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Sheet 3: Lately (Understated Expandable List) & Quiet Footer */}
          <section className="sheet sheet-lately" id="lately">
            <div className="container lately-container">
              <div className="section-header-center reveal-item">
                <h2 className="section-title">Lately</h2>
                <p className="section-subtitle">
                  A few side projects I have been tinkering with on Discord and Roblox. Click any note to read more.
                </p>
              </div>

              {loading ? (
                <div className="lately-list" role="status" aria-label="Loading recent notes">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="skeleton-lately-row" aria-hidden="true" />
                  ))}
                </div>
              ) : error ? (
                <div className="inline-glass-state inline-state-error" role="alert">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="btn btn-glass btn-sm"
                    onClick={() => loadPortfolio({ manual: true })}
                  >
                    Retry
                  </button>
                </div>
              ) : latelyItems.length === 0 ? (
                <div className="inline-glass-state">
                  Nothing added here right now.
                </div>
              ) : (
                <div className="lately-list reveal-item stagger-1">
                  {latelyItems.map((item) => {
                    const isOpen = expandedItemId === item.id;
                    const panelId = `lately-panel-${item.id}`;
                    return (
                      <article
                        key={item.id}
                        className={`lately-row ${isOpen ? 'is-open' : ''}`}
                      >
                        <button
                          type="button"
                          className="lately-trigger"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggleLatelyItem(item.id)}
                        >
                          {item.kind === 'bot' ? (
                            <AvatarImage
                              src={item.avatarUrl}
                              name={item.name}
                              width={38}
                              height={38}
                              className="lately-avatar"
                              fallbackClassName="lately-avatar bot-avatar-fallback"
                            />
                          ) : (
                            <span className="lately-icon" aria-hidden="true">
                              {item.icon === 'shield' ? <IconShield size={18} /> : <IconMusic size={18} />}
                            </span>
                          )}

                          <span className="lately-main">
                            <span className="lately-title-row">
                              <span className="lately-name">{item.name}</span>
                              <span className="lately-kind">{item.tag}</span>
                            </span>
                            <span className="lately-summary">{item.summary}</span>
                          </span>

                          <IconChevronDown
                            size={16}
                            className={`lately-chevron ${isOpen ? 'is-open' : ''}`}
                          />
                        </button>

                        <div
                          id={panelId}
                          className={`lately-panel-outer ${isOpen ? 'is-open' : ''}`}
                          aria-hidden={!isOpen}
                        >
                          <div className="lately-panel-inner">
                            <p className="lately-desc">{item.description}</p>
                            {item.highlights.length > 0 && (
                              <ul className="lately-highlights">
                                {item.highlights.map((point) => (
                                  <li key={point} className="lately-highlight-item">
                                    <IconCheck size={14} />
                                    <span>{point}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {item.metaLine && (
                              <div className="lately-meta">{item.metaLine}</div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            <footer className="quiet-footer">
              <div className="container quiet-footer-bar">
                <div className="footer-owner-wrap">
                  <img src="/logo.webp?v=3" alt="" width={20} height={20} loading="lazy" decoding="async" className="footer-logo" />
                  <span className="footer-owner">Bivolax</span>
                </div>

                <div className="contact-inline" aria-label="Contact links">
                  <a
                    href={discordDisplay.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-link"
                  >
                    @{discordDisplay.username} on Discord
                  </a>
                </div>

                <button
                  type="button"
                  className="btn-motion-toggle"
                  aria-pressed={motionPaused}
                  onClick={() => setMotionPaused(prev => !prev)}
                >
                  {motionPaused ? <IconPlay size={14} /> : <IconPause size={14} />}
                  <span>{motionPaused ? 'Play Motion' : 'Pause Motion'}</span>
                </button>
              </div>
              <div className="footer-wordmark" aria-hidden="true">BIVOLAX</div>
            </footer>
          </section>
        </main>
      </div>
    </>
  );
}
