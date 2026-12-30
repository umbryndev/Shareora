import { usePreferences } from '../../preferences';
import { useSiteConfig } from '../../siteConfig';
import React, { useEffect, useRef, useState } from 'react';
import { LayoutDashboard, FolderOpen, Laptop, ArrowLeftRight, History, Star, Settings, ChevronLeft, ChevronRight, X, Layers, Search, Clock } from 'lucide-react';
import { createPortal } from 'react-dom';
import './Sidebar.css';

export type NavItem = 'overview' | 'folders' | 'devices' | 'transfers' | 'history' | 'favorites' | 'settings';

interface SidebarProps {
  currentTab: NavItem;
  setCurrentTab: (tab: NavItem) => void;
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  activeTransfersCount: number;
  connectedDevicesCount: number;
}

const pages = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'folders', label: 'Shared folders', icon: FolderOpen },
  { id: 'devices', label: 'Devices', icon: Laptop },
  { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
  { id: 'history', label: 'History', icon: History },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;
const storageKey = 'app.recentPages';

function readRecent(): NavItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(stored) ? stored.filter((id): id is NavItem => pages.some(page => page.id === id)).slice(0, 4) : [];
  } catch { return []; }
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab, setCurrentTab, isCollapsed, setIsCollapsed, mobileMenuOpen,
  setMobileMenuOpen, activeTransfersCount, connectedDevicesCount,
}) => {
  const { preferences } = usePreferences();
  const { config } = useSiteConfig();
  const [logoError, setLogoError] = useState(false);
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [config.logo]);
  const [recent, setRecent] = useState<NavItem[]>(readRecent);
  const compact = isCollapsed && !mobileMenuOpen;
  const searchRef = useRef<HTMLInputElement>(null);
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const tooltipTimer = useRef<number | undefined>(undefined);
  const hideTooltip = () => {
    window.clearTimeout(tooltipTimer.current);
    setTooltip(null);
  };
  const showTooltip = (element: HTMLElement, label: string, immediate = false) => {
    if (!compact) return;
    window.clearTimeout(tooltipTimer.current);
    const rect = element.getBoundingClientRect();
    const show = () => setTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 10 });
    if (immediate) show();
    else tooltipTimer.current = window.setTimeout(show, 140);
  };

  useEffect(() => {
    const dismiss = () => {
      window.clearTimeout(tooltipTimer.current);
      setTooltip(null);
    };
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.clearTimeout(tooltipTimer.current);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, []);
  useEffect(() => {
    if (!compact) {
      window.clearTimeout(tooltipTimer.current);
      setTooltip(null);
    }
  }, [compact]);


  useEffect(() => {
    setRecent(previous => {
      const next = [currentTab, ...previous.filter(id => id !== currentTab)].slice(0, 4);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage may be unavailable */ }
      return next;
    });
  }, [currentTab]);

  useEffect(() => {
    if (finding && !compact) searchRef.current?.focus();
  }, [finding, compact]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !target?.closest('input, textarea, select, [contenteditable="true"]')) {
        event.preventDefault();
        if (isCollapsed) setIsCollapsed(false);
        if (window.innerWidth < 1024) setMobileMenuOpen(true);
        setFinding(true);
      }
      if (event.key === 'Escape') { setFinding(false); setQuery(''); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isCollapsed, setIsCollapsed, setMobileMenuOpen]);

  const navigate = (id: NavItem) => {
    hideTooltip();
    setCurrentTab(id);
    setMobileMenuOpen(false);
    setQuery('');
    setFinding(false);
  };
  const matches = pages.filter(page => page.label.toLowerCase().includes(query.trim().toLowerCase()));
  const renderPage = (page: typeof pages[number]) => {
    const Icon = page.icon;
    const count = page.id === 'devices' ? connectedDevicesCount : page.id === 'transfers' ? activeTransfersCount : 0;
    return <button key={page.id} className={`sidebar-link ${currentTab === page.id ? 'is-current' : ''}`}
      aria-label={page.label}
      onMouseEnter={e => showTooltip(e.currentTarget, page.label)}
      onMouseLeave={hideTooltip}
      onFocus={e => showTooltip(e.currentTarget, page.label, true)}
      onBlur={hideTooltip}
      aria-current={currentTab === page.id ? 'page' : undefined} onClick={() => navigate(page.id)}>
      <span className="sidebar-link-icon"><Icon size={19} strokeWidth={1.7} /></span>
      {!compact && <><span className="sidebar-link-label">{page.label}</span>{count > 0 && <span className="sidebar-count">{count}</span>}</>}
    </button>;
  };

  return <>
    {mobileMenuOpen && <button aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} className="nav-backdrop lg:hidden" />}
    <aside className={`workspace-sidebar ${mobileMenuOpen ? 'is-open' : ''} ${compact ? 'is-collapsed' : ''}`}>
      <div className="brand-row">
        <div className="brand-mark" aria-hidden="true">
          {config.logo.trim() && !logoError ? (
            <img
              src={config.logo.trim()}
              alt={config.appName}
              className="w-6 h-6 object-contain rounded"
              onError={() => setLogoError(true)}
            />
          ) : (
            <Layers size={22} strokeWidth={1.8} />
          )}
        </div>
        {!compact && <div className="brand-copy"><strong>{config.appName}</strong><span>{config.tagline}</span></div>}
        <button className="collapse-control hidden lg:flex" onClick={() => { setIsCollapsed(!isCollapsed); setFinding(false); setQuery(''); }}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} title={compact ? 'Expand sidebar' : 'Collapse sidebar'}>
          {compact ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <button className="collapse-control lg:hidden" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation"><X size={18} /></button>
      </div>
      <div className="sidebar-find">
        {finding && !compact ? <div className="sidebar-find-field">
          <Search size={16} /><input ref={searchRef} aria-label="Find a page" placeholder="Find a page" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); navigate(matches[0].id); } }} />
          <button aria-label="Close find" onClick={() => { setFinding(false); setQuery(''); }}><X size={15} /></button>
        </div> : <button className="sidebar-find-trigger" aria-label="Find a page"
          onMouseEnter={e => showTooltip(e.currentTarget, 'Find a page')}
          onMouseLeave={hideTooltip} onFocus={e => showTooltip(e.currentTarget, 'Find a page', true)}
          onBlur={hideTooltip} onClick={() => {
          hideTooltip();
          if (compact) setIsCollapsed(false);
          setFinding(true);
        }}><Search size={17} />{!compact && <><span>Find a page</span><kbd>/</kbd></>}</button>}
      </div>
      <nav className="workspace-nav sidebar-navigation" aria-label="Main navigation">
        {query.trim() ? <>
          <div className="nav-caption">Results</div>
          {matches.length ? matches.map(renderPage) : <p className="sidebar-no-results">No matching pages</p>}
        </> : <>
          <div className="nav-caption">Workspace</div>
          {pages.filter(page => page.id !== 'settings').map(renderPage)}
          <div className="nav-caption nav-caption-secondary">Preferences</div>
          {renderPage(pages[6])}
          {preferences.showRecentPages && !compact && recent.some(id => id !== currentTab) && <div className="sidebar-recent">
            <div className="nav-caption"><Clock size={13} /> Recent pages</div>
            {recent.filter(id => id !== currentTab).slice(0, 3).map(id => {
              const page = pages.find(p => p.id === id);
              if (!page) return null;
              const Icon = page.icon;
              return <button key={id} className="recent-link" onClick={() => navigate(id)}><Icon size={15} /> {page.label}</button>;
            })}
          </div>}
        </>}
      </nav>
      <div className="sidebar-foot"><span className="sidebar-foot-mark"><Layers size={16} /></span>{!compact && <span>{config.companyName} workspace</span>}</div>
    </aside>
    {compact && tooltip && createPortal(
      <div className="sidebar-tooltip" role="tooltip" style={{ top: tooltip.top, left: tooltip.left }}>
        <span>{tooltip.label}</span>
      </div>, document.body
    )}
  </>;
};


