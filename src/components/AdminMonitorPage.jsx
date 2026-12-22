import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GalaxyBackground from './GalaxyBackground.jsx';
import {
  IconArrowLeft,
  IconCheck,
  IconCopy,
  IconLock,
  IconLogout,
  IconRadar,
  IconRefresh,
  IconServer,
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

const CONFESS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text' },
  { id: 'song', label: 'Songs' },
  { id: 'poll', label: 'Polls' },
  { id: 'guess', label: 'Guess Game' }
];

const CONFESS_PAGE_SIZE = 25;

function getInitials(name) {
  if (!name) return 'U';
  const cleaned = String(name).replace(/[^A-Za-z0-9\s]/g, '').trim();
  if (!cleaned) return 'U';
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

function formatDateTime(iso) {
  if (!iso) return 'Unknown time';
  try {
    const normalized = String(iso).includes('T') ? iso : `${String(iso).replace(' ', 'T')}Z`;
    return new Date(normalized).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(iso);
  }
}

function formatExpiry(iso) {
  if (!iso) return 'Never (Permanent)';
  return formatDateTime(iso);
}

function formatResetDuration(ms) {
  if (typeof ms !== 'number' || ms <= 0) return 'N/A';
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function latencyTone(ms) {
  if (typeof ms !== 'number') return 'is-bad';
  if (ms <= 450) return '';
  if (ms <= 900) return 'is-warn';
  return 'is-bad';
}

function UserAvatar({ src, name, size = 'md' }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span
        className={`admin-user-avatar-fallback ${size === 'sm' ? 'is-sm' : ''}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      width={size === 'sm' ? 28 : 44}
      height={size === 'sm' ? 28 : 44}
      className={size === 'sm' ? 'admin-user-avatar-sm' : 'admin-user-avatar'}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function VircyLatencyChart({ history }) {
  const points = Array.isArray(history) ? history : [];
  if (points.length === 0) {
    return (
      <div className="admin-empty-box">
        <strong>No network probes recorded yet</strong>
        Click Run 3x Stability Test to plot real REST API and Gateway latency.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allVals = points
    .flatMap((p) => [p.apiLatencyMs, p.gatewayLatencyMs])
    .filter((v) => typeof v === 'number' && v >= 0);
  const rawMax = allVals.length > 0 ? Math.max(...allVals) : 600;
  const yMax = Math.max(400, Math.ceil((rawMax * 1.18) / 100) * 100);

  const xFor = (idx) =>
    points.length === 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
  const yFor = (val) => padT + innerH - Math.min(Math.max(val / yMax, 0), 1) * innerH;

  const apiCoords = points
    .map((p, i) => (typeof p.apiLatencyMs === 'number' ? { x: xFor(i), y: yFor(p.apiLatencyMs), v: p.apiLatencyMs } : null))
    .filter(Boolean);
  const gwCoords = points
    .map((p, i) => (typeof p.gatewayLatencyMs === 'number' ? { x: xFor(i), y: yFor(p.gatewayLatencyMs), v: p.gatewayLatencyMs } : null))
    .filter(Boolean);

  const apiLine = apiCoords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const gwLine = gwCoords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const apiArea =
    apiCoords.length > 1
      ? `M ${apiCoords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${apiCoords
          .map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(' L ')} L ${apiCoords[apiCoords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const lastApi = apiCoords[apiCoords.length - 1];
  const lastGw = gwCoords[gwCoords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="admin-chart-svg"
      role="img"
      aria-label="VIRCY AI REST API and Gateway latency chart in milliseconds"
    >
      <defs>
        <linearGradient id="vircyApiFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>

      {ticks.map((t) => {
        const y = padT + innerH * (1 - t);
        const label = Math.round(yMax * t);
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fill="#9BA0B0"
              fontSize="10.5"
              fontFamily="Spline Sans Mono, monospace"
            >
              {label}
            </text>
          </g>
        );
      })}

      {apiArea ? <path d={apiArea} fill="url(#vircyApiFill)" /> : null}

      {gwCoords.length > 1 ? (
        <polyline
          fill="none"
          stroke="#4ADE80"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={gwLine}
        />
      ) : null}

      {apiCoords.length > 1 ? (
        <polyline
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={apiLine}
        />
      ) : null}

      {lastGw ? (
        <circle cx={lastGw.x} cy={lastGw.y} r="4" fill="#4ADE80" stroke="#05060A" strokeWidth="1.5" />
      ) : null}
      {lastApi ? (
        <circle cx={lastApi.x} cy={lastApi.y} r="4.5" fill="#FFFFFF" stroke="#05060A" strokeWidth="1.5" />
      ) : null}

      <text
        x={padL}
        y={height - 8}
        textAnchor="start"
        fill="#9BA0B0"
        fontSize="10.5"
        fontFamily="Spline Sans Mono, monospace"
      >
        {formatTime(points[0]?.checkedAt)}
      </text>
      {points.length > 1 ? (
        <text
          x={width - padR}
          y={height - 8}
          textAnchor="end"
          fill="#9BA0B0"
          fontSize="10.5"
          fontFamily="Spline Sans Mono, monospace"
        >
          {formatTime(points[points.length - 1]?.checkedAt)}
        </text>
      ) : null}
    </svg>
  );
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

  const [section, setSection] = useState('servers');

  // Servers monitor state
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

  // REAL CONFESS state
  const [confessData, setConfessData] = useState(null);
  const [confessLoading, setConfessLoading] = useState(false);
  const [confessError, setConfessError] = useState('');
  const [confessQuery, setConfessQuery] = useState('');
  const [confessSearchTerm, setConfessSearchTerm] = useState('');
  const [confessFilter, setConfessFilter] = useState('all');
  const [confessOffset, setConfessOffset] = useState(0);
  const [expandedConfessIds, setExpandedConfessIds] = useState({});

  // VIRCY AI Network Stability state
  const [vircyHealth, setVircyHealth] = useState(null);
  const [vircyLoading, setVircyLoading] = useState(false);
  const [vircyProbing, setVircyProbing] = useState(false);
  const [vircyError, setVircyError] = useState('');

  const [copiedKey, setCopiedKey] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Admin Monitor | Dev profile';
    const metaDesc = document.querySelector('meta[name="description"]');
    const previousDesc = metaDesc ? metaDesc.getAttribute('content') : null;
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Admin Monitor for Dev profile: live Discord server status, REAL CONFESS archive, and VIRCY AI network stability.'
      );
    }
    return () => {
      document.title = previousTitle;
      if (metaDesc && previousDesc !== null) {
        metaDesc.setAttribute('content', previousDesc);
      }
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAuthenticated(false);
    setMonitorData(null);
    setConfessData(null);
    setVircyHealth(null);
    setLoginError('Session expired. Please sign in again.');
  }, []);

  const fetchMonitor = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoadingData(true);
    setDataError('');

    try {
      const res = await fetch('/api/admin/monitor', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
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
  }, [handleUnauthorized]);

  const fetchConfessions = useCallback(async ({ q = confessSearchTerm, filter = confessFilter, offset = confessOffset } = {}) => {
    setConfessLoading(true);
    setConfessError('');
    try {
      const params = new URLSearchParams({
        limit: String(CONFESS_PAGE_SIZE),
        offset: String(offset),
        filter
      });
      if (q.trim()) params.set('q', q.trim());

      const res = await fetch(`/api/admin/confessions?${params.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Unable to load confession history.');
      }
      setConfessData(data);
    } catch (err) {
      setConfessError(err instanceof Error ? err.message : 'Unable to load confession history.');
    } finally {
      setConfessLoading(false);
    }
  }, [confessSearchTerm, confessFilter, confessOffset, handleUnauthorized]);

  const fetchVircyHealth = useCallback(async ({ historyOnly = false } = {}) => {
    setVircyLoading(true);
    setVircyError('');
    try {
      const qs = historyOnly ? '?historyOnly=1' : '';
      const res = await fetch(`/api/admin/vircy/health${qs}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Unable to check VIRCY AI network stability.');
      }
      setVircyHealth(data);
    } catch (err) {
      setVircyError(err instanceof Error ? err.message : 'Unable to check VIRCY AI network stability.');
    } finally {
      setVircyLoading(false);
    }
  }, [handleUnauthorized]);

  const runVircyBurstTest = useCallback(async () => {
    if (vircyProbing) return;
    setVircyProbing(true);
    setVircyError('');
    try {
      const res = await fetch('/api/admin/vircy/probe', {
        method: 'POST',
        credentials: 'same-origin'
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Stability burst test failed.');
      }
      setVircyHealth(data);
    } catch (err) {
      setVircyError(err instanceof Error ? err.message : 'Stability burst test failed.');
    } finally {
      setVircyProbing(false);
    }
  }, [vircyProbing, handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        let data = null;
        if (typeof window !== 'undefined' && window.__adminSessionPromise) {
          const prefetchedPromise = window.__adminSessionPromise;
          delete window.__adminSessionPromise;
          data = await prefetchedPromise;
        }
        if (!data) {
          const res = await fetch('/api/admin/session', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store'
          });
          data = await res.json().catch(() => ({}));
        }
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
    if (!authenticated) return;
    if (section === 'confess') {
      fetchConfessions({ q: confessSearchTerm, filter: confessFilter, offset: confessOffset });
    } else if (section === 'vircy') {
      fetchVircyHealth({ historyOnly: false });
    }
  }, [authenticated, section, confessSearchTerm, confessFilter, confessOffset, fetchConfessions, fetchVircyHealth]);

  useEffect(() => {
    if (!authenticated || !autoRefresh) return undefined;
    const id = setInterval(() => {
      if (document.hidden) return;
      if (section === 'servers') {
        fetchMonitor({ silent: true });
      } else if (section === 'confess') {
        fetchConfessions({ q: confessSearchTerm, filter: confessFilter, offset: confessOffset });
      } else if (section === 'vircy') {
        fetchVircyHealth({ historyOnly: false });
      }
    }, 15000);
    return () => clearInterval(id);
  }, [authenticated, autoRefresh, section, confessSearchTerm, confessFilter, confessOffset, fetchMonitor, fetchConfessions, fetchVircyHealth]);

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
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {}
    setAutoRefresh(false);
    setAuthenticated(false);
    setMonitorData(null);
    setConfessData(null);
    setVircyHealth(null);
    setSelectedServerId(null);
    setSection('servers');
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

  function handleGlobalRefresh() {
    if (section === 'servers') fetchMonitor({ silent: true });
    else if (section === 'confess') fetchConfessions({ q: confessSearchTerm, filter: confessFilter, offset: confessOffset });
    else if (section === 'vircy') fetchVircyHealth({ historyOnly: false });
  }

  function handleConfessSearchSubmit(e) {
    e.preventDefault();
    setConfessOffset(0);
    setConfessSearchTerm(confessQuery.trim());
  }

  function toggleExpandConfess(id) {
    setExpandedConfessIds((prev) => ({ ...prev, [id]: !prev[id] }));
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
      if (q && !String(ch.name || '').toLowerCase().includes(q) && !String(ch.id || '').includes(q)) return false;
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

  const isAnyBusy = refreshing || loadingData || confessLoading || vircyLoading || vircyProbing;

  if (booting) {
    return (
      <div className="admin-shell">
        <GalaxyBackground paused={false} />
        <div
          className="boot-screen"
          style={{ position: 'relative', zIndex: 2, background: 'transparent' }}
          role="status"
          aria-live="polite"
        >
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
              <img src="/logo.webp?v=3" alt="" width={28} height={28} decoding="async" className="admin-login-logo" />
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17 }}>
                Dev profile
              </span>
              <span className="admin-badge-private" style={{ marginLeft: 'auto' }}>
                <IconLock size={12} />
                Private
              </span>
            </div>

            <h1 id="admin-login-heading" className="admin-login-title">
              Admin Monitor
            </h1>
            <p className="admin-login-sub">
              Private Discord console for servers, REAL CONFESS secret senders, and VIRCY AI network stability.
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
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>Protected</span>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const confessStats = confessData?.stats || null;
  const confessItems = confessData?.items || [];
  const confessTotal = Number(confessData?.totalMatched || 0);
  const confessStart = confessTotal === 0 ? 0 : confessOffset + 1;
  const confessEnd = Math.min(confessOffset + confessItems.length, confessTotal);

  const vircyCurrent = vircyHealth?.current || null;
  const vircyMetrics = vircyHealth?.metrics || null;
  const vircyHistory = vircyHealth?.history || [];
  const vircyHistoryDesc = [...vircyHistory].reverse();

  const pageHeading =
    section === 'servers'
      ? {
          title: 'Discord Servers',
          sub: summary
            ? `${summary.botConnectedServers} bot-connected, ${summary.inviteTrackedServers} invite-tracked. Last scan ${formatTime(monitorData?.scannedAt)}`
            : 'Scanning live Discord communities...'
        }
      : section === 'confess'
        ? {
            title: 'REAL CONFESS',
            sub: confessStats?.lastSyncedAt
              ? `Web-only secret archive. Last sync ${formatDateTime(confessStats.lastSyncedAt)}`
              : 'Web-only secret sender history'
          }
        : {
            title: 'VIRCY AI Network',
            sub: vircyCurrent?.checkedAt
              ? `REST API & Gateway stability monitor. Last probe ${formatTime(vircyCurrent.checkedAt)}`
              : 'Discord REST & Gateway connectivity monitor'
          };

  return (
    <div className="admin-shell">
      <GalaxyBackground paused={true} />
      <div className="admin-content admin-layout">
        {/* Desktop Sidebar */}
        <aside className="admin-sidebar" aria-label="Admin navigation">
          <div className="admin-sidebar-brand">
            <img src="/logo.webp?v=3" alt="" width={28} height={28} decoding="async" className="admin-login-logo" />
            <div className="admin-sidebar-brand-text">
              <span className="admin-sidebar-brand-name">Dev profile</span>
              <span className="admin-sidebar-brand-sub">Private Admin</span>
            </div>
          </div>

          <nav className="admin-nav-list">
            <button
              type="button"
              className={`admin-nav-item ${section === 'servers' ? 'is-active' : ''}`}
              aria-current={section === 'servers' ? 'page' : undefined}
              onClick={() => setSection('servers')}
            >
              <IconServer size={17} />
              <span className="admin-nav-label">Servers</span>
              {summary ? <span className="admin-nav-pill tabular">{summary.totalServers}</span> : null}
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'confess' ? 'is-active' : ''}`}
              aria-current={section === 'confess' ? 'page' : undefined}
              onClick={() => setSection('confess')}
            >
              <IconLock size={17} />
              <span className="admin-nav-label">REAL CONFESS</span>
              {confessStats ? (
                <span className="admin-nav-pill tabular">{formatNumber(confessStats.totalConfessions)}</span>
              ) : null}
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'vircy' ? 'is-active' : ''}`}
              aria-current={section === 'vircy' ? 'page' : undefined}
              onClick={() => setSection('vircy')}
            >
              <IconRadar size={17} />
              <span className="admin-nav-label">VIRCY AI</span>
              {vircyCurrent?.apiLatencyMs != null ? (
                <span className="admin-nav-pill tabular">{vircyCurrent.apiLatencyMs}ms</span>
              ) : null}
            </button>
          </nav>

          <div className="admin-sidebar-footer">
            <button
              type="button"
              className={`admin-toggle-btn admin-sidebar-util ${autoRefresh ? 'is-active' : ''}`}
              aria-pressed={autoRefresh}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              <span className="admin-live-dot" aria-hidden="true" />
              {autoRefresh ? 'Auto 15s: ON' : 'Auto 15s: OFF'}
            </button>

            <a href="/" className="btn btn-secondary btn-sm admin-sidebar-util">
              <IconArrowLeft size={15} />
              Public Site
            </a>

            <button
              type="button"
              className="btn btn-danger btn-sm admin-sidebar-util"
              onClick={handleLogout}
            >
              <IconLogout size={15} />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Mobile / Tablet Topbar */}
        <header className="admin-mobile-bar">
          <div className="admin-mobile-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src="/logo.webp?v=3" alt="" width={28} height={28} decoding="async" className="admin-login-logo" />
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 16 }}>
                Admin
              </span>
              <span className="admin-badge-private">Live</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleGlobalRefresh}
                disabled={isAnyBusy}
                aria-label="Refresh active section"
              >
                <IconRefresh size={15} className={isAnyBusy ? 'spin-icon' : ''} />
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleLogout}
                aria-label="Sign out"
              >
                <IconLogout size={15} />
              </button>
            </div>
          </div>

          <div className="admin-mobile-tabs" role="tablist" aria-label="Admin sections">
            <button
              type="button"
              role="tab"
              aria-selected={section === 'servers'}
              className={`admin-mobile-tab ${section === 'servers' ? 'is-active' : ''}`}
              onClick={() => setSection('servers')}
            >
              Servers
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'confess'}
              className={`admin-mobile-tab ${section === 'confess' ? 'is-active' : ''}`}
              onClick={() => setSection('confess')}
            >
              Confess
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'vircy'}
              className={`admin-mobile-tab ${section === 'vircy' ? 'is-active' : ''}`}
              onClick={() => setSection('vircy')}
            >
              VIRCY Net
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="admin-workspace-main">
          <div className="admin-page-header">
            <div>
              <h1 className="admin-page-title">{pageHeading.title}</h1>
              <div className="admin-page-sub">
                <span>{pageHeading.sub}</span>
                {section === 'confess' ? (
                  <span className="admin-tag is-admin">Web-Only Secrets</span>
                ) : null}
                {autoRefresh ? <span className="admin-tag is-good">Auto 15s</span> : null}
              </div>
            </div>

            <div className="admin-header-actions">
              <button
                type="button"
                className={`admin-toggle-btn ${autoRefresh ? 'is-active' : ''}`}
                aria-pressed={autoRefresh}
                onClick={() => setAutoRefresh((v) => !v)}
              >
                <span className="admin-live-dot" aria-hidden="true" />
                Auto 15s
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isAnyBusy}
                onClick={handleGlobalRefresh}
              >
                <IconRefresh size={15} className={isAnyBusy ? 'spin-icon' : ''} />
                {isAnyBusy ? 'Syncing...' : 'Refresh'}
              </button>
            </div>
          </div>

          {/* ==================== SERVERS TAB ==================== */}
          {section === 'servers' ? (
            <>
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
                    <div className="admin-kpi-label">Channels &amp; Roles</div>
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
                  <aside className="admin-rail" aria-label="Server and bot selector">
                    <section className="admin-panel">
                      <div className="admin-panel-head">
                        <h2 className="admin-panel-title">Communities</h2>
                        <span className="admin-panel-count tabular">{servers.length}</span>
                      </div>
                      <div className="admin-server-list" role="list">
                        {servers.map((server) => {
                          const isSelected = selectedServer?.id === server.id;
                          const isBroken =
                            server.inviteHealth &&
                            server.inviteHealth.status !== 'active' &&
                            server.inspectionMode !== 'bot';
                          const modeClass =
                            server.inspectionMode === 'bot' ? 'is-bot' : isBroken ? 'is-broken' : 'is-invite';
                          const modeLabel =
                            server.inspectionMode === 'bot' ? 'Bot' : isBroken ? server.inviteHealth.status : 'Invite';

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
                                    {server.memberCount != null ? `${formatNumber(server.memberCount)} mem` : 'Unreachable'}
                                  </span>
                                  {server.onlineCount != null ? <span>{formatNumber(server.onlineCount)} on</span> : null}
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

                  <section className="admin-panel" aria-label="Selected server details">
                    {selectedServer ? (
                      <>
                        <div className="admin-inspector-banner">
                          {selectedServer.bannerUrl ? <img src={selectedServer.bannerUrl} alt="" /> : null}
                        </div>

                        <div className="admin-inspector-head">
                          <div className="admin-inspector-identity">
                            {selectedServer.iconUrl ? (
                              <img src={selectedServer.iconUrl} alt="" className="admin-inspector-icon" />
                            ) : (
                              <span className="admin-inspector-icon-fallback">{getInitials(selectedServer.name)}</span>
                            )}
                            <div style={{ minWidth: 0 }}>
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
                                {selectedServer.role ? <span className="admin-tag">{selectedServer.role}</span> : null}
                                <button
                                  type="button"
                                  className="admin-id-btn"
                                  onClick={() => handleCopy(selectedServer.id, `srv-${selectedServer.id}`)}
                                >
                                  {copiedKey === `srv-${selectedServer.id}` ? <IconCheck size={12} /> : <IconCopy size={12} />}
                                  <span>{copiedKey === `srv-${selectedServer.id}` ? 'Copied' : `ID: ${selectedServer.id}`}</span>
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
                            <div className="admin-mini-stat-val tabular">{formatNumber(selectedServer.memberCount)}</div>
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
                            <span className="admin-tab-count tabular">{selectedServer.channelCounts?.total || 0}</span>
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'roles'}
                            className={`admin-tab ${activeTab === 'roles' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('roles')}
                          >
                            Roles
                            <span className="admin-tab-count tabular">{selectedServer.roles?.length || 0}</span>
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'info'}
                            className={`admin-tab ${activeTab === 'info' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('info')}
                          >
                            Bots &amp; Invite
                            <span className="admin-tab-count tabular">{selectedServer.bots?.length || 0}</span>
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
                                            {copiedKey === `ch-${ch.id}` ? <IconCheck size={11} /> : <IconCopy size={11} />}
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
                                Discord only shares full channel lists with bots that have joined the guild.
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
                                  <span className="admin-panel-count tabular">{filteredRoles.length} shown</span>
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
                                            {copiedKey === `rl-${role.id}` ? <IconCheck size={11} /> : <IconCopy size={11} />}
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
                                Discord only shares role lists and permissions with bots that are members of the guild.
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
                                      <span className="admin-kv-val">{selectedServer.inviteHealth.channelName || 'Default'}</span>
                                    </div>
                                    <div className="admin-kv-row">
                                      <span className="admin-kv-key">Expires</span>
                                      <span className="admin-kv-val">{formatExpiry(selectedServer.inviteHealth.expiresAt)}</span>
                                    </div>
                                  </>
                                ) : (
                                  <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                                    Detected automatically via bot membership.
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
            </>
          ) : null}

          {/* ==================== REAL CONFESS TAB ==================== */}
          {section === 'confess' ? (
            <>
              {confessStats ? (
                <section className="admin-kpi-grid" aria-label="REAL CONFESS statistics">
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Confessions</div>
                    <div className="admin-kpi-value tabular">{formatNumber(confessStats.totalConfessions)}</div>
                    <div className="admin-kpi-sub">Total archived</div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Unique Senders</div>
                    <div className="admin-kpi-value tabular">{formatNumber(confessStats.uniqueSenders)}</div>
                    <div className="admin-kpi-sub is-good">Real profiles loaded</div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Song Clips</div>
                    <div className="admin-kpi-value tabular">{formatNumber(confessStats.songCount)}</div>
                    <div className="admin-kpi-sub tabular">{formatNumber(confessStats.pollCount)} polls</div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Replies &amp; Guesses</div>
                    <div className="admin-kpi-value tabular">{formatNumber(confessStats.totalReplies)}</div>
                    <div className="admin-kpi-sub tabular">
                      {formatNumber(confessStats.correctGuesses)}/{formatNumber(confessStats.totalGuesses)} guesses right
                    </div>
                  </div>
                </section>
              ) : null}

              <div className="admin-toolbar">
                <form
                  onSubmit={handleConfessSearchSubmit}
                  style={{ display: 'flex', gap: 8, flex: 1, minWidth: 220, maxWidth: 440 }}
                >
                  <input
                    type="search"
                    className="admin-search"
                    style={{ maxWidth: 'none' }}
                    placeholder="Search #number, name, user ID, or message..."
                    value={confessQuery}
                    onChange={(e) => setConfessQuery(e.target.value)}
                    aria-label="Search secret confession history"
                  />
                  <button type="submit" className="btn btn-secondary btn-sm">
                    Search
                  </button>
                </form>

                <div className="admin-filter-pills">
                  {CONFESS_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`admin-pill-btn ${confessFilter === f.id ? 'is-active' : ''}`}
                      onClick={() => {
                        setConfessFilter(f.id);
                        setConfessOffset(0);
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {confessError ? (
                <div className="admin-error-banner" role="alert">
                  <IconShield size={16} />
                  <span>{confessError}</span>
                </div>
              ) : null}

              {confessLoading && !confessData ? (
                <div className="admin-empty-box" role="status">
                  <strong>Loading confession archive &amp; Discord avatars...</strong>
                  Fetching real sender profiles from Cloudflare D1 and Discord.
                </div>
              ) : confessItems.length === 0 ? (
                <div className="admin-empty-box">
                  <strong>No confessions found</strong>
                  Try adjusting your search query or filter.
                </div>
              ) : (
                <>
                  <div className="admin-confess-list">
                    {confessItems.map((item) => {
                      const hasDetails = item.replies.length > 0 || item.guesses.length > 0;
                      const isExpanded = Boolean(expandedConfessIds[item.id]);
                      const discordMsgUrl =
                        item.guildId && item.channelId && item.messageId
                          ? `https://discord.com/channels/${item.guildId}/${item.channelId}/${item.messageId}`
                          : null;
                      const typeLabel = item.songTitle
                        ? 'Song'
                        : item.isPoll
                          ? 'Poll'
                          : item.isGuessGame
                            ? 'Guess Game'
                            : 'Confession';

                      return (
                        <article key={item.id} className="admin-confess-card">
                          <div className="admin-confess-top">
                            <div className="admin-author-row">
                              <UserAvatar src={item.userAvatar} name={item.displayName || item.userTag} size="md" />
                              <div className="admin-author-meta">
                                <div className="admin-author-name-row">
                                  <span className="admin-author-name">{item.displayName || item.userTag}</span>
                                  <span className="admin-confess-num tabular">#{item.confessionNumber}</span>
                                  <span className="admin-tag">{typeLabel}</span>
                                </div>
                                <div className="admin-author-handle">
                                  <span>@{item.userTag}</span>
                                  <button
                                    type="button"
                                    className="admin-id-btn"
                                    style={{ minHeight: 24, padding: '0 8px' }}
                                    onClick={() => handleCopy(item.userId, `cu-${item.id}`)}
                                  >
                                    {copiedKey === `cu-${item.id}` ? <IconCheck size={11} /> : <IconCopy size={11} />}
                                    <span>{copiedKey === `cu-${item.id}` ? 'Copied' : item.userId}</span>
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="admin-confess-actions">
                              {discordMsgUrl ? (
                                <a
                                  href={discordMsgUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="admin-id-btn"
                                >
                                  Open in Discord
                                </a>
                              ) : null}
                            </div>
                          </div>

                          <div className="admin-confess-bubble">{item.content}</div>

                          {item.songTitle ? (
                            <div className="admin-confess-extra">
                              <strong>Song:</strong> {item.songTitle}
                              {item.songArtist ? ` by ${item.songArtist}` : ''}
                            </div>
                          ) : null}

                          {item.isGuessGame && item.clues.length > 0 ? (
                            <div className="admin-confess-extra">
                              <strong>Clues:</strong> {item.clues.join(' | ')}
                              {item.guessedBy ? ` | Guessed by: ${item.guessedBy}` : ''}
                            </div>
                          ) : null}

                          <div className="admin-confess-footer">
                            <span>{formatDateTime(item.createdAt)}</span>
                            {hasDetails ? (
                              <button
                                type="button"
                                className="admin-id-btn"
                                onClick={() => toggleExpandConfess(item.id)}
                                aria-expanded={isExpanded}
                              >
                                {isExpanded
                                  ? 'Hide Replies & Guesses'
                                  : `Show ${item.replies.length} Replies / ${item.guesses.length} Guesses`}
                              </button>
                            ) : null}
                          </div>

                          {hasDetails && isExpanded ? (
                            <div className="admin-reply-thread">
                              {item.replies.map((rep) => (
                                <div key={rep.id} className="admin-reply-item">
                                  <UserAvatar src={rep.userAvatar} name={rep.displayName || rep.userTag} size="sm" />
                                  <div className="admin-reply-body">
                                    <div className="admin-reply-head">
                                      <span>
                                        {rep.displayName || rep.userTag}{' '}
                                        <span style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>
                                          @{rep.userTag}
                                        </span>
                                      </span>
                                      <span style={{ color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 400 }}>
                                        {formatDateTime(rep.createdAt)}
                                      </span>
                                    </div>
                                    <div className="admin-reply-text">{rep.content}</div>
                                  </div>
                                </div>
                              ))}

                              {item.guesses.map((g) => (
                                <div key={g.id} className="admin-reply-item">
                                  <span
                                    className={`admin-mode-pill ${g.isCorrect ? 'is-bot' : 'is-broken'}`}
                                    style={{ marginTop: 2 }}
                                  >
                                    {g.isCorrect ? 'Hit' : 'Miss'}
                                  </span>
                                  <div className="admin-reply-body">
                                    <div className="admin-reply-head">
                                      <span>Guess Attempt</span>
                                      <span style={{ color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 400 }}>
                                        {formatDateTime(g.createdAt)}
                                      </span>
                                    </div>
                                    <div className="admin-reply-text" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                                      Guesser {g.userId} picked {g.guessedUserId}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>

                  <div className="admin-pagination">
                    <span>
                      Showing {confessStart} to {confessEnd} of {formatNumber(confessTotal)}
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={confessOffset === 0 || confessLoading}
                        onClick={() => setConfessOffset((o) => Math.max(0, o - CONFESS_PAGE_SIZE))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={confessOffset + CONFESS_PAGE_SIZE >= confessTotal || confessLoading}
                        onClick={() => setConfessOffset((o) => o + CONFESS_PAGE_SIZE)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : null}

          {/* ==================== VIRCY AI NETWORK STABILITY TAB ==================== */}
          {section === 'vircy' ? (
            <>
              {vircyError ? (
                <div className="admin-error-banner" role="alert">
                  <IconShield size={16} />
                  <span>{vircyError}</span>
                </div>
              ) : null}

              <section className="admin-stability-hero" aria-label="VIRCY AI network status">
                <div className="admin-stability-identity">
                  <UserAvatar src={vircyCurrent?.avatarUrl} name={vircyCurrent?.name || 'VIRCY AI'} size="md" />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
                        {vircyCurrent?.name || 'VIRCY AI'}
                      </h2>
                      <span className={`admin-stability-badge is-${vircyCurrent?.status || 'elevated'}`}>
                        <span className="admin-live-dot" aria-hidden="true" />
                        {(vircyCurrent?.status || 'checking').toUpperCase()}
                      </span>
                    </div>
                    <div style={{ marginTop: 4, fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>
                      {vircyCurrent?.tag || 'Discord Bot'} / {vircyCurrent?.gatewayUrl || 'wss://gateway.discord.gg'} / Shard {vircyCurrent?.shards || 1}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={vircyProbing || vircyLoading}
                  onClick={runVircyBurstTest}
                >
                  <IconRadar size={16} className={vircyProbing ? 'spin-icon' : ''} />
                  {vircyProbing ? 'Testing 3x...' : 'Run 3x Stability Test'}
                </button>
              </section>

              {vircyMetrics ? (
                <section className="admin-kpi-grid" aria-label="VIRCY AI latency metrics">
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">REST API Ping</div>
                    <div className="admin-kpi-value tabular">
                      {vircyCurrent?.apiLatencyMs != null ? `${vircyCurrent.apiLatencyMs} ms` : 'ERR'}
                    </div>
                    <div className={`admin-kpi-sub tabular ${latencyTone(vircyCurrent?.apiLatencyMs)}`}>
                      Gateway {vircyCurrent?.gatewayLatencyMs != null ? `${vircyCurrent.gatewayLatencyMs} ms` : 'ERR'}
                    </div>
                  </div>

                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Average / Range</div>
                    <div className="admin-kpi-value tabular">
                      {vircyMetrics.avgApiMs != null ? `${vircyMetrics.avgApiMs} ms` : 'N/A'}
                    </div>
                    <div className="admin-kpi-sub tabular">
                      {vircyMetrics.minApiMs != null && vircyMetrics.maxApiMs != null
                        ? `${vircyMetrics.minApiMs} to ${vircyMetrics.maxApiMs} ms`
                        : 'No range yet'}
                    </div>
                  </div>

                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Network Jitter</div>
                    <div className="admin-kpi-value tabular">±{vircyMetrics.jitterMs} ms</div>
                    <div className={`admin-kpi-sub ${vircyMetrics.jitterMs <= 120 ? 'is-good' : vircyMetrics.jitterMs <= 280 ? 'is-warn' : 'is-bad'}`}>
                      {vircyMetrics.sampleCount} recorded probes
                    </div>
                  </div>

                  <div className="admin-kpi-card">
                    <div className="admin-kpi-label">Uptime &amp; Quota</div>
                    <div className="admin-kpi-value tabular">{vircyMetrics.uptimePct}%</div>
                    <div className="admin-kpi-sub tabular">
                      {vircyCurrent?.sessionRemaining != null && vircyCurrent?.sessionTotal != null
                        ? `${vircyCurrent.sessionRemaining}/${vircyCurrent.sessionTotal} resets in ${formatResetDuration(vircyCurrent.resetAfterMs)}`
                        : 'Session quota unavailable'}
                    </div>
                  </div>
                </section>
              ) : null}

              <section className="admin-panel admin-chart-panel" aria-label="Latency history chart">
                <div className="admin-chart-header">
                  <div>
                    <h3 className="admin-panel-title" style={{ fontSize: 15 }}>
                      Latency Stability Curve (ms)
                    </h3>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                      Persistent Cloudflare D1 history across the latest 40 probes
                    </div>
                  </div>
                  <div className="admin-chart-legend">
                    <span className="admin-legend-item">
                      <span className="admin-legend-line" />
                      REST API
                    </span>
                    <span className="admin-legend-item">
                      <span className="admin-legend-line is-gw" />
                      Gateway
                    </span>
                  </div>
                </div>
                <VircyLatencyChart history={vircyHistory} />
              </section>

              <section className="admin-panel" aria-label="Recent network probes">
                <div className="admin-panel-head">
                  <h3 className="admin-panel-title">Recent Connectivity Probes</h3>
                  <span className="admin-panel-count tabular">{vircyHistoryDesc.length} rows</span>
                </div>
                {vircyHistoryDesc.length === 0 ? (
                  <div style={{ padding: 20 }}>
                    <div className="admin-empty-box">No probes stored yet.</div>
                  </div>
                ) : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Time</th>
                          <th>Status</th>
                          <th>REST Ping</th>
                          <th>Gateway Ping</th>
                          <th>HTTP</th>
                          <th>Guilds</th>
                        </tr>
                      </thead>
                      <tbody className="tabular">
                        {vircyHistoryDesc.slice(0, 15).map((row) => (
                          <tr key={row.id || row.checkedAt}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{formatDateTime(row.checkedAt)}</td>
                            <td>
                              <span
                                className={`admin-mode-pill ${
                                  row.status === 'stable'
                                    ? 'is-bot'
                                    : row.status === 'elevated'
                                      ? 'is-invite'
                                      : 'is-broken'
                                }`}
                              >
                                {row.status}
                              </span>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-primary)' }}>
                              {row.apiLatencyMs != null ? `${row.apiLatencyMs} ms` : 'ERR'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>
                              {row.gatewayLatencyMs != null ? `${row.gatewayLatencyMs} ms` : 'ERR'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>{row.httpStatus || 0}</td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>{row.guildCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
