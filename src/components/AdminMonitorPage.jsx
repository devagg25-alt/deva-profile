import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GalaxyBackground from './GalaxyBackground.jsx';
import {
  IconArrowLeft,
  IconCheck,
  IconCopy,
  IconLock,
  IconLogout,
  IconRefresh,
  IconShield
} from './Icons.jsx';
import '../styles/admin.css';

const CHANNEL_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text' },
  { id: 'voice', label: 'Voice' },
  { id: 'category', label: 'Category' },
  { id: 'announcement', label: 'News' },
  { id: 'forum', label: 'Forum' }
];

function getInitials(name) {
  if (!name) return 'SV';
  const cleaned = String(name).replace(/[^A-Za-z0-9\s]/g, '').trim();
  if (!cleaned) return 'SV';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatNumber(n) {
  return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : 'N/A';
}

function formatTime(iso) {
  if (!iso) return 'Not scanned yet';
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return 'Just now';
  }
}

function formatExpiry(iso) {
  if (!iso) return 'Never (Permanent)';
  try {
    return new Date(iso).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function latencyTone(ms) {
  if (typeof ms !== 'number') return 'is-bad';
  if (ms <= 450) return '';
  if (ms <= 900) return 'is-warn';
  return 'is-bad';
}

export default function AdminMonitorPage() {
  const [booting, setBooting] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [authConfigured, setAuthConfigured] = useState(true);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const passwordInputRef = useRef(null);

  const [monitorData, setMonitorData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [selectedServerId, setSelectedServerId] = useState(null);
  const [activeTab, setActiveTab] = useState('channels');
  const [channelFilter, setChannelFilter] = useState('all');
  const [channelQuery, setChannelQuery] = useState('');
  const [roleQuery, setRoleQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Server Monitor | Dev profile';
    return () => {
      document.title = previousTitle;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const fetchMonitor = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoadingData(true);
    }
    setDataError('');

    try {
      const res = await fetch('/api/admin/monitor', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });

      if (res.status === 401) {
        setAuthenticated(false);
        setMonitorData(null);
        setLoginError('Session expired. Please sign in again.');
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        throw new Error(data?.error || 'Unable to load server monitor data.');
      }

      setMonitorData(data);
      setSelectedServerId((prev) => {
        if (prev && data.servers?.some((s) => s.id === prev)) return prev;
        const firstBotGuild = data.servers?.find((s) => s.inspectionMode === 'bot');
        return firstBotGuild?.id || data.servers?.[0]?.id || null;
      });
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to reach Discord monitor API.');
    } finally {
      setLoadingData(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch('/api/admin/session', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;

        if (data?.authenticated) {
          setAuthenticated(true);
          setAuthConfigured(true);
          await fetchMonitor({ silent: false });
        } else {
          setAuthenticated(false);
          setAuthConfigured(data?.configured !== false);
        }
      } catch {
        if (!active) return;
        setAuthenticated(false);
      } finally {
        if (active) setBooting(false);
      }
    }
    checkSession();
    return () => {
      active = false;
    };
  }, [fetchMonitor]);

  useEffect(() => {
    if (!authenticated || !autoRefresh) return undefined;
    const id = setInterval(() => {
      if (!document.hidden) {
        fetchMonitor({ silent: true });
      }
    }, 30000);
    return () => clearInterval(id);
  }, [authenticated, autoRefresh, fetchMonitor]);

  async function handleLogin(e) {
    e.preventDefault();
    if (!password.trim() || loginBusy) return;

    setLoginBusy(true);
    setLoginError('');

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password })
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        setLoginError(data?.error || 'Incorrect password.');
        setPassword('');
        setTimeout(() => passwordInputRef.current?.focus(), 0);
        return;
      }

      setPassword('');
      setAuthenticated(true);
      await fetchMonitor({ silent: false });
    } catch {
      setLoginError('Network error while signing in. Please try again.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch {
      // Clear local UI state regardless of network response.
    }
    setAutoRefresh(false);
    setAuthenticated(false);
    setMonitorData(null);
    setSelectedServerId(null);
    setLoginError('');
  }

  async function handleCopy(text, key) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
    } catch {
      const area = document.createElement('textarea');
      area.value = String(text);
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(area);
    }
    setCopiedKey(key);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(''), 1800);
  }

  function handleSelectServer(server) {
    setSelectedServerId(server.id);
    setChannelFilter('all');
    setChannelQuery('');
    setRoleQuery('');
    if (server.inspectionMode !== 'bot' && activeTab !== 'info') {
      setActiveTab('info');
    } else if (server.inspectionMode === 'bot' && activeTab === 'info') {
      setActiveTab('channels');
    }
  }

  const servers = monitorData?.servers || [];
  const bots = monitorData?.bots || [];
  const summary = monitorData?.summary || null;

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId) || servers[0] || null,
    [servers, selectedServerId]
  );

  const filteredChannels = useMemo(() => {
    const list = selectedServer?.channels || [];
    const q = channelQuery.trim().toLowerCase();
    return list.filter((ch) => {
      if (channelFilter !== 'all' && ch.type !== channelFilter) return false;
      if (q && !String(ch.name || '').toLowerCase().includes(q) && !String(ch.id || '').includes(q)) {
        return false;
      }
      return true;
    });
  }, [selectedServer, channelFilter, channelQuery]);

  const filteredRoles = useMemo(() => {
    const list = selectedServer?.roles || [];
    const q = roleQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) => String(r.name || '').toLowerCase().includes(q) || String(r.id || '').includes(q)
    );
  }, [selectedServer, roleQuery]);

  if (booting) {
    return (
      <div className="admin-shell">
        <GalaxyBackground paused={false} />
        <div className="boot-screen" style={{ position: 'relative', zIndex: 2, background: 'transparent' }} role="status" aria-live="polite">
          <div className="boot-spinner" aria-hidden="true" />
          <span>Checking session...</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="admin-shell">
        <GalaxyBackground paused={false} />
        <div className="admin-content admin-login-shell">
          <main className="admin-login-card" aria-labelledby="admin-login-heading">
            <div className="admin-login-brand">
              <img src="/logo.png?v=2" alt="" className="admin-login-logo" />
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17 }}>
                Dev profile
              </span>
              <span className="admin-badge-private" style={{ marginLeft: 'auto' }}>
                <IconLock size={12} />
                Private
              </span>
            </div>

            <h1 id="admin-login-heading" className="admin-login-title">
              Server Monitor
            </h1>
            <p className="admin-login-sub">
              Private Discord dashboard for checking live servers, channels, roles, bot latency, and invite health.
            </p>

            {!authConfigured ? (
              <div className="admin-error-banner" role="alert">
                <IconShield size={16} />
                <span>Admin password is not configured on Cloudflare Workers yet.</span>
              </div>
            ) : null}

            {loginError ? (
              <div className="admin-error-banner" role="alert" aria-live="assertive">
                <IconShield size={16} />
                <span>{loginError}</span>
              </div>
            ) : null}

            <form onSubmit={handleLogin} noValidate>
              <label htmlFor="admin-password-input" className="admin-field-label">
                Access Password
              </label>
              <div className="admin-input-wrap">
                <input
                  ref={passwordInputRef}
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  className="admin-input admin-input-pw"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  className="admin-pw-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              <button
                type="submit"
                className="btn btn-primary admin-submit-btn"
                disabled={loginBusy || !password.trim() || !authConfigured}
              >
                {loginBusy ? 'Verifying...' : 'Open Monitor'}
              </button>
            </form>

            <div className="admin-login-footer">
              <a href="/" className="admin-back-link">
                <IconArrowLeft size={15} />
                Back to Public Site
              </a>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                noindex
              </span>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <GalaxyBackground paused={true} />
      <div className="admin-content">
        <header className="admin-header">
          <div className="admin-container admin-header-inner">
            <div className="admin-brand-group">
              <a href="/" className="admin-brand-link" aria-label="Go to Dev profile public site">
                <img src="/logo.png?v=2" alt="" className="admin-login-logo" />
                <span>Server Monitor</span>
              </a>
              <span className="admin-badge-private">
                <span className="admin-live-dot" aria-hidden="true" />
                Live
              </span>
            </div>

            <div className="admin-actions">
              <button
                type="button"
                className={`admin-toggle-btn ${autoRefresh ? 'is-active' : ''}`}
                aria-pressed={autoRefresh}
                onClick={() => setAutoRefresh((v) => !v)}
              >
                <span className="admin-live-dot" aria-hidden="true" />
                Auto 30s
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={refreshing || loadingData}
                onClick={() => fetchMonitor({ silent: true })}
              >
                <IconRefresh size={15} className={refreshing ? 'spin-icon' : ''} />
                {refreshing ? 'Syncing...' : 'Refresh'}
              </button>
              <a href="/" className="btn btn-secondary btn-sm">
                <IconArrowLeft size={15} />
                Public Site
              </a>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleLogout}
              >
                <IconLogout size={15} />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="admin-main">
          <div className="admin-container">
            <div className="admin-status-row">
              <div className="admin-status-meta">
                <span>Last scan: {formatTime(monitorData?.scannedAt)}</span>
                {autoRefresh ? <span>Auto refresh active (30s)</span> : null}
              </div>
              <div className="admin-status-meta">
                <span>
                  {summary
                    ? `${summary.botConnectedServers} Bot-Connected / ${summary.inviteTrackedServers} Invite-Tracked`
                    : 'Loading telemetry...'}
                </span>
              </div>
            </div>

            {dataError ? (
              <div className="admin-error-banner" role="alert">
                <IconShield size={16} />
                <span>{dataError}</span>
              </div>
            ) : null}

            {Array.isArray(monitorData?.warnings) && monitorData.warnings.length > 0 ? (
              <div className="admin-warning-bar" role="status">
                {monitorData.warnings[0]}
              </div>
            ) : null}

            {loadingData && !monitorData ? (
              <div className="admin-empty-box" role="status">
                <strong>Scanning Discord API...</strong>
                Fetching live guild counts, channels, roles, bot latencies, and invite status.
              </div>
            ) : null}

            {summary ? (
              <section className="admin-kpi-grid" aria-label="Discord monitoring overview">
                <div className="admin-kpi-card">
                  <div className="admin-kpi-label">Tracked Servers</div>
                  <div className="admin-kpi-value tabular">{formatNumber(summary.totalServers)}</div>
                  <div className={`admin-kpi-sub ${summary.brokenInvites > 0 ? 'is-bad' : 'is-good'}`}>
                    {summary.brokenInvites > 0
                      ? `${summary.brokenInvites} invite issue`
                      : `${summary.activeInvites} invites active`}
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-label">Total Members</div>
                  <div className="admin-kpi-value tabular">{formatNumber(summary.totalMembers)}</div>
                  <div className="admin-kpi-sub is-good tabular">
                    {formatNumber(summary.onlineMembers)} online ({summary.onlineRatio}%)
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-label">Server Assets</div>
                  <div className="admin-kpi-value tabular">{formatNumber(summary.totalChannels)}</div>
                  <div className="admin-kpi-sub tabular">
                    {formatNumber(summary.totalRoles)} roles / {formatNumber(summary.totalBoosts)} boosts
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-label">Bots Verified</div>
                  <div className="admin-kpi-value tabular">
                    {summary.verifiedBots}/{summary.totalBots}
                  </div>
                  <div className={`admin-kpi-sub tabular ${latencyTone(summary.avgBotLatencyMs)}`}>
                    {typeof summary.avgBotLatencyMs === 'number'
                      ? `Avg ${summary.avgBotLatencyMs} ms REST`
                      : 'Latency unavailable'}
                  </div>
                </div>
              </section>
            ) : null}

            {monitorData ? (
              <div className="admin-workspace">
                {/* Left Rail: Server List & Bot Health */}
                <aside className="admin-rail" aria-label="Server and bot selector">
                  <section className="admin-panel">
                    <div className="admin-panel-head">
                      <h2 className="admin-panel-title">Discord Servers</h2>
                      <span className="admin-panel-count tabular">{servers.length}</span>
                    </div>
                    <div className="admin-server-list" role="list">
                      {servers.map((server) => {
                        const isSelected = selectedServer?.id === server.id;
                        const isBroken = server.inviteHealth && server.inviteHealth.status !== 'active' && server.inspectionMode !== 'bot';
                        const modeClass = server.inspectionMode === 'bot'
                          ? 'is-bot'
                          : isBroken
                            ? 'is-broken'
                            : 'is-invite';
                        const modeLabel = server.inspectionMode === 'bot'
                          ? 'Bot'
                          : isBroken
                            ? server.inviteHealth.status
                            : 'Invite';

                        return (
                          <button
                            key={server.id}
                            type="button"
                            className={`admin-server-item ${isSelected ? 'is-selected' : ''}`}
                            aria-current={isSelected ? 'true' : undefined}
                            onClick={() => handleSelectServer(server)}
                          >
                            {server.iconUrl ? (
                              <img src={server.iconUrl} alt="" className="admin-server-icon" />
                            ) : (
                              <span className="admin-server-icon-fallback">{getInitials(server.name)}</span>
                            )}
                            <div className="admin-server-meta">
                              <div className="admin-server-name">{server.name}</div>
                              <div className="admin-server-sub tabular">
                                <span>
                                  {server.memberCount != null
                                    ? `${formatNumber(server.memberCount)} mem`
                                    : 'Unreachable'}
                                </span>
                                {server.onlineCount != null ? (
                                  <span>{formatNumber(server.onlineCount)} on</span>
                                ) : null}
                              </div>
                            </div>
                            <span className={`admin-mode-pill ${modeClass}`}>{modeLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="admin-panel">
                    <div className="admin-panel-head">
                      <h2 className="admin-panel-title">Bot API Health</h2>
                      <span className="admin-panel-count tabular">
                        {bots.filter((b) => b.status === 'online').length}/{bots.length}
                      </span>
                    </div>
                    <div className="admin-bot-list">
                      {bots.map((bot) => (
                        <div key={bot.id} className="admin-bot-row">
                          {bot.avatarUrl ? (
                            <img src={bot.avatarUrl} alt="" className="admin-bot-avatar" />
                          ) : (
                            <span className="admin-bot-avatar-fallback">{getInitials(bot.name)}</span>
                          )}
                          <div className="admin-bot-info">
                            <div className="admin-bot-name">{bot.name}</div>
                            <div className="admin-bot-tag">
                              {bot.tag || bot.status} / {bot.guildCount} guild
                            </div>
                          </div>
                          <div className="admin-bot-latency tabular">
                            <div className={`admin-bot-latency-val ${latencyTone(bot.latencyMs)}`}>
                              {typeof bot.latencyMs === 'number' ? `${bot.latencyMs} ms` : 'ERR'}
                            </div>
                            <div style={{ color: 'var(--ink-muted)', fontSize: 10 }}>
                              {bot.status === 'online' ? 'OK' : 'DOWN'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </aside>

                {/* Right Pane: Server Inspector */}
                <section className="admin-panel" aria-label="Selected server details">
                  {selectedServer ? (
                    <>
                      <div className="admin-inspector-banner">
                        {selectedServer.bannerUrl ? (
                          <img src={selectedServer.bannerUrl} alt="" />
                        ) : null}
                      </div>

                      <div className="admin-inspector-head">
                        <div className="admin-inspector-identity">
                          {selectedServer.iconUrl ? (
                            <img src={selectedServer.iconUrl} alt="" className="admin-inspector-icon" />
                          ) : (
                            <span className="admin-inspector-icon-fallback">
                              {getInitials(selectedServer.name)}
                            </span>
                          )}
                          <div className="admin-inspector-titles">
                            <h2 className="admin-inspector-name">{selectedServer.name}</h2>
                            <div className="admin-inspector-badges">
                              <span
                                className={`admin-mode-pill ${
                                  selectedServer.inspectionMode === 'bot'
                                    ? 'is-bot'
                                    : selectedServer.inviteHealth?.status === 'active'
                                      ? 'is-invite'
                                      : 'is-broken'
                                }`}
                              >
                                {selectedServer.inspectionMode === 'bot'
                                  ? 'Bot Full Access'
                                  : selectedServer.inviteHealth?.status === 'active'
                                    ? 'Invite Monitor'
                                    : 'Invite Alert'}
                              </span>
                              {selectedServer.role ? (
                                <span className="admin-tag">{selectedServer.role}</span>
                              ) : null}
                              <button
                                type="button"
                                className="admin-id-btn"
                                onClick={() => handleCopy(selectedServer.id, `srv-${selectedServer.id}`)}
                              >
                                {copiedKey === `srv-${selectedServer.id}` ? (
                                  <IconCheck size={12} />
                                ) : (
                                  <IconCopy size={12} />
                                )}
                                <span>
                                  {copiedKey === `srv-${selectedServer.id}`
                                    ? 'Copied'
                                    : `ID: ${selectedServer.id}`}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {selectedServer.inviteUrl ? (
                          <a
                            href={selectedServer.inviteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary btn-sm"
                          >
                            Open Invite
                          </a>
                        ) : null}
                      </div>

                      {selectedServer.description ? (
                        <p className="admin-inspector-desc">{selectedServer.description}</p>
                      ) : null}

                      <div className="admin-mini-stats">
                        <div className="admin-mini-stat">
                          <div className="admin-mini-stat-label">Members</div>
                          <div className="admin-mini-stat-val tabular">
                            {formatNumber(selectedServer.memberCount)}
                          </div>
                        </div>
                        <div className="admin-mini-stat">
                          <div className="admin-mini-stat-label">Online</div>
                          <div className="admin-mini-stat-val tabular" style={{ color: 'var(--status-online)' }}>
                            {formatNumber(selectedServer.onlineCount)}
                            {typeof selectedServer.onlineRatio === 'number' ? (
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginLeft: 6 }}>
                                {selectedServer.onlineRatio}%
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="admin-mini-stat">
                          <div className="admin-mini-stat-label">Boosts</div>
                          <div className="admin-mini-stat-val tabular">
                            {formatNumber(selectedServer.boostCount || 0)}
                            {selectedServer.boostTier > 0 ? (
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginLeft: 6 }}>
                                L{selectedServer.boostTier}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="admin-mini-stat">
                          <div className="admin-mini-stat-label">Security</div>
                          <div className="admin-mini-stat-val" style={{ fontSize: 15 }}>
                            {selectedServer.verificationLevel || 'Invite Only'}
                          </div>
                        </div>
                      </div>

                      <div className="admin-tabs" role="tablist" aria-label="Server inspector tabs">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'channels'}
                          className={`admin-tab ${activeTab === 'channels' ? 'is-active' : ''}`}
                          onClick={() => setActiveTab('channels')}
                        >
                          Channels
                          <span className="admin-tab-count tabular">
                            {selectedServer.channelCounts?.total || 0}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'roles'}
                          className={`admin-tab ${activeTab === 'roles' ? 'is-active' : ''}`}
                          onClick={() => setActiveTab('roles')}
                        >
                          Roles
                          <span className="admin-tab-count tabular">
                            {selectedServer.roles?.length || 0}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'info'}
                          className={`admin-tab ${activeTab === 'info' ? 'is-active' : ''}`}
                          onClick={() => setActiveTab('info')}
                        >
                          Bots &amp; Invite
                          <span className="admin-tab-count tabular">
                            {selectedServer.bots?.length || 0}
                          </span>
                        </button>
                      </div>

                      <div className="admin-tab-body" role="tabpanel">
                        {activeTab === 'channels' ? (
                          selectedServer.inspectionMode === 'bot' ? (
                            <>
                              <div className="admin-toolbar">
                                <input
                                  type="search"
                                  className="admin-search"
                                  placeholder="Search channel name or ID..."
                                  value={channelQuery}
                                  onChange={(e) => setChannelQuery(e.target.value)}
                                  aria-label="Search channels"
                                />
                                <div className="admin-filter-pills">
                                  {CHANNEL_FILTERS.map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      className={`admin-pill-btn ${channelFilter === f.id ? 'is-active' : ''}`}
                                      onClick={() => setChannelFilter(f.id)}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {filteredChannels.length === 0 ? (
                                <div className="admin-empty-box">
                                  <strong>No matching channels</strong>
                                  Try clearing the search query or switching the channel filter.
                                </div>
                              ) : (
                                <div className="admin-data-list">
                                  {filteredChannels.map((ch) => (
                                    <div
                                      key={ch.id}
                                      className={`admin-channel-row ${ch.type === 'category' ? 'is-category' : ''}`}
                                    >
                                      <div className="admin-channel-main">
                                        <span className="admin-channel-type">{ch.type}</span>
                                        <span className="admin-channel-name">{ch.name}</span>
                                      </div>
                                      <div className="admin-channel-right">
                                        {ch.nsfw ? <span className="admin-nsfw-tag">NSFW</span> : null}
                                        <button
                                          type="button"
                                          className="admin-id-btn"
                                          onClick={() => handleCopy(ch.id, `ch-${ch.id}`)}
                                          aria-label={`Copy ID for ${ch.name}`}
                                        >
                                          {copiedKey === `ch-${ch.id}` ? (
                                            <IconCheck size={11} />
                                          ) : (
                                            <IconCopy size={11} />
                                          )}
                                          <span>{copiedKey === `ch-${ch.id}` ? 'Copied' : 'ID'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="admin-empty-box">
                              <strong>Channels need a bot inside this server</strong>
                              Discord only shares full channel lists with bots that have joined the guild. Invite one of your bots here to unlock live channel inspection.
                            </div>
                          )
                        ) : null}

                        {activeTab === 'roles' ? (
                          selectedServer.inspectionMode === 'bot' ? (
                            <>
                              <div className="admin-toolbar">
                                <input
                                  type="search"
                                  className="admin-search"
                                  placeholder="Search role name or ID..."
                                  value={roleQuery}
                                  onChange={(e) => setRoleQuery(e.target.value)}
                                  aria-label="Search roles"
                                />
                                <span className="admin-panel-count tabular">
                                  {filteredRoles.length} shown
                                </span>
                              </div>

                              {filteredRoles.length === 0 ? (
                                <div className="admin-empty-box">
                                  <strong>No matching roles</strong>
                                  Try another role name or ID.
                                </div>
                              ) : (
                                <div className="admin-data-list">
                                  {filteredRoles.map((role) => (
                                    <div key={role.id} className="admin-role-row">
                                      <div className="admin-role-left">
                                        <span
                                          className="admin-role-dot"
                                          style={{ backgroundColor: role.colorHex || '#6B7280' }}
                                          aria-hidden="true"
                                        />
                                        <span className="admin-role-name">{role.name}</span>
                                      </div>
                                      <div className="admin-role-tags">
                                        {role.isAdmin ? <span className="admin-tag is-admin">Admin</span> : null}
                                        {!role.isAdmin && role.isMod ? <span className="admin-tag is-mod">Mod</span> : null}
                                        {role.managed ? <span className="admin-tag">Bot</span> : null}
                                        {role.hoist ? <span className="admin-tag">Hoist</span> : null}
                                        <button
                                          type="button"
                                          className="admin-id-btn"
                                          onClick={() => handleCopy(role.id, `rl-${role.id}`)}
                                          aria-label={`Copy ID for role ${role.name}`}
                                        >
                                          {copiedKey === `rl-${role.id}` ? (
                                            <IconCheck size={11} />
                                          ) : (
                                            <IconCopy size={11} />
                                          )}
                                          <span>{copiedKey === `rl-${role.id}` ? 'Copied' : 'ID'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="admin-empty-box">
                              <strong>Roles need a bot inside this server</strong>
                              Discord only shares role lists and permissions with bots that are members of the guild. Use the Bots &amp; Invite tab to check invite health.
                            </div>
                          )
                        ) : null}

                        {activeTab === 'info' ? (
                          <div className="admin-info-grid">
                            <div className="admin-info-card">
                              <h3 className="admin-info-card-title">Invite Health</h3>
                              {selectedServer.inviteHealth ? (
                                <>
                                  <div className="admin-kv-row">
                                    <span className="admin-kv-key">Status</span>
                                    <span
                                      className={`admin-kv-val ${
                                        selectedServer.inviteHealth.status === 'active' ? 'is-good' : 'is-bad'
                                      }`}
                                    >
                                      {selectedServer.inviteHealth.status.toUpperCase()} (HTTP {selectedServer.inviteHealth.httpStatus})
                                    </span>
                                  </div>
                                  <div className="admin-kv-row">
                                    <span className="admin-kv-key">Code</span>
                                    <span className="admin-kv-val">{selectedServer.inviteHealth.code}</span>
                                  </div>
                                  <div className="admin-kv-row">
                                    <span className="admin-kv-key">Latency</span>
                                    <span className="admin-kv-val tabular">{selectedServer.inviteHealth.latencyMs} ms</span>
                                  </div>
                                  <div className="admin-kv-row">
                                    <span className="admin-kv-key">Target Channel</span>
                                    <span className="admin-kv-val">
                                      {selectedServer.inviteHealth.channelName || 'Default'}
                                    </span>
                                  </div>
                                  <div className="admin-kv-row">
                                    <span className="admin-kv-key">Expires</span>
                                    <span className="admin-kv-val">
                                      {formatExpiry(selectedServer.inviteHealth.expiresAt)}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                                  Detected automatically via bot membership (no invite link configured in managedServers.json).
                                </p>
                              )}
                            </div>

                            <div className="admin-info-card">
                              <h3 className="admin-info-card-title">Server Details</h3>
                              <div className="admin-kv-row">
                                <span className="admin-kv-key">Inspection Mode</span>
                                <span className="admin-kv-val">
                                  {selectedServer.inspectionMode === 'bot' ? 'Bot API (Full)' : 'Invite API (Public)'}
                                </span>
                              </div>
                              <div className="admin-kv-row">
                                <span className="admin-kv-key">Owner ID</span>
                                <span className="admin-kv-val">{selectedServer.ownerId || 'Hidden (invite only)'}</span>
                              </div>
                              <div className="admin-kv-row">
                                <span className="admin-kv-key">Vanity Code</span>
                                <span className="admin-kv-val">{selectedServer.vanityUrlCode || 'None'}</span>
                              </div>
                              <div className="admin-kv-row">
                                <span className="admin-kv-key">Boost Tier</span>
                                <span className="admin-kv-val">Tier {selectedServer.boostTier || 0}</span>
                              </div>
                              <div className="admin-kv-row">
                                <span className="admin-kv-key">Total Boosts</span>
                                <span className="admin-kv-val tabular">{selectedServer.boostCount || 0}</span>
                              </div>
                            </div>

                            <div className="admin-info-card" style={{ gridColumn: '1 / -1' }}>
                              <h3 className="admin-info-card-title">Assigned / Detected Bots</h3>
                              {Array.isArray(selectedServer.bots) && selectedServer.bots.length > 0 ? (
                                <div className="admin-bot-chip-list">
                                  {selectedServer.bots.map((bot) => (
                                    <div key={bot.id} className="admin-bot-row">
                                      {bot.avatarUrl ? (
                                        <img src={bot.avatarUrl} alt="" className="admin-bot-avatar" />
                                      ) : (
                                        <span className="admin-bot-avatar-fallback">{getInitials(bot.name)}</span>
                                      )}
                                      <div className="admin-bot-info">
                                        <div className="admin-bot-name">{bot.name}</div>
                                        <div className="admin-bot-tag">{bot.tag || bot.role}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                                  No custom bot is attached to this server yet.
                                </p>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <div className="admin-tab-body">
                      <div className="admin-empty-box">
                        <strong>Select a server</strong>
                        Choose a Discord community from the left list to inspect its details.
                      </div>
                    </div>
                  )}
                </section>
              </div>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
