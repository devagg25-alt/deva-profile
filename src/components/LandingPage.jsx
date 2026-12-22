import React, { useState, useEffect, useCallback, useRef } from 'react';
import GalaxyBackground from './GalaxyBackground.jsx';
import GhostMorphBackdrop from './GhostMorphBackdrop.jsx';
import LandingNavbar from './LandingNavbar.jsx';
import {
  IconCheck,
  IconCopy,
  IconMusic,
  IconPause,
  IconPlay,
  IconShield
} from './Icons.jsx';

const SECTION_IDS = ['overview', 'servers', 'bots', 'roblox'];

function formatNum(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '0';
  return value.toLocaleString('en-US');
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
  const [refreshing, setRefreshing] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const [error, setError] = useState(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const [activeSection, setActiveSection] = useState('overview');
  const [emailCopied, setEmailCopied] = useState(false);

  const syncedTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  const loadPortfolio = useCallback(async ({ manual = false } = {}) => {
    if (manual) {
      setRefreshing(true);
      setJustSynced(false);
      if (syncedTimerRef.current) window.clearTimeout(syncedTimerRef.current);
    } else {
      setLoading(true);
    }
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
        if (!res.ok) throw new Error(`Unable to load live data (HTTP ${res.status})`);
        data = await res.json();
      }
      setPortfolio(data);
      if (manual) {
        setJustSynced(true);
        syncedTimerRef.current = window.setTimeout(() => {
          setJustSynced(false);
        }, 1800);
      }
    } catch (err) {
      setError(err.message || 'Unable to load live Discord data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPortfolio({ manual: false });
    return () => {
      if (syncedTimerRef.current) window.clearTimeout(syncedTimerRef.current);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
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
        setActiveSection('roblox');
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

  const summary = portfolio?.summary;
  const servers = portfolio?.servers || [];
  const bots = portfolio?.bots || [];
  const robloxSystems = portfolio?.robloxSystems || [];
  const contactLinks = portfolio?.profile?.contactLinks || [
    { label: 'devagg25@gmail.com', url: 'mailto:devagg25@gmail.com', external: false },
    { label: 'WhatsApp: 083164415263', url: 'https://wa.me/6283164415263', external: true }
  ];

  // Choreographed IntersectionObserver reveals (re-runs once async portfolio data mounts)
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
  }, [loading, servers.length, bots.length, robloxSystems.length]);

  const handleCopyEmail = useCallback(async (email) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(email);
      } else {
        const input = document.createElement('textarea');
        input.value = email;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setEmailCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setEmailCopied(false);
      }, 1800);
    } catch {}
  }, []);

  return (
    <>
      <GalaxyBackground paused={motionPaused} />
      <GhostMorphBackdrop paused={motionPaused} />

      <div className="landing-shell" id="top">
        <a href="#main-content" className="skip-link">Skip to main content</a>

        <LandingNavbar
          activeSection={activeSection}
          refreshing={refreshing}
          justSynced={justSynced}
          onRefresh={() => loadPortfolio({ manual: true })}
        />

        <main id="main-content">
          {/* Section 1: Hero & Live Community Stats */}
          <section className="sheet sheet-hero" id="overview">
            <div className="container hero-center">
              <h1 className="hero-title">
                Always Building.
              </h1>
              <p className="hero-lead">
                I'm Deva. I adapt fast and build whatever is needed.
              </p>

              <div className="hero-ctas">
                <a href="#servers" className="btn btn-primary">
                  View Managed Servers
                </a>
                <a href="#bots" className="btn btn-glass">
                  Explore My Work
                </a>
              </div>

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
              ) : (
                <div
                  className="telemetry-bar glass-card-interactive"
                  aria-label="Live community statistics"
                  onPointerMove={handleCardPointerMove}
                  onPointerLeave={handleCardPointerLeave}
                >
                  <span className="glass-sheen" aria-hidden="true" />
                  <div className="telemetry-item">
                    <span className="telemetry-num tabular">
                      {loading ? '...' : formatNum(summary?.managedServers)}
                    </span>
                    <span className="telemetry-lbl">Managed Servers</span>
                  </div>
                  <div className="telemetry-item">
                    <span className="telemetry-num tabular">
                      {loading ? '...' : formatNum(summary?.totalMembers)}
                    </span>
                    <span className="telemetry-lbl">Total Members</span>
                  </div>
                  <div className="telemetry-item">
                    <span className="telemetry-num tabular">
                      {loading ? '...' : formatNum(summary?.onlineMembers)}
                    </span>
                    <span className="telemetry-lbl">Online Now</span>
                  </div>
                  <div className="telemetry-item">
                    <span className="telemetry-num tabular">
                      {loading ? '...' : formatNum(summary?.totalSystems ?? 5)}
                    </span>
                    <span className="telemetry-lbl">Systems Built</span>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Managed Discord Servers */}
          <section className="sheet sheet-servers" id="servers">
            <div className="container">
              <div className="section-header-center reveal-item">
                <h2 className="section-title">Servers I Manage</h2>
                <p className="section-subtitle">
                  Live Discord communities I manage and moderate, updated directly from Discord.
                </p>
              </div>

              {loading ? (
                <div className="server-grid server-grid-two" role="status" aria-label="Loading live Discord servers">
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
                  No Discord servers are connected right now.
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
                              {server.boostCount > 0 && (
                                <span className="live-pill tabular">
                                  {formatNum(server.boostCount)} Boosts
                                </span>
                              )}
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
                            <div className="server-bots-block">
                              <div className="server-bots-label">
                                Bots by Deva
                              </div>

                              <div className="server-bot-list">
                                {server.bots.map(bot => (
                                  <div key={bot.id} className="server-bot-item">
                                    <div className="server-bot-left">
                                      <AvatarImage
                                        src={bot.avatarUrl}
                                        name={bot.name}
                                        width={32}
                                        height={32}
                                        className="server-bot-avatar"
                                        fallbackClassName="server-bot-avatar bot-avatar-fallback"
                                      />
                                      <div className="server-bot-info">
                                        <div className="server-bot-name">{bot.name}</div>
                                        <div className="server-bot-sub">{bot.role}</div>
                                      </div>
                                    </div>
                                    <span className="creator-badge">Built by Deva</span>
                                  </div>
                                ))}
                              </div>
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

          {/* Section 3: Custom Discord Bots */}
          <section className="sheet sheet-bots" id="bots">
            <div className="container bots-container">
              <div className="section-header-center reveal-item">
                <h2 className="section-title">Bots Built by Deva</h2>
                <p className="section-subtitle">
                  Custom Discord bots created for community chat, voice interaction, music, and member identity.
                </p>
              </div>

              {loading ? (
                <div className="triad-grid" role="status" aria-label="Loading custom Discord bots">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="skeleton-card skeleton-bot" aria-hidden="true" />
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
              ) : bots.length === 0 ? (
                <div className="inline-glass-state">
                  No bots are available to display right now.
                </div>
              ) : (
                <div className="triad-grid">
                  {bots.map((bot, idx) => {
                    const isFlagship = bot.id === 'vircy-ai';
                    const presenceText = bot.guildCount > 0
                      ? `Active in ${bot.guildCount} ${bot.guildCount === 1 ? 'Server' : 'Servers'}`
                      : 'Ready to Invite';
                    const staggerClass = `stagger-${Math.min(3, idx + 1)}`;

                    return (
                      <article
                        key={bot.id}
                        className={`bot-card ${isFlagship ? 'bot-card-flagship' : 'glass-card-interactive'} reveal-item ${staggerClass}`}
                        onPointerMove={isFlagship ? undefined : handleCardPointerMove}
                        onPointerLeave={isFlagship ? undefined : handleCardPointerLeave}
                      >
                        {!isFlagship && <span className="glass-sheen" aria-hidden="true" />}
                        <div className="card-inner">
                          <div className="bot-card-identity">
                            <AvatarImage
                              src={bot.avatarUrl}
                              name={bot.name}
                              width={52}
                              height={52}
                              className="bot-avatar"
                              fallbackClassName={`bot-avatar bot-avatar-fallback ${isFlagship ? 'bot-avatar-fallback-invert' : ''}`}
                            />
                            <div className="bot-card-title-group">
                              <h3 className="bot-card-name">{bot.name}</h3>
                              <div className="bot-tag">
                                {bot.tag || bot.role}
                              </div>
                            </div>
                          </div>

                          <p className="bot-desc">{bot.description}</p>

                          <ul className="bot-features">
                            {(bot.highlights || []).slice(0, 3).map(item => (
                              <li key={item} className="bot-feature-item">
                                <IconCheck size={15} />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="bot-card-foot card-inner">
                          <div className="bot-foot-meta">
                            <span className="bot-presence">{presenceText}</span>
                            <span className="bot-stat tabular">{bot.statText}</span>
                          </div>
                          <span className={`creator-badge ${isFlagship ? 'creator-badge-invert' : ''}`}>
                            Built by Deva
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Roblox Systems & Footer */}
          <section className="sheet sheet-roblox" id="roblox">
            <div className="container roblox-container">
              <div className="section-header-center reveal-item">
                <h2 className="section-title">Roblox Systems Built by Deva</h2>
                <p className="section-subtitle">
                  Desktop and mobile tools crafted for Roblox creators and authorized game security teams.
                </p>
              </div>

              {loading ? (
                <div className="roblox-grid" role="status" aria-label="Loading Roblox systems">
                  {[0, 1].map((idx) => (
                    <div key={idx} className="skeleton-card skeleton-roblox" aria-hidden="true" />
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
              ) : robloxSystems.length === 0 ? (
                <div className="inline-glass-state">
                  No Roblox systems are listed right now.
                </div>
              ) : (
                <div className="roblox-grid">
                  {robloxSystems.map((system, idx) => (
                    <article
                      key={system.id}
                      className={`roblox-card glass-card-interactive reveal-item stagger-${Math.min(2, idx + 1)}`}
                      onPointerMove={handleCardPointerMove}
                      onPointerLeave={handleCardPointerLeave}
                    >
                      <span className="glass-sheen" aria-hidden="true" />
                      <div className="card-inner">
                        <div className="roblox-card-head">
                          <span className="roblox-icon-badge" aria-hidden="true">
                            {system.icon === 'shield' ? <IconShield size={22} /> : <IconMusic size={22} />}
                          </span>
                          <span className="roblox-platform-pill">{system.platform}</span>
                        </div>

                        <h3 className="roblox-card-name">{system.name}</h3>
                        <div className="roblox-role">{system.role}</div>
                        <p className="bot-desc">{system.description}</p>

                        <ul className="bot-features">
                          {(system.highlights || []).slice(0, 3).map(item => (
                            <li key={item} className="bot-feature-item">
                              <IconCheck size={15} />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="bot-card-foot card-inner">
                        <div className="bot-foot-meta">
                          <span className="bot-presence">{system.statusLabel}</span>
                          <span className="bot-stat tabular">{system.statText}</span>
                        </div>
                        <span className="creator-badge">Built by Deva</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <footer className="quiet-footer">
              <div className="container quiet-footer-bar">
                <div className="footer-owner-wrap">
                  <img src="/logo.webp?v=3" alt="" width={20} height={20} loading="lazy" decoding="async" className="footer-logo" />
                  <span className="footer-owner">Deva Taufik Pratama</span>
                </div>

                <div className="contact-inline" aria-label="Contact links">
                  {contactLinks.map(link => {
                    const isEmail = typeof link.url === 'string' && link.url.startsWith('mailto:');
                    if (isEmail) {
                      return (
                        <div key={link.label} className="email-copy-group">
                          <a href={link.url} className="contact-link">
                            {link.label}
                          </a>
                          <button
                            type="button"
                            className={`btn-copy-email ${emailCopied ? 'is-copied' : ''}`}
                            aria-label={emailCopied ? 'Email copied' : 'Copy email address'}
                            onClick={() => handleCopyEmail(link.label)}
                          >
                            {emailCopied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                            <span>{emailCopied ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      );
                    }
                    return (
                      <a
                        key={link.label}
                        href={link.url}
                        className="contact-link"
                        {...(link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                      >
                        {link.label}
                      </a>
                    );
                  })}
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
              <div className="footer-wordmark" aria-hidden="true">DEVA PROFILE</div>
            </footer>
          </section>
        </main>
      </div>
    </>
  );
}
