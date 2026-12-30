import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  SiteConfiguration,
  loadSiteConfiguration,
  saveSiteConfiguration,
  resetSiteConfiguration,
  applySiteConfigurationToDom,
} from './config';

interface SiteConfigContextValue {
  config: SiteConfiguration;
  updateConfig: (patch: Partial<SiteConfiguration>) => void;
  resetConfig: () => void;
}

const SiteConfigContext = createContext<SiteConfigContextValue | null>(null);

export function SiteConfigProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SiteConfiguration>(loadSiteConfiguration);

  useEffect(() => {
    applySiteConfigurationToDom(config);
    saveSiteConfiguration(config);
  }, [config]);

  const updateConfig = (patch: Partial<SiteConfiguration>) => {
    setConfig(prev => ({
      ...prev,
      ...patch,
      colors: {
        ...prev.colors,
        ...(patch.colors || {}),
      },
      social: {
        ...prev.social,
        ...(patch.social || {}),
      },
    }));
  };

  const resetConfig = () => {
    const defaults = resetSiteConfiguration();
    setConfig(defaults);
  };

  return (
    <SiteConfigContext.Provider value={{ config, updateConfig, resetConfig }}>
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig(): SiteConfigContextValue {
  const context = useContext(SiteConfigContext);
  if (!context) {
    throw new Error('useSiteConfig must be used within a SiteConfigProvider');
  }
  return context;
}
