import React, { useState, useEffect, useRef, useCallback } from 'react';
import { IconMenu, IconClose, IconRefresh, IconCheck } from './Icons.jsx';

const NAV_ITEMS = [
  { id: 'overview', href: '#overview', label: 'Overview' },
  { id: 'servers', href: '#servers', label: 'Servers' },
  { id: 'bots', href: '#bots', label: 'Bots' },
  { id: 'roblox', href: '#roblox', label: 'Roblox' }
];

export default function LandingNavbar({
  activeSection = 'overview',
  refreshing = false,
  justSynced = false,
  onRefresh
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef(null);
  const navContainerRef = useRef(null);
  const linkRefs = useRef({});
  const pillRef = useRef(null);
  const progressRef = useRef(null);

  const updatePill = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 680) return;
    const container = navContainerRef.current;
    const pill = pillRef.current;
    const activeEl = linkRefs.current[activeSection];
    if (!container || !pill || !activeEl || container.offsetParent === null) return;

    const cRect = container.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    const offsetLeft = aRect.left - cRect.left;

    pill.style.transform = `translate3d(${offsetLeft.toFixed(1)}px, 0, 0)`;
    pill.style.width = `${aRect.width.toFixed(1)}px`;
    pill.style.opacity = '1';
  }, [activeSection]);

  useEffect(() => {
    const id = window.requestAnimationFrame(updatePill);
    return () => window.cancelAnimationFrame(id);
  }, [updatePill]);

  useEffect(() => {
    const onResize = () => updatePill();
    window.addEventListener('resize', onResize, { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updatePill).catch(() => {});
    }
    return () => window.removeEventListener('resize', onResize);
  }, [updatePill]);

  useEffect(() => {
    let rafId = null;
    const writeProgress = () => {
      rafId = null;
      const bar = progressRef.current;
      if (!bar) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const p = maxScroll > 1 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
      bar.style.transform = `scaleX(${p.toFixed(4)})`;
    };
    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(writeProgress);
      }
    };
    if (window.scrollY > 0) writeProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleNavClick = () => {
    setMenuOpen(false);
  };

  const buttonLabel = refreshing
    ? 'Syncing...'
    : justSynced
      ? 'Synced'
      : 'Refresh Live';

  return (
    <header className="site-header">
      <div className="container nav-bar">
        <a href="#overview" className="brand-mark" aria-label="Dev profile home">
          <img src="/logo.webp?v=3" alt="" width={28} height={28} decoding="async" className="brand-logo" />
          <span>Dev profile</span>
        </a>

        <nav ref={navContainerRef} className="nav-links" aria-label="Primary navigation">
          <span ref={pillRef} className="nav-active-pill" aria-hidden="true" />
          {NAV_ITEMS.map(item => (
            <a
              key={item.id}
              ref={(el) => { linkRefs.current[item.id] = el; }}
              href={item.href}
              className={`nav-link ${activeSection === item.id ? 'is-active' : ''}`}
              aria-current={activeSection === item.id ? 'location' : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className={`btn btn-primary ${justSynced ? 'btn-synced' : ''}`}
            onClick={onRefresh}
            disabled={refreshing}
          >
            {justSynced && !refreshing ? (
              <IconCheck size={15} />
            ) : (
              <IconRefresh size={15} className={refreshing ? 'spin-icon' : ''} />
            )}
            <span>{buttonLabel}</span>
          </button>
        </div>

        <button
          ref={triggerRef}
          type="button"
          className="mobile-menu-btn"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-drawer"
          onClick={() => setMenuOpen(prev => !prev)}
        >
          {menuOpen ? <IconClose size={18} /> : <IconMenu size={18} />}
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
        </button>
      </div>

      <div
        id="mobile-nav-drawer"
        className={`mobile-drawer-outer ${menuOpen ? 'open' : ''}`}
        aria-hidden={!menuOpen}
      >
        <nav className="mobile-drawer-inner" aria-label="Mobile navigation">
          {NAV_ITEMS.map(item => (
            <a
              key={item.id}
              href={item.href}
              className={`nav-link ${activeSection === item.id ? 'is-active' : ''}`}
              tabIndex={menuOpen ? 0 : -1}
              aria-current={activeSection === item.id ? 'location' : undefined}
              onClick={handleNavClick}
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            className={`btn btn-primary mobile-drawer-cta ${justSynced ? 'btn-synced' : ''}`}
            disabled={refreshing}
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              onRefresh();
            }}
          >
            {justSynced && !refreshing ? (
              <IconCheck size={15} />
            ) : (
              <IconRefresh size={15} className={refreshing ? 'spin-icon' : ''} />
            )}
            <span>{buttonLabel}</span>
          </button>
        </nav>
      </div>

      <div ref={progressRef} className="scroll-progress-bar" aria-hidden="true" />
    </header>
  );
}
