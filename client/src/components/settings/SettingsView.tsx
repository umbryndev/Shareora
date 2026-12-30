import { Palette, PanelLeft, FolderOpen, Globe } from 'lucide-react';
import { usePreferences, StartupPage, ExplorerSort } from '../../preferences';
import { useSiteConfig } from '../../siteConfig';
import React, { useState } from 'react';
import {
  Server,
  Sliders,
  Check,
  RotateCcw,
  ShieldCheck,
  Cpu,
  Wifi,
  Sparkles,
} from 'lucide-react';
import './SettingsView.css';
import { CustomSelect, SelectOption } from '../common/CustomSelect';
import { CustomToggle } from '../common/CustomToggle';

interface SettingsViewProps {
}

const CHUNK_OPTIONS: SelectOption[] = [
  { value: '64', label: '64 KB (Low jitter & mobile networks)', description: 'Minimal packet drop rate, optimal for cellular' },
  { value: '128', label: '128 KB (Balanced optimal default)', description: 'Best throughput & latency balance for Wi-Fi' },
  { value: '256', label: '256 KB (High throughput gigabit)', description: 'Maximum data streaming velocity for LAN & Fiber' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
}) => {
  const { preferences, update, reset } = usePreferences();
  const { config: siteConfig, updateConfig: updateSiteConfig, resetConfig: resetSiteConfig } = useSiteConfig();
  const [chunkSize, setChunkSize] = useState('128');
  const [enableRelayFallback, setEnableRelayFallback] = useState(true);
  const [enableFlowControl, setEnableFlowControl] = useState(true);
  const [enableCompression, setEnableCompression] = useState(false);
  const [turboMode, setTurboMode] = useState(true);

  const handleResetDefaults = () => {
    reset();
    setChunkSize('128');
    setEnableRelayFallback(true);
    setEnableFlowControl(true);
    setEnableCompression(false);
    setTurboMode(true);
  };

  return (
    <div className="settings-page">
      {/* Header section with badge */}
      <div className="settings-heading">
        <div>
          <div className="page-kicker"><span className="kicker-line" /> Workspace</div>
          <h2>Application settings</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Manage your workspace preferences and transfer options.
          </p>
        </div>

        <button
          onClick={handleResetDefaults}
          className="self-start sm:self-auto flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset defaults</span>
        </button>
      </div>

      {/* Responsive Grid */}
      <section className="settings-preferences" aria-label="Workspace preferences">
        <div className="preferences-intro">
          <h3>Workspace preferences</h3>
          <p>Changes apply automatically and are saved in this browser.</p>
        </div>
        <div className="preference-groups">
          <section className="preference-group">
            <div className="preference-group-heading"><span><Palette size={18} /></span><h4>Appearance</h4></div>
            <div className="preference-row">
              <div><strong>Interface density</strong><small>Adjust spacing in workspace panels.</small></div>
              <CustomSelect aria-label="Interface density" value={preferences.density}
                options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]}
                onChange={value => update({ density: value as 'comfortable' | 'compact' })} />
            </div>
            <div className="preference-row">
              <div><strong>Reduce motion</strong><small>Minimize interface animations.</small></div>
              <CustomToggle aria-label="Reduce motion" checked={preferences.reducedMotion}
                onChange={value => update({ reducedMotion: value })} />
            </div>
          </section>
          <section className="preference-group">
            <div className="preference-group-heading"><span><PanelLeft size={18} /></span><h4>Navigation</h4></div>
            <div className="preference-row">
              <div><strong>Startup page</strong><small>Page shown when you open {siteConfig.appName}.</small></div>
              <CustomSelect aria-label="Startup page" value={preferences.startupPage}
                options={[
                  { value: 'overview', label: 'Overview' }, { value: 'folders', label: 'Shared folders' },
                  { value: 'devices', label: 'Devices' }, { value: 'transfers', label: 'Transfers' },
                  { value: 'history', label: 'History' }, { value: 'favorites', label: 'Favorites' },
                  { value: 'settings', label: 'Settings' },
                ]} onChange={value => update({ startupPage: value as StartupPage })} />
            </div>
            <div className="preference-row">
              <div><strong>Recent pages</strong><small>Show shortcuts in the expanded sidebar.</small></div>
              <CustomToggle aria-label="Show recent pages" checked={preferences.showRecentPages}
                onChange={value => update({ showRecentPages: value })} />
            </div>
            <div className="preference-row">
              <div><strong>Start with sidebar collapsed</strong><small>Use the compact sidebar on desktop startup.</small></div>
              <CustomToggle aria-label="Start with sidebar collapsed" checked={preferences.startCollapsed}
                onChange={value => update({ startCollapsed: value })} />
            </div>
          </section>
          <section className="preference-group">
            <div className="preference-group-heading"><span><FolderOpen size={18} /></span><h4>File explorer</h4></div>
            <div className="preference-row">
              <div><strong>Default explorer view</strong><small>Choose how folders open.</small></div>
              <CustomSelect aria-label="Default explorer view" value={preferences.explorerView}
                options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }]}
                onChange={value => update({ explorerView: value as 'grid' | 'list' })} />
            </div>
            <div className="preference-row">
              <div><strong>Default folder sort</strong><small>Sort order when opening the explorer.</small></div>
              <CustomSelect aria-label="Default folder sort" value={preferences.explorerSort}
                options={[
                  { value: 'name_asc', label: 'Name (A to Z)' }, { value: 'name_desc', label: 'Name (Z to A)' },
                  { value: 'size_desc', label: 'Size (largest first)' }, { value: 'size_asc', label: 'Size (smallest first)' },
                  { value: 'date_desc', label: 'Newest first' }, { value: 'date_asc', label: 'Oldest first' },
                ]} onChange={value => update({ explorerSort: value as ExplorerSort })} />
            </div>
          </section>
        </div>
      </section>
      <div className="settings-sections">
        {/* Transfer Pipeline Optimization Card */}
        <div className="liquid-glass-card rounded-2xl p-5 sm:p-6 border border-white/5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                <Sliders className="w-4 h-4" />
              </div>
              <span>Data Channel Pipeline</span>
            </h3>
            <span className="text-[11px] font-medium text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
              Zero-Copy Workers
            </span>
          </div>

          <div className="space-y-3.5 text-xs">
            {/* SCTP Chunk Size */}
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-400" />
                  <span className="font-semibold text-slate-200">SCTP Data Chunk Size</span>
                </div>
                <span className="text-[10px] text-slate-500 font-mono">{chunkSize} KB</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Segment size for Web Worker non-blocking slicing and on-the-fly blake3 / sha-256 chunk hashing.
              </p>
              <CustomSelect
                options={CHUNK_OPTIONS}
                value={chunkSize}
                onChange={setChunkSize}
              />
            </div>

            {/* Relay Fallback Toggle */}
            <div
              onClick={() => setEnableRelayFallback(!enableRelayFallback)}
              className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.02] border border-white/5 cursor-pointer hover:bg-white/[0.04] transition-colors"
            >
              <div className="pr-3">
                <div className="flex items-center space-x-1.5 mb-0.5">
                  <Wifi className="w-3.5 h-3.5 text-indigo-400" />
                  <span className="font-semibold text-slate-200">Automatic Relay Fallback</span>
                </div>
                <span className="text-[11px] text-slate-400 block leading-relaxed">
                  Fallback to server relay if STUN/TURN direct hole punch fails.
                </span>
              </div>
              <CustomToggle
                checked={enableRelayFallback}
                onChange={setEnableRelayFallback}
                variant="blue"
              />
            </div>

            {/* Backpressure Flow Control Toggle */}
            <div
              onClick={() => setEnableFlowControl(!enableFlowControl)}
              className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.02] border border-white/5 cursor-pointer hover:bg-white/[0.04] transition-colors"
            >
              <div className="pr-3">
                <div className="flex items-center space-x-1.5 mb-0.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="font-semibold text-slate-200">Backpressure Flow Control</span>
                </div>
                <span className="text-[11px] text-slate-400 block leading-relaxed">
                  Monitors bufferedAmount to avoid browser heap starvation.
                </span>
              </div>
              <CustomToggle
                checked={enableFlowControl}
                onChange={setEnableFlowControl}
                variant="blue"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Site & Branding Configuration */}
      <section className="settings-preferences" aria-label="Site and branding configuration">
        <div className="preferences-intro flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3>Site &amp; branding configuration</h3>
            <p>Customize application identity, SEO metadata, contact details, and visual branding without editing source code.</p>
          </div>
          <button
            type="button"
            onClick={resetSiteConfig}
            className="self-start sm:self-auto flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 transition-all cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset branding</span>
          </button>
        </div>
        <div className="preference-groups">
          <section className="preference-group">
            <div className="preference-group-heading"><span><Globe size={18} /></span><h4>Identity &amp; SEO</h4></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Application name</span>
                <input
                  type="text"
                  value={siteConfig.appName}
                  onChange={e => updateSiteConfig({ appName: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Display title</span>
                <input
                  type="text"
                  value={siteConfig.displayName}
                  onChange={e => updateSiteConfig({ displayName: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="font-medium text-slate-300">Tagline</span>
                <input
                  type="text"
                  value={siteConfig.tagline}
                  onChange={e => updateSiteConfig({ tagline: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="font-medium text-slate-300">SEO meta description</span>
                <input
                  type="text"
                  value={siteConfig.seoDescription}
                  onChange={e => updateSiteConfig({ seoDescription: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Organization / Workspace label</span>
                <input
                  type="text"
                  value={siteConfig.companyName}
                  onChange={e => updateSiteConfig({ companyName: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Support email</span>
                <input
                  type="email"
                  value={siteConfig.supportEmail}
                  placeholder="support@example.com"
                  onChange={e => updateSiteConfig({ supportEmail: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="font-medium text-slate-300">Copyright notice</span>
                <input
                  type="text"
                  value={siteConfig.copyright}
                  placeholder="© 2026 Your Organization"
                  onChange={e => updateSiteConfig({ copyright: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Logo URL / path</span>
                <input
                  type="text"
                  value={siteConfig.logo}
                  placeholder="/logo.svg"
                  onChange={e => updateSiteConfig({ logo: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Favicon URL / path</span>
                <input
                  type="text"
                  value={siteConfig.favicon}
                  placeholder="/favicon.svg"
                  onChange={e => updateSiteConfig({ favicon: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Primary color</span>
                <input
                  type="text"
                  value={siteConfig.colors.primary}
                  placeholder="#3b82f6"
                  onChange={e => updateSiteConfig({ colors: { ...siteConfig.colors, primary: e.target.value } })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-slate-300">Accent color</span>
                <input
                  type="text"
                  value={siteConfig.colors.accent}
                  placeholder="#6366f1"
                  onChange={e => updateSiteConfig({ colors: { ...siteConfig.colors, accent: e.target.value } })}
                  className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </label>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
};

