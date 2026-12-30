import React, { createContext, useContext, useEffect, useState } from 'react';

export type StartupPage = 'overview' | 'folders' | 'devices' | 'transfers' | 'history' | 'favorites' | 'settings';
export type ExplorerSort = 'name_asc' | 'name_desc' | 'size_desc' | 'size_asc' | 'date_desc' | 'date_asc';
const startupPages: StartupPage[] = ['overview', 'folders', 'devices', 'transfers', 'history', 'favorites', 'settings'];
const sortOptions: ExplorerSort[] = ['name_asc', 'name_desc', 'size_desc', 'size_asc', 'date_desc', 'date_asc'];

type Preferences = {
  startupPage: StartupPage;
  explorerSort: ExplorerSort;
  showRecentPages: boolean;
  startCollapsed: boolean;
  density: 'comfortable' | 'compact';
  explorerView: 'grid' | 'list';
  reducedMotion: boolean;
};
const defaults: Preferences = {
  startupPage: 'overview', explorerSort: 'name_asc', showRecentPages: true, startCollapsed: false,
  density: 'comfortable', explorerView: 'grid', reducedMotion: false };
const key = 'app.workspacePreferences';

function readPreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return {
      startupPage: startupPages.includes(value.startupPage) ? value.startupPage : defaults.startupPage,
      explorerSort: sortOptions.includes(value.explorerSort) ? value.explorerSort : defaults.explorerSort,
      showRecentPages: typeof value.showRecentPages === 'boolean' ? value.showRecentPages : true,
      startCollapsed: value.startCollapsed === true,
      density: value.density === 'compact' ? 'compact' : 'comfortable',
      explorerView: value.explorerView === 'list' ? 'list' : 'grid',
      reducedMotion: value.reducedMotion === true,
    };
  } catch { return defaults; }
}
const Context = createContext<{
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  reset: () => void;
} | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState(readPreferences);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(preferences)); } catch { /* Storage unavailable */ }
    document.documentElement.dataset.density = preferences.density;
    document.documentElement.dataset.motion = preferences.reducedMotion ? 'reduced' : 'system';
  }, [preferences]);
  return <Context.Provider value={{
    preferences, update: patch => setPreferences(previous => ({ ...previous, ...patch })),
    reset: () => setPreferences(defaults),
  }}>{children}</Context.Provider>;
}
export function usePreferences() {
  const context = useContext(Context);
  if (!context) throw new Error('PreferencesProvider is required');
  return context;
}
